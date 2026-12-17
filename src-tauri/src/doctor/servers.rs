//! Arkada kalan sunucular: Cubby çöktü ya da kapandı, sunucusu açık kaldı. Dünyanın kilidini
//! tuttuğu için o dünya bir daha açılamaz ("başka bir sunucuda açık"). Kontrolcü bunları bulup
//! kapatır; Minecraft birkaç dakikada bir kaydettiği için kayıp en fazla son birkaç dakikadır.

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use tauri::{AppHandle, Manager};

use super::{Fix, Undo, record};
use crate::commands::AppState;
use crate::instance;

struct Orphan {
    pid: Pid,
    id: String,
    name: String,
}

/// Aynı klasör mü (büyük/küçük harf ve sondaki ayraç farkı yok sayılır).
fn same_dir(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| {
        std::fs::canonicalize(p)
            .unwrap_or_else(|_| p.to_path_buf())
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .to_lowercase()
    };
    norm(a) == norm(b)
}

fn processes() -> System {
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_cwd(UpdateKind::Always),
    );
    sys
}

/// Sahibi yaşayan başka bir Cubby mi (ör. geliştirme sürümüyle kurulu sürüm aynı anda açık):
/// onun sunucusuna dokunulmaz.
fn owned_by_live_cubby(sys: &System, pid: Pid) -> bool {
    sys.process(pid)
        .and_then(|p| p.parent())
        .and_then(|parent| sys.process(parent))
        .is_some_and(|p| {
            p.name()
                .to_string_lossy()
                .to_ascii_lowercase()
                .starts_with("cubby")
        })
}

/// `dirs`: dünya kimliği, adı ve sunucu klasörü. `skip`: bu Cubby'nin açık tuttuğu dünyalar.
fn find(
    sys: &System,
    dirs: &[(String, String, PathBuf)],
    skip: impl Fn(&str) -> bool,
) -> Vec<Orphan> {
    let mut out = Vec::new();
    for (pid, p) in sys.processes() {
        if !p
            .name()
            .to_string_lossy()
            .to_ascii_lowercase()
            .starts_with("java")
        {
            continue;
        }
        let Some(cwd) = p.cwd() else {
            continue;
        };
        let Some((id, name, _)) = dirs.iter().find(|(_, _, d)| same_dir(cwd, d)) else {
            continue;
        };
        if skip(id) || owned_by_live_cubby(sys, *pid) {
            continue;
        }
        out.push(Orphan {
            pid: *pid,
            id: id.clone(),
            name: name.clone(),
        });
    }
    out
}

fn worlds(app: &AppHandle) -> Vec<(String, String, PathBuf)> {
    instance::list(app)
        .into_iter()
        .filter_map(|i| {
            let dir = crate::paths::server_dir(app, &i.id).ok()?;
            Some((i.id, i.name, dir))
        })
        .collect()
}

/// Süreci kapatır ve gitmesini bekler.
fn stop(pid: Pid) -> bool {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
    let Some(p) = sys.process(pid) else {
        return true;
    };
    p.kill();
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(10) {
        std::thread::sleep(Duration::from_millis(250));
        sys.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
        if sys.process(pid).is_none() {
            return true;
        }
    }
    false
}

/// Açılışta ve dakikada bir: arkada kalan sunucuları kapatır.
pub fn stop_orphans(app: &AppHandle, notify: bool) -> Vec<Fix> {
    let dirs = worlds(app);
    if dirs.is_empty() {
        return Vec::new();
    }
    let sys = processes();
    let state = app.state::<AppState>();
    let orphans = find(&sys, &dirs, |id| state.servers.is_active(id));
    let mut fixes = Vec::new();
    for o in orphans {
        if stop(o.pid) {
            fixes.push(record(
                app,
                tx!(
                    "Önceki Cubby'den açık kalan \"{}\" sunucusunu kapattım.",
                    "Closed the \"{}\" server left running by an earlier Cubby.",
                    o.name
                ),
                Undo::StartServer { id: o.id },
                notify,
            ));
        }
    }
    fixes
}

/// Sunucu açılırken dünya kilitliyse: kilidi tutan arkada kalmış sunucuyu kapatır. Dönen: kapatıldı.
pub fn stop_orphan_at(app: &AppHandle, server_dir: &Path) -> bool {
    let dirs: Vec<_> = worlds(app)
        .into_iter()
        .filter(|(_, _, d)| same_dir(d, server_dir))
        .collect();
    let sys = processes();
    let orphans = find(&sys, &dirs, |_| false);
    let mut stopped = false;
    for o in orphans {
        if stop(o.pid) {
            stopped = true;
            record(
                app,
                tx!(
                    "\"{}\" önceki bir Cubby'de açık kalmıştı; kapatıp yeniden açıyorum.",
                    "\"{}\" was still open from an earlier Cubby; closing it and starting again.",
                    o.name
                ),
                Undo::None,
                true,
            );
        }
    }
    stopped
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_dir_ignores_case_and_trailing_separator() {
        let d = std::env::temp_dir();
        let upper = PathBuf::from(d.to_string_lossy().to_uppercase() + "\\");
        assert!(same_dir(&d, &upper));
        assert!(!same_dir(&d, &d.join("baska")));
    }
}
