use std::path::Path;
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Duration, SystemTime};

use tauri::AppHandle;
use tauri::async_runtime::spawn as spawn_task;
use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};
use tokio::process::Command;
use tokio::sync::{oneshot, watch};

use super::log::{LogEvent, parse};
use super::stats::ProcessSampler;
use super::{LaunchSpec, LogStream, ServerHandle, ServerStatus};
use crate::consts::STATS_INTERVAL;
use crate::error::{AppError, AppResult};
use crate::perf::ChunkyLine;
use crate::reports;
use crate::util::{ABOVE_NORMAL_PRIORITY, hide_console_with};

/// Süreç bittikten sonra kalan çıktının okunması için beklenecek en uzun süre.
const DRAIN_TIMEOUT: Duration = Duration::from_secs(2);

pub(super) async fn spawn(
    app: &AppHandle,
    h: &Arc<ServerHandle>,
    spec: LaunchSpec,
) -> AppResult<()> {
    let mut cmd = Command::new(&spec.java);
    cmd.args(&spec.args)
        .current_dir(&spec.cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    // Sunucu "normalin üstü": host aynı bilgisayarda Minecraft'ı da açıyor; işlemci için
    // yarıştıklarında tick'ler kaymasın (arkadaşlar için oyun akıcı kalsın).
    hide_console_with(&mut cmd, ABOVE_NORMAL_PRIORITY);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            h.push_log(
                app,
                LogStream::System,
                tx!("Java başlatılamadı: {e}", "Couldn't start Java: {e}"),
            );
            h.set_status(app, ServerStatus::Crashed);
            reports::submit(
                reports::Kind::Server,
                "server",
                format!("Java başlatılamadı: {e}"),
                "",
                reports::Context::default(),
                Vec::new(),
            );
            return Err(AppError::msg(tx!(
                "Java başlatılamadı: {e}",
                "Couldn't start Java: {e}"
            )));
        }
    };

    // Cubby zorla kapanırsa sunucu sahipsiz kalıp dünyayı kilitlemesin.
    crate::util::tie_to_app(&child);
    *h.stdin.lock().await = child.stdin.take();
    let (kill_tx, kill_rx) = oneshot::channel::<()>();
    let (exit_tx, exit_rx) = watch::channel(false);
    {
        let mut s = h.lock();
        s.kill_tx = Some(kill_tx);
        s.exit_rx = Some(exit_rx);
    }

    let stdout = child
        .stdout
        .take()
        .map(|o| spawn_task(read_lines(app.clone(), h.clone(), o, LogStream::Stdout)));
    let stderr = child
        .stderr
        .take()
        .map(|e| spawn_task(read_lines(app.clone(), h.clone(), e, LogStream::Stderr)));
    if let Some(pid) = child.id() {
        spawn_task(sample_stats(app.clone(), h.clone(), pid));
    }

    let app = app.clone();
    let h = h.clone();
    let since = SystemTime::now();
    spawn_task(async move {
        let exit = tokio::select! {
            r = child.wait() => r,
            Ok(()) = kill_rx => {
                let _ = child.start_kill();
                child.wait().await
            }
        };
        for reader in [stdout, stderr].into_iter().flatten() {
            let _ = tokio::time::timeout(DRAIN_TIMEOUT, reader).await;
        }
        *h.stdin.lock().await = None;

        let code = exit.ok().and_then(|s| s.code());
        let stop_requested = {
            let mut s = h.lock();
            s.kill_tx = None;
            s.exit_rx = None;
            std::mem::take(&mut s.stop_requested)
        };
        h.push_log(
            &app,
            LogStream::System,
            tx!(
                "Sunucu kapandı (çıkış kodu: {}).",
                "The server stopped (exit code: {}).",
                code.map_or_else(|| "?".to_string(), |c| c.to_string())
            ),
        );
        let players: Vec<String> = h.lock().players.iter().cloned().collect();
        h.update_players(&app, None);
        let status = if stop_requested || code == Some(0) {
            ServerStatus::Stopped
        } else {
            ServerStatus::Crashed
        };
        h.set_status(&app, status);
        let _ = exit_tx.send(true);
        if status == ServerStatus::Crashed {
            let log = {
                let s = h.lock();
                let lines: Vec<&str> = s.logs.iter().map(|l| l.line.as_str()).collect();
                lines.join("\n")
            };
            let crash = crate::doctor::crash::latest_report(&spec.cwd, since);
            report(&app, &h, &spec.cwd, &log, crash.as_deref(), code, players);
        }
    });

    Ok(())
}

/// Sunucu çöküşünün hata raporu (yalnız istisna satırları; sohbet ve günlük gitmez).
fn report(
    app: &AppHandle,
    h: &ServerHandle,
    cwd: &Path,
    log: &str,
    crash: Option<&str>,
    code: Option<i32>,
    players: Vec<String>,
) {
    let d = crate::doctor::crash::diagnose(log, crash);
    let culprits: Vec<String> = d
        .culprits
        .into_iter()
        .map(|(_, id)| id)
        .chain(d.broken)
        .collect();
    let (message, trace) = reports::crash_text(log, crash).unwrap_or_else(|| {
        let why = if culprits.is_empty() {
            "neden bulunamadı".to_string()
        } else {
            format!("sorunlu mod: {}", culprits.join(", "))
        };
        (format!("Sunucu çöktü, {why}"), String::new())
    });
    let context = crate::instance::get(app, &h.id)
        .map(|i| reports::Context::of(&i))
        .unwrap_or_default();
    reports::submit(
        reports::Kind::Server,
        "server",
        message,
        trace,
        reports::Context {
            exit_code: code.map(|c| c.to_string()),
            culprits,
            ..context.with_mods(&cwd.join("mods"))
        },
        players,
    );
}

/// Satırları UTF-8 dışı baytlara takılmadan okur (bozuk karakter `�` olur, okuma durmaz).
async fn read_lines(
    app: AppHandle,
    h: Arc<ServerHandle>,
    pipe: impl AsyncRead + Unpin,
    stream: LogStream,
) {
    let mut reader = BufReader::new(pipe);
    let mut buf = Vec::new();
    loop {
        buf.clear();
        match reader.read_until(b'\n', &mut buf).await {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        let line = String::from_utf8_lossy(&buf)
            .trim_end_matches(['\r', '\n'])
            .to_string();
        if crate::start_cache::is_note(&line) {
            continue;
        }
        let event = matches!(stream, LogStream::Stdout)
            .then(|| parse(&line))
            .flatten();
        // Chunky saniyede bir ilerleme yazar; konsol bunlarla dolmasın (ilerleme kartta görünür).
        if matches!(stream, LogStream::Stdout) {
            let _ = h.lines.send(line.clone());
            // Sessiz komutun yanıtı konsolda görünmez.
            if super::log::entity_reply(&line).is_some()
                && h.quiet
                    .fetch_update(
                        std::sync::atomic::Ordering::SeqCst,
                        std::sync::atomic::Ordering::SeqCst,
                        |n| n.checked_sub(1),
                    )
                    .is_ok()
            {
                continue;
            }
        }
        if !matches!(event, Some(LogEvent::Chunky(ChunkyLine::Progress { .. }))) {
            h.push_log(&app, stream, line);
        }
        match event {
            Some(LogEvent::Done) => {
                h.transition(&app, ServerStatus::Starting, ServerStatus::Running);
            }
            Some(LogEvent::Joined(name)) => h.update_players(&app, Some((&name, true))),
            Some(LogEvent::Left(name)) => h.update_players(&app, Some((&name, false))),
            Some(LogEvent::Rejected(name)) => h.add_rejected(&app, &name),
            Some(LogEvent::Behind(ms)) => crate::perf::on_behind(&app, &h.id, ms),
            Some(LogEvent::Chunky(c)) => crate::perf::on_chunky(&app, &h.id, &c),
            None => {}
        }
    }
}

async fn sample_stats(app: AppHandle, h: Arc<ServerHandle>, pid: u32) {
    let mut sampler = ProcessSampler::new(pid);
    loop {
        tokio::time::sleep(STATS_INTERVAL).await;
        if !h.status().is_active() {
            break;
        }
        match sampler.sample() {
            Some(stats) => h.emit_stats(&app, &stats),
            None => break,
        }
    }
}
