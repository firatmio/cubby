pub mod log;
mod process;
pub mod stats;

use std::collections::{BTreeSet, HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::process::ChildStdin;
use tokio::sync::{oneshot, watch};

use crate::consts::{LOG_BACKLOG, STOP_TIMEOUT};
use crate::error::{AppError, AppResult};
use crate::util::now_ms;

pub const EVENT_LOG: &str = "server://log";
pub const EVENT_STATUS: &str = "server://status";
pub const EVENT_STATS: &str = "server://stats";
pub const EVENT_PLAYERS: &str = "server://players";
pub const EVENT_REJECTED: &str = "server://rejected";

/// Kill sonrası sürecin bitmesi için beklenen ek süre.
const KILL_GRACE: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ServerStatus {
    Stopped,
    Starting,
    Running,
    Stopping,
    Crashed,
}

impl ServerStatus {
    pub fn is_active(self) -> bool {
        matches!(self, Self::Starting | Self::Running | Self::Stopping)
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum LogStream {
    Stdout,
    Stderr,
    /// Uygulamanın kendi mesajları (komut yankısı, kapanma bilgisi).
    System,
}

#[derive(Debug, Clone, Serialize)]
pub struct LogLine {
    pub stream: LogStream,
    pub line: String,
    pub ts: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ServerSnapshot {
    pub status: ServerStatus,
    pub logs: Vec<LogLine>,
    /// Şu an bağlı oyuncular (log'daki giriş/çıkış satırlarından).
    pub players: Vec<String>,
    /// Beyaz listede olmadığı için atılanlar (bu açılışta).
    pub rejected: Vec<String>,
}

#[derive(Serialize, Clone)]
struct LogPayload<'a> {
    id: &'a str,
    #[serde(flatten)]
    line: &'a LogLine,
}

#[derive(Serialize, Clone)]
struct StatusPayload<'a> {
    id: &'a str,
    status: ServerStatus,
}

#[derive(Serialize, Clone)]
struct PlayersPayload<'a> {
    id: &'a str,
    players: Vec<String>,
}

#[derive(Serialize, Clone)]
struct StatsPayload<'a> {
    id: &'a str,
    #[serde(flatten)]
    stats: &'a stats::ProcessStats,
}

pub struct LaunchSpec {
    pub java: String,
    pub args: Vec<String>,
    pub cwd: PathBuf,
}

struct State {
    status: ServerStatus,
    logs: VecDeque<LogLine>,
    players: BTreeSet<String>,
    rejected: BTreeSet<String>,
    stop_requested: bool,
    kill_tx: Option<oneshot::Sender<()>>,
    /// Süreç bitince `true` olur.
    exit_rx: Option<watch::Receiver<bool>>,
}

/// Açılış hazırlığında konsola sistem satırı yazmak için.
pub struct StartLog {
    app: AppHandle,
    handle: Arc<ServerHandle>,
}

impl StartLog {
    pub fn line(&self, line: impl Into<String>) {
        self.handle
            .push_log(&self.app, LogStream::System, line.into());
    }
}

pub struct ServerHandle {
    id: String,
    state: Mutex<State>,
    stdin: tokio::sync::Mutex<Option<ChildStdin>>,
    /// Sunucunun çıktı satırları: bir komutun sonucunu bekleyenler için (ör. "Saved the game").
    lines: tokio::sync::broadcast::Sender<String>,
    /// Yanıtı konsolda gösterilmeyecek, gönderilmiş sessiz komut sayısı (ör. boyut yoklaması).
    quiet: AtomicU32,
}

impl ServerHandle {
    fn new(id: &str) -> Self {
        Self {
            id: id.to_string(),
            state: Mutex::new(State {
                status: ServerStatus::Stopped,
                logs: VecDeque::new(),
                players: BTreeSet::new(),
                rejected: BTreeSet::new(),
                stop_requested: false,
                kill_tx: None,
                exit_rx: None,
            }),
            stdin: tokio::sync::Mutex::new(None),
            lines: tokio::sync::broadcast::channel(256).0,
            quiet: AtomicU32::new(0),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn status(&self) -> ServerStatus {
        self.lock().status
    }

    fn set_status(&self, app: &AppHandle, status: ServerStatus) {
        self.lock().status = status;
        self.emit_status(app, status);
    }

    /// Durum hâlâ `from` ise `to`'ya geçer (arada stop gelmişse dokunmaz).
    fn transition(&self, app: &AppHandle, from: ServerStatus, to: ServerStatus) {
        {
            let mut s = self.lock();
            if s.status != from {
                return;
            }
            s.status = to;
        }
        self.emit_status(app, to);
    }

    /// Oyuncu listesini günceller (`Some(true)` giriş, `Some(false)` çıkış, `None` temizle).
    fn update_players(&self, app: &AppHandle, change: Option<(&str, bool)>) {
        let players: Vec<String> = {
            let mut s = self.lock();
            match change {
                Some((name, true)) => {
                    s.players.insert(name.to_string());
                }
                Some((name, false)) => {
                    s.players.remove(name);
                }
                None => s.players.clear(),
            }
            s.players.iter().cloned().collect()
        };
        let _ = app.emit(
            EVENT_PLAYERS,
            PlayersPayload {
                id: &self.id,
                players,
            },
        );
    }

    /// Atılanlar listesi; `Some(isim)` ekler, `forget` ile çıkarılır.
    fn add_rejected(&self, app: &AppHandle, name: &str) {
        let list: Vec<String> = {
            let mut s = self.lock();
            s.rejected.insert(name.to_string());
            s.rejected.iter().cloned().collect()
        };
        let _ = app.emit(
            EVENT_REJECTED,
            PlayersPayload {
                id: &self.id,
                players: list,
            },
        );
    }

    fn forget_rejected(&self, app: &AppHandle, name: &str) {
        let list: Vec<String> = {
            let mut s = self.lock();
            s.rejected.retain(|n| !n.eq_ignore_ascii_case(name));
            s.rejected.iter().cloned().collect()
        };
        let _ = app.emit(
            EVENT_REJECTED,
            PlayersPayload {
                id: &self.id,
                players: list,
            },
        );
    }

    fn emit_status(&self, app: &AppHandle, status: ServerStatus) {
        let _ = app.emit(
            EVENT_STATUS,
            StatusPayload {
                id: &self.id,
                status,
            },
        );
    }

    fn push_log(&self, app: &AppHandle, stream: LogStream, line: String) {
        let entry = LogLine {
            stream,
            line,
            ts: now_ms(),
        };
        let _ = app.emit(
            EVENT_LOG,
            LogPayload {
                id: &self.id,
                line: &entry,
            },
        );
        let mut s = self.lock();
        if s.logs.len() >= LOG_BACKLOG {
            s.logs.pop_front();
        }
        s.logs.push_back(entry);
    }

    fn emit_stats(&self, app: &AppHandle, stats: &stats::ProcessStats) {
        let _ = app.emit(
            EVENT_STATS,
            StatsPayload {
                id: &self.id,
                stats,
            },
        );
    }

    async fn write_line(&self, line: &str) -> AppResult<()> {
        let mut guard = self.stdin.lock().await;
        let stdin = guard
            .as_mut()
            .ok_or_else(|| AppError::msg(tx!("Sunucu çalışmıyor", "The server isn't running")))?;
        stdin.write_all(format!("{line}\n").as_bytes()).await?;
        stdin.flush().await?;
        Ok(())
    }

    fn kill(&self) {
        if let Some(tx) = self.lock().kill_tx.take() {
            let _ = tx.send(());
        }
    }
}

async fn wait_exit(rx: &mut watch::Receiver<bool>, limit: Duration) -> bool {
    matches!(
        tokio::time::timeout(limit, rx.wait_for(|exited| *exited)).await,
        Ok(Ok(_))
    )
}

#[derive(Default)]
pub struct ServerManager {
    servers: Mutex<HashMap<String, Arc<ServerHandle>>>,
}

impl ServerManager {
    fn map(&self) -> std::sync::MutexGuard<'_, HashMap<String, Arc<ServerHandle>>> {
        self.servers.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn get(&self, id: &str) -> Option<Arc<ServerHandle>> {
        self.map().get(id).cloned()
    }

    fn get_or_create(&self, id: &str) -> Arc<ServerHandle> {
        self.map()
            .entry(id.to_string())
            .or_insert_with(|| Arc::new(ServerHandle::new(id)))
            .clone()
    }

    pub fn snapshot(&self, id: &str) -> ServerSnapshot {
        match self.get(id) {
            Some(h) => {
                let s = h.lock();
                ServerSnapshot {
                    status: s.status,
                    logs: s.logs.iter().cloned().collect(),
                    players: s.players.iter().cloned().collect(),
                    rejected: s.rejected.iter().cloned().collect(),
                }
            }
            None => ServerSnapshot {
                status: ServerStatus::Stopped,
                logs: Vec::new(),
                players: Vec::new(),
                rejected: Vec::new(),
            },
        }
    }

    /// Kaydı kısa süre durdurup `f`'yi çalıştırır: `save-off` → `save-all flush` → "Saved the game"
    /// beklenir → `f` → `save-on` (her durumda). Oyun sırasında tutarlı kopya için (ortak dünya).
    pub async fn with_saves_paused<T, Fut>(&self, id: &str, f: impl FnOnce() -> Fut) -> AppResult<T>
    where
        Fut: std::future::Future<Output = AppResult<T>>,
    {
        let h = self
            .get(id)
            .filter(|h| h.status() == ServerStatus::Running)
            .ok_or_else(|| AppError::msg(tx!("Sunucu çalışmıyor", "The server isn't running")))?;
        let mut rx = h.lines.subscribe();
        h.write_line("save-off").await?;
        let paused = async {
            wait_line(&mut rx, log::is_saving_off).await?;
            h.write_line("save-all flush").await?;
            wait_line(&mut rx, log::is_saved).await
        }
        .await;
        let result = match paused {
            Ok(()) => f().await,
            Err(e) => Err(e),
        };
        let _ = h.write_line("save-on").await;
        result
    }

    pub fn any_active(&self) -> bool {
        self.map().values().any(|h| h.status().is_active())
    }

    /// Durum hemen "açılıyor" olur; `prepare` (ör. Hızlandırıcı modlarını indirmek) konsola satır
    /// yazarak çalışır, sonra Java başlar. Arada "durdur" denirse Java hiç açılmaz.
    pub async fn start_with<F, Fut>(&self, app: &AppHandle, id: &str, prepare: F) -> AppResult<()>
    where
        F: FnOnce(StartLog) -> Fut,
        Fut: std::future::Future<Output = AppResult<LaunchSpec>>,
    {
        let h = self.get_or_create(id);
        {
            let mut s = h.lock();
            if s.status.is_active() {
                return Err(AppError::msg(tx!(
                    "Sunucu zaten çalışıyor",
                    "The server is already running"
                )));
            }
            s.status = ServerStatus::Starting;
            s.stop_requested = false;
            s.logs.clear();
            s.players.clear();
            s.rejected.clear();
        }
        h.emit_status(app, ServerStatus::Starting);
        let log = StartLog {
            app: app.clone(),
            handle: h.clone(),
        };
        let spec = match prepare(log).await {
            Ok(spec) => spec,
            Err(e) => {
                h.push_log(app, LogStream::System, e.to_string());
                h.set_status(app, ServerStatus::Stopped);
                return Err(e);
            }
        };
        if h.status() != ServerStatus::Starting {
            h.set_status(app, ServerStatus::Stopped);
            return Ok(());
        }
        // Dünya başka bir sunucuda açıksa Minecraft kilidi alamayıp hemen kapanır.
        // Önceki bir Cubby'den arkada kalmış sunucuysa kontrolcü kapatır, sonra devam edilir.
        if world_in_use(&spec.cwd) && {
            let (a, cwd) = (app.clone(), spec.cwd.clone());
            let stopped = tauri::async_runtime::spawn_blocking(move || {
                crate::doctor::servers::stop_orphan_at(&a, &cwd)
            })
            .await
            .unwrap_or(false);
            !stopped || world_in_use(&spec.cwd)
        } {
            let e = AppError::msg(tx!(
                "Bu dünya şu an başka bir programda açık; o kapanınca tekrar dene.",
                "This world is open in another program right now; try again once it closes."
            ));
            h.push_log(app, LogStream::System, e.to_string());
            h.set_status(app, ServerStatus::Stopped);
            return Err(e);
        }
        process::spawn(app, &h, spec).await
    }

    /// Önce `stop` komutu, `STOP_TIMEOUT` içinde kapanmazsa kill. Süreç bitene kadar bekler.
    pub async fn stop(&self, app: &AppHandle, id: &str) -> AppResult<()> {
        let Some(h) = self.get(id) else {
            return Ok(());
        };
        let (already_stopping, exit_rx) = {
            let mut s = h.lock();
            match s.status {
                ServerStatus::Starting | ServerStatus::Running => {
                    s.stop_requested = true;
                    s.status = ServerStatus::Stopping;
                    (false, s.exit_rx.clone())
                }
                ServerStatus::Stopping => (true, s.exit_rx.clone()),
                _ => return Ok(()),
            }
        };
        let Some(mut exit_rx) = exit_rx else {
            return Ok(());
        };
        if already_stopping {
            wait_exit(&mut exit_rx, STOP_TIMEOUT + KILL_GRACE).await;
            return Ok(());
        }

        h.emit_status(app, ServerStatus::Stopping);
        let sent = h.write_line("stop").await.is_ok();
        if !sent || !wait_exit(&mut exit_rx, STOP_TIMEOUT).await {
            h.push_log(
                app,
                LogStream::System,
                tx!(
                    "Sunucu yanıt vermedi, zorla kapatılıyor.",
                    "The server didn't respond; forcing it to stop."
                ),
            );
            h.kill();
            wait_exit(&mut exit_rx, KILL_GRACE).await;
        }
        Ok(())
    }

    pub async fn send_command(&self, app: &AppHandle, id: &str, command: &str) -> AppResult<()> {
        let h = self
            .get(id)
            .filter(|h| matches!(h.status(), ServerStatus::Starting | ServerStatus::Running))
            .ok_or_else(|| AppError::msg(tx!("Sunucu çalışmıyor", "The server isn't running")))?;
        // Tek satır: araya gizlenmiş ikinci bir komut gönderilemesin.
        let command = command.lines().next().unwrap_or("").trim();
        if command.is_empty() {
            return Ok(());
        }
        h.push_log(app, LogStream::System, format!("> {command}"));
        h.write_line(command).await
    }

    /// Konsola yazılmayan komut; yanıtı da (`log::entity_reply`) konsolda gösterilmez. Yalnız
    /// çalışan sunucuya.
    pub async fn send_quiet(&self, id: &str, command: &str) -> AppResult<()> {
        let h = self
            .get(id)
            .filter(|h| h.status() == ServerStatus::Running)
            .ok_or_else(|| AppError::msg(tx!("Sunucu çalışmıyor", "The server isn't running")))?;
        h.quiet.fetch_add(1, Ordering::SeqCst);
        h.write_line(command).await
    }

    /// Sunucunun çıktı satırları (çalışıyorsa).
    pub fn subscribe(&self, id: &str) -> Option<tokio::sync::broadcast::Receiver<String>> {
        self.get(id).map(|h| h.lines.subscribe())
    }

    /// Şu an oyundaki oyuncular.
    pub fn players(&self, id: &str) -> Vec<String> {
        self.get(id)
            .map(|h| h.lock().players.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn is_running(&self, id: &str) -> bool {
        self.get(id)
            .is_some_and(|h| h.status() == ServerStatus::Running)
    }

    pub fn status(&self, id: &str) -> ServerStatus {
        self.get(id).map_or(ServerStatus::Stopped, |h| h.status())
    }

    pub fn is_active(&self, id: &str) -> bool {
        self.get(id).is_some_and(|h| h.status().is_active())
    }

    /// Kabul edilen bir oyuncuyu "girmeye çalışanlar" listesinden düşürür.
    pub fn forget_rejected(&self, app: &AppHandle, id: &str, name: &str) {
        if let Some(h) = self.get(id) {
            h.forget_rejected(app, name);
        }
    }

    pub async fn stop_all(&self, app: &AppHandle) {
        let ids: Vec<String> = self
            .map()
            .iter()
            .filter(|(_, h)| h.status().is_active())
            .map(|(id, _)| id.clone())
            .collect();
        futures_util::future::join_all(ids.iter().map(|id| self.stop(app, id))).await;
    }
}

/// Kayıt komutlarının yanıtı en çok bu kadar beklenir.
const SAVE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(60);

async fn wait_line(
    rx: &mut tokio::sync::broadcast::Receiver<String>,
    matches: fn(&str) -> bool,
) -> AppResult<()> {
    let timeout = || {
        AppError::msg(tx!(
            "Sunucu kaydı zamanında bitirmedi.",
            "The server didn't finish saving in time."
        ))
    };
    tokio::time::timeout(SAVE_TIMEOUT, async {
        loop {
            match rx.recv().await {
                Ok(line) if matches(&line) => return Ok(()),
                Ok(_) | Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {}
                Err(tokio::sync::broadcast::error::RecvError::Closed) => return Err(timeout()),
            }
        }
    })
    .await
    .map_err(|_| timeout())?
}

/// Dünyanın kilidi (`session.lock`) başka bir süreçte mi. Minecraft açtığı dünyayı kilitler; kilit
/// tutuluyorsa aynı dünyayla ikinci bir sunucu açılamaz.
fn world_in_use(server_dir: &std::path::Path) -> bool {
    let lock = crate::content::level_dir(server_dir).join("session.lock");
    match std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(&lock)
    {
        Ok(f) => matches!(f.try_lock(), Err(std::fs::TryLockError::WouldBlock)),
        // Windows: dosyayı başka süreç paylaşımsız tutuyor.
        Err(e) => e.raw_os_error() == Some(32),
    }
}

#[cfg(test)]
mod lock_tests {
    #[test]
    fn notices_a_locked_world() {
        let d = std::env::temp_dir().join(format!("mcsm-lock-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(d.join("world")).unwrap();
        assert!(!super::world_in_use(&d), "kilit dosyası yokken");
        let f = std::fs::File::create(d.join("world").join("session.lock")).unwrap();
        assert!(!super::world_in_use(&d), "kimse tutmuyorken");
        f.lock().unwrap();
        assert!(super::world_in_use(&d), "başka tutamak kilitliyken");
        drop(f);
        assert!(!super::world_in_use(&d), "kilit bırakılınca");
        let _ = std::fs::remove_dir_all(&d);
    }
}
