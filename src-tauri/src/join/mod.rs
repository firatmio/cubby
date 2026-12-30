//! Katıl modu: arkadaşın dünyasına uygulama üzerinden doğrudan bağlanma.
//!
//! Her katılınan dünya için `127.0.0.1:<yerel port>` dinlenir; Minecraft oraya bağlanınca
//! bağlantı iroh üzerinden host'a taşınır. Sunucu listesindeki kayıt bu yerel adrestir.

pub mod client;
pub mod servers_dat;

use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddrV4};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use iroh::EndpointId;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;

use crate::error::{AppError, AppResult};
use crate::invite::Invite;
use crate::loaders::LoaderKind;
use crate::p2p::protocol::Reply;
use crate::p2p::{P2p, PathKind};
use crate::util::now_ms;

pub const EVENT_STATUS: &str = "join://status";
/// Katılınan dünyanın kaydı değişti (kapak, kod): arayüz o dünyayı günceller.
pub const EVENT_WORLD: &str = "join://world";
const FILE: &str = "joined.json";
const PORTS: std::ops::RangeInclusive<u16> = 25600..=25999;
const POLL_EVERY: Duration = Duration::from_secs(20);
const PING_TIMEOUT: Duration = Duration::from_secs(15);
/// Ulaşılamayan dünyada host'un güncel yerel adresi davet sunucusuna sorulur; her denemede ara
/// ikiye katlanır (sunucunun IP başına günlük sınırı okul gibi ortak ağlarda paylaşılır).
const LAN_RETRY_MIN: Duration = Duration::from_secs(30);
const LAN_RETRY_MAX: Duration = Duration::from_secs(15 * 60);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinedWorld {
    pub id: String,
    pub name: String,
    pub host: String,
    pub world: String,
    pub token: String,
    pub loader: LoaderKind,
    pub mc_version: String,
    pub loader_version: Option<String>,
    pub local_port: u16,
    pub added_at: u64,
    /// Modlar kurulduysa: Launcher'da seçilecek profil (ya da TLauncher sürümü) ve oyun klasörü.
    #[serde(default)]
    pub profile: Option<String>,
    #[serde(default)]
    pub game_dir: Option<String>,
    /// Kurulan mod listesinin özeti; host'unki değişince "güncelle" çıkar.
    #[serde(default)]
    pub mods_rev: Option<String>,
    /// Önerilen modlar da kurulsun mu (katılırken seçilen).
    #[serde(default)]
    pub with_recommended: bool,
    /// Host'un dünya kapağı (`joined/<id>/cover.jpg`): sürümü ve vurgu rengi.
    #[serde(default)]
    pub cover: Option<JoinedCover>,
    /// Dünyanın davet kodu (`K7M-2QX`); katılırken yazılan ya da host'un bildirdiği.
    #[serde(default)]
    pub code: Option<String>,
    /// Oyuncunun onayladığı, Modrinth'te olmayan (ev sahibinin bilgisayarından gelen) jar'ların
    /// sha1'leri. Listede olmayan böyle bir jar indirilmez.
    #[serde(default)]
    pub trusted: Vec<String>,
    /// Davetteki yerel ağ adresleri (host'un son bildirdiği).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub lan: Vec<SocketAddrV4>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinedCover {
    pub version: u64,
    pub color: String,
}

/// Kapak dosyası için üst sınır.
const MAX_COVER: u64 = 8 * 1024 * 1024;

impl JoinedWorld {
    pub fn address(&self) -> String {
        format!("127.0.0.1:{}", self.local_port)
    }
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinStatus {
    /// `None`: henüz denenmedi.
    pub reachable: Option<bool>,
    /// Arkadaşının dünyası şu an çalışıyor mu?
    pub running: bool,
    pub path: Option<PathKind>,
    pub error: Option<String>,
    /// Host'un şu anki mod listesi özeti.
    pub mods_rev: Option<String>,
    /// Ortak dünyaysa: kim açık, ben açabilir miyim, kopyam hazır mı.
    pub shared: Option<JoinShared>,
}

/// Katılınan ortak dünyanın durumu (arayüzde davet bandı, "Sen aç", "Ayşe'de açık").
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinShared {
    /// Sahip beni "açabilir" yaptı.
    pub member: bool,
    /// Dünyanın bu bilgisayardaki kopyası (kabul edildiyse).
    pub local: Option<String>,
    /// Kopya iniyor ya da güncelleniyor.
    pub syncing: bool,
    /// Şu an açık olanın adı; ben açıksam `open_by_me`.
    pub open_by: Option<String>,
    pub open_by_me: bool,
    /// En güncel hâl bu arkadaşta kaldı; o dönene kadar kimse açamaz.
    pub waiting_for: Option<String>,
    pub generation: u64,
    pub local_generation: u64,
}

/// Minecraft bağlantısının gideceği yer: ortak dünyayı kim açtıysa.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Target {
    Remote(EndpointId),
    /// Dünyayı bu bilgisayar açtı: yerel sunucunun portu.
    Local(u16),
}

#[derive(Serialize, Clone)]
struct StatusPayload<'a> {
    id: &'a str,
    status: &'a JoinStatus,
}

pub struct JoinManager {
    file: PathBuf,
    p2p: Arc<P2p>,
    worlds: Mutex<Vec<JoinedWorld>>,
    listeners: Mutex<HashMap<String, CancellationToken>>,
    status: Mutex<HashMap<String, JoinStatus>>,
    /// Ortak dünyada şu an açık olan (yoksa davetteki sahip).
    live: std::sync::Mutex<HashMap<String, Target>>,
    /// Süren Minecraft bağlantıları: sıra → (dünya, başladığı an). Arkadaşlara "… dünyasında" için.
    active: Arc<std::sync::Mutex<HashMap<u64, (String, std::time::Instant)>>>,
    /// Dünya → (yerel adres en son ne zaman soruldu, sonraki sorgu için beklenecek süre).
    lan_asked: std::sync::Mutex<HashMap<String, (std::time::Instant, Duration)>>,
}

/// Bağlantı bitince (hata da olsa) kaydı siler.
struct ActiveConn {
    map: Arc<std::sync::Mutex<HashMap<u64, (String, std::time::Instant)>>>,
    key: u64,
}

impl Drop for ActiveConn {
    fn drop(&mut self) {
        self.map
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&self.key);
    }
}

/// Sunucu listesinin yokladığı kısa bağlantılar oyun sayılmasın.
const PLAYING_AFTER: Duration = Duration::from_secs(8);

fn host_id(w: &JoinedWorld) -> AppResult<EndpointId> {
    w.host.parse().map_err(|_| {
        AppError::msg(tx!(
            "Davet bozuk: arkadaşının kimliği okunamadı.",
            "Broken invite: couldn't read your friend's ID."
        ))
    })
}

/// Ping sonucunu arayüz durumuna çevirir.
pub fn status_from(result: AppResult<(Reply, PathKind)>) -> JoinStatus {
    match result {
        Ok((
            Reply::Ok {
                running, mods_rev, ..
            },
            path,
        )) => JoinStatus {
            reachable: Some(true),
            running,
            path: Some(path),
            error: None,
            mods_rev,
            shared: None,
        },
        Ok((Reply::Offline, path)) => JoinStatus {
            reachable: Some(true),
            running: false,
            path: Some(path),
            error: None,
            mods_rev: None,
            shared: None,
        },
        Ok((Reply::Denied, _)) => JoinStatus {
            reachable: Some(true),
            running: false,
            path: None,
            error: Some(tx!(
                "Davet artık geçerli değil. Arkadaşından yeni bir davet iste.",
                "This invite is no longer valid. Ask your friend for a new one."
            )),
            mods_rev: None,
            shared: None,
        },
        Err(_) => JoinStatus {
            reachable: Some(false),
            running: false,
            path: None,
            error: None,
            mods_rev: None,
            shared: None,
        },
    }
}

/// Kullanılan portlar dışında, şu an boş olan ilk port.
fn free_port(taken: &[u16]) -> AppResult<u16> {
    PORTS
        .filter(|p| !taken.contains(p))
        .find(|p| std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, *p)).is_ok())
        .ok_or_else(|| {
            AppError::msg(tx!(
                "Bağlantı için boş port bulunamadı.",
                "No free port found for the connection."
            ))
        })
}

impl JoinManager {
    pub fn load(app_data: &Path, p2p: Arc<P2p>) -> Arc<Self> {
        let file = app_data.join(FILE);
        let worlds: Vec<JoinedWorld> = std::fs::read_to_string(&file)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        for w in &worlds {
            p2p.set_lan(&w.host, &w.lan);
        }
        Arc::new(Self {
            file,
            p2p,
            worlds: Mutex::new(worlds),
            listeners: Mutex::new(HashMap::new()),
            status: Mutex::new(HashMap::new()),
            live: std::sync::Mutex::new(HashMap::new()),
            active: Arc::new(std::sync::Mutex::new(HashMap::new())),
            lan_asked: std::sync::Mutex::new(HashMap::new()),
        })
    }

    async fn save(&self, worlds: &[JoinedWorld]) -> AppResult<()> {
        if let Some(dir) = self.file.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = self.file.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_string_pretty(worlds)?)?;
        std::fs::rename(tmp, &self.file)?;
        Ok(())
    }

    pub async fn list(&self) -> Vec<JoinedWorld> {
        self.worlds.lock().await.clone()
    }

    pub async fn get(&self, id: &str) -> AppResult<JoinedWorld> {
        self.worlds
            .lock()
            .await
            .iter()
            .find(|w| w.id == id)
            .cloned()
            .ok_or_else(|| {
                AppError::msg(tx!(
                    "Bu dünya listede yok.",
                    "This world isn't in the list."
                ))
            })
    }

    pub async fn status(&self, id: &str) -> JoinStatus {
        self.status
            .lock()
            .await
            .get(id)
            .cloned()
            .unwrap_or_default()
    }

    /// Senkron kontrol (pencere kapanırken); kilit meşgulse "var" sayılır.
    pub fn any_now(&self) -> bool {
        self.worlds
            .try_lock()
            .map(|w| !w.is_empty())
            .unwrap_or(true)
    }

    /// Şu an oynanan katılınan dünya: en az birkaç saniyedir süren bir bağlantısı olan.
    pub fn playing_world(&self) -> Option<String> {
        let map = self.active.lock().unwrap_or_else(|e| e.into_inner());
        map.values()
            .filter(|(_, since)| since.elapsed() >= PLAYING_AFTER)
            .min_by_key(|(_, since)| *since)
            .map(|(id, _)| id.clone())
    }

    fn track(&self, id: &str) -> ActiveConn {
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let key = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        self.active
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(key, (id.to_string(), std::time::Instant::now()));
        ActiveConn {
            map: self.active.clone(),
            key,
        }
    }

    pub async fn find(&self, host: &str, world: &str) -> Option<JoinedWorld> {
        self.worlds
            .lock()
            .await
            .iter()
            .find(|w| w.host == host && w.world == world)
            .cloned()
    }

    /// Açılışta: kayıtlı dünyaları dinlemeye başla, durum yoklamasını kur.
    pub fn start(self: &Arc<Self>, app: &AppHandle) {
        let (me, app) = (self.clone(), app.clone());
        tauri::async_runtime::spawn(async move {
            for w in me.list().await {
                me.listen(&app, &w).await;
            }
            loop {
                me.poll_all(&app).await;
                tokio::time::sleep(POLL_EVERY).await;
            }
        });
    }

    fn live(&self) -> std::sync::MutexGuard<'_, HashMap<String, Target>> {
        self.live.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Ortak dünyada bağlantının gideceği yer; `None`: davetteki sahip.
    pub fn set_live(&self, id: &str, target: Option<Target>) {
        match target {
            Some(t) => self.live().insert(id.to_string(), t),
            None => self.live().remove(id),
        };
    }

    pub fn target(&self, w: &JoinedWorld) -> AppResult<Target> {
        match self.live().get(&w.id) {
            Some(t) => Ok(*t),
            None => host_id(w).map(Target::Remote),
        }
    }

    /// Ortak dünya bilgisini duruma yazar (ping'in yazdıklarına dokunmadan).
    pub async fn set_shared(&self, app: &AppHandle, id: &str, shared: Option<JoinShared>) {
        let mut status = self.status(id).await;
        if status.shared == shared {
            return;
        }
        status.shared = shared;
        self.set_status(app, id, status).await;
    }

    async fn set_status(&self, app: &AppHandle, id: &str, status: JoinStatus) {
        self.status
            .lock()
            .await
            .insert(id.to_string(), status.clone());
        let _ = app.emit(
            EVENT_STATUS,
            StatusPayload {
                id,
                status: &status,
            },
        );
    }

    pub async fn poll(&self, app: &AppHandle, w: &JoinedWorld) {
        let result = match self.target(w) {
            Ok(Target::Remote(host)) => {
                let mut result = self.ping(host, w).await;
                // Ulaşılamadı: host ağ değiştirmiş ya da uygulamayı yeniden açmış olabilir.
                // (Davetteki adres yalnız sahibinindir; ortak dünyayı başkası açtıysa sorulmaz.)
                if result.is_ok() {
                    self.lan_asked().remove(&w.id);
                } else if host_id(w).is_ok_and(|owner| owner == host)
                    && self.refresh_lan(app, w).await
                {
                    result = self.ping(host, w).await;
                }
                result
            }
            // Dünyayı bu bilgisayar açtı: yerel sunucu ayakta mı?
            Ok(Target::Local(port)) => {
                let up = tokio::net::TcpStream::connect((Ipv4Addr::LOCALHOST, port))
                    .await
                    .is_ok();
                Ok((
                    Reply::Ok {
                        running: up,
                        name: w.name.clone(),
                        mods_rev: w.mods_rev.clone(),
                        cover: w.cover.as_ref().map(|c| c.version),
                        code: w.code.clone(),
                    },
                    PathKind::Direct,
                ))
            }
            Err(e) => Err(e),
        };
        let extras = match &result {
            Ok((Reply::Ok { cover, code, .. }, _)) => Some((*cover, code.clone())),
            _ => None,
        };
        let mut status = status_from(result);
        status.shared = self.status(&w.id).await.shared;
        // Dinleyici hatası (ör. port dolu) varsa göster.
        if status.error.is_none()
            && let Some(old) = self.status.lock().await.get(&w.id)
            && old.error.as_deref().is_some_and(|e| e.starts_with("Port"))
        {
            status.error = old.error.clone();
        }
        self.set_status(app, &w.id, status).await;
        if let Some((cover, code)) = extras {
            self.sync_cover_and_code(app, w, cover, code).await;
        }
    }

    async fn ping(&self, host: EndpointId, w: &JoinedWorld) -> AppResult<(Reply, PathKind)> {
        tokio::time::timeout(PING_TIMEOUT, self.p2p.ping(host, &w.world, &w.token))
            .await
            .unwrap_or_else(|_| Err(AppError::msg(tx!("zaman aşımı", "timed out"))))
    }

    fn lan_asked(
        &self,
    ) -> std::sync::MutexGuard<'_, HashMap<String, (std::time::Instant, Duration)>> {
        self.lan_asked.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Oyuncu "yenile"ye basınca bekleme sıfırlanır.
    pub fn retry_lan(&self, id: &str) {
        self.lan_asked().remove(id);
    }

    /// Davet sunucusundaki güncel daveti koddan okuyup host'un yerel adresini yeniler.
    /// `true`: adres değişti, yeniden denemeye değer. Davetin başka hiçbir alanı alınmaz.
    async fn refresh_lan(&self, app: &AppHandle, w: &JoinedWorld) -> bool {
        let Some(code) = w.code.as_deref().and_then(crate::short_invite::normalize) else {
            return false;
        };
        {
            let mut asked = self.lan_asked();
            let wait = match asked.get(&w.id) {
                Some((at, wait)) if at.elapsed() < *wait => return false,
                Some((_, wait)) => (*wait * 2).min(LAN_RETRY_MAX),
                None => LAN_RETRY_MIN,
            };
            asked.insert(w.id.clone(), (std::time::Instant::now(), wait));
        }
        let http = app.state::<crate::commands::AppState>().http.clone();
        let Ok(long) = crate::short_invite::resolve(&http, &code).await else {
            return false;
        };
        let Ok(invite) = Invite::parse(&long) else {
            return false;
        };
        if invite.host != w.host
            || invite.world != w.world
            || invite.lan.is_empty()
            || invite.lan == w.lan
        {
            return false;
        }
        self.p2p.set_lan(&w.host, &invite.lan);
        let _ = self.update(&w.id, |x| x.lan = invite.lan).await;
        true
    }

    /// Arkadaşın klasörü (kapak, paketler): `app_data/joined/<id>`.
    fn world_dir(&self, id: &str) -> Option<std::path::PathBuf> {
        self.file.parent().map(|d| d.join("joined").join(id))
    }

    /// Host'un bildirdiği kapak sürümü ve davet kodu kayıttakinden farklıysa günceller; kapağı indirip
    /// küçük resmini ve rengini üretir. Değişince arayüze `join://world` gider. Hatalar sessiz.
    async fn sync_cover_and_code(
        &self,
        app: &AppHandle,
        w: &JoinedWorld,
        cover: Option<u64>,
        code: Option<String>,
    ) {
        let Some(dir) = self.world_dir(&w.id) else {
            return;
        };
        let have = w.cover.as_ref().map(|c| c.version);
        let file_ok = dir.join(crate::covers::COVER_FILE).is_file();
        let mut new_cover = w.cover.clone();
        match cover {
            Some(v) if have != Some(v) || !file_ok => {
                let Ok(host) = host_id(w) else { return };
                let _ = std::fs::create_dir_all(&dir);
                let tmp = dir.join("cover.download");
                if self
                    .p2p
                    .fetch_cover(host, &w.world, &w.token, &tmp, MAX_COVER)
                    .await
                    .is_err()
                {
                    let _ = std::fs::remove_file(&tmp);
                    return;
                }
                let (src, out) = (tmp.clone(), dir.clone());
                let color = tauri::async_runtime::spawn_blocking(move || {
                    crate::covers::render_cover(&src, &out)
                })
                .await;
                let _ = std::fs::remove_file(&tmp);
                match color {
                    Ok(Ok(color)) => new_cover = Some(JoinedCover { version: v, color }),
                    _ => return,
                }
            }
            None if have.is_some() => {
                let _ = std::fs::remove_file(dir.join(crate::covers::COVER_FILE));
                let _ = std::fs::remove_file(dir.join(crate::covers::THUMB_FILE));
                new_cover = None;
            }
            _ => {}
        }
        let new_code = code.or_else(|| w.code.clone());
        if new_cover == w.cover && new_code == w.code {
            return;
        }
        if let Ok(updated) = self
            .update(&w.id, |x| {
                x.cover = new_cover;
                x.code = new_code;
            })
            .await
        {
            let _ = app.emit(EVENT_WORLD, &updated);
        }
    }

    async fn poll_all(self: &Arc<Self>, app: &AppHandle) {
        let worlds = self.list().await;
        let tasks: Vec<_> = worlds
            .into_iter()
            .map(|w| {
                let (me, app) = (self.clone(), app.clone());
                tauri::async_runtime::spawn(async move { me.poll(&app, &w).await })
            })
            .collect();
        for t in tasks {
            let _ = t.await;
        }
    }

    /// `127.0.0.1:<yerel port>`'u dinler; gelen her Minecraft bağlantısını host'a taşır.
    async fn listen(self: &Arc<Self>, app: &AppHandle, w: &JoinedWorld) {
        if let Some(old) = self.listeners.lock().await.remove(&w.id) {
            old.cancel();
        }
        let listener = match tokio::net::TcpListener::bind((Ipv4Addr::LOCALHOST, w.local_port))
            .await
        {
            Ok(l) => l,
            Err(_) => {
                let status = JoinStatus {
                    error: Some(tx!(
                        "Port {} başka bir program tarafından kullanılıyor; dünyayı kaldırıp yeniden katıl.",
                        "Port {} is used by another program; remove the world and join again.",
                        w.local_port
                    )),
                    ..Default::default()
                };
                self.set_status(app, &w.id, status).await;
                return;
            }
        };
        let token = CancellationToken::new();
        self.listeners
            .lock()
            .await
            .insert(w.id.clone(), token.clone());

        let (me, w) = (self.clone(), w.clone());
        tauri::async_runtime::spawn(async move {
            loop {
                let accepted = tokio::select! {
                    _ = token.cancelled() => return,
                    a = listener.accept() => a,
                };
                let Ok((mut tcp, _)) = accepted else { continue };
                let _ = tcp.set_nodelay(true);
                // Ortak dünyada bağlantı o an kim açıksa ona gider.
                let Ok(target) = me.target(&w) else { continue };
                let (p2p, world, secret) = (me.p2p.clone(), w.world.clone(), w.token.clone());
                let conn = me.track(&w.id);
                tauri::async_runtime::spawn(async move {
                    let _conn = conn;
                    // Hata olursa TCP kapanır; Minecraft "bağlantı kurulamadı" der, durum kartı nedenini gösterir.
                    match target {
                        Target::Remote(host) => {
                            let _ = p2p.pipe_tcp(host, &world, &secret, tcp).await;
                        }
                        Target::Local(port) => {
                            if let Ok(mut server) =
                                tokio::net::TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await
                            {
                                let _ = tokio::io::copy_bidirectional(&mut tcp, &mut server).await;
                            }
                        }
                    }
                });
            }
        });
    }

    /// Daveti kaydeder (aynı dünyaya önceden katıldıysa günceller) ve dinlemeye başlar.
    pub async fn join(
        self: &Arc<Self>,
        app: &AppHandle,
        invite: &Invite,
        code: Option<String>,
    ) -> AppResult<JoinedWorld> {
        self.p2p.set_lan(&invite.host, &invite.lan);
        let mut worlds = self.worlds.lock().await;
        let joined = if let Some(w) = worlds
            .iter_mut()
            .find(|w| w.host == invite.host && w.world == invite.world)
        {
            w.name = invite.name.clone();
            w.token = invite.token.clone();
            w.loader = invite.loader;
            w.mc_version = invite.mc_version.clone();
            w.loader_version = invite.loader_version.clone();
            if !invite.lan.is_empty() {
                w.lan = invite.lan.clone();
            }
            if code.is_some() {
                w.code = code.clone();
            }
            w.clone()
        } else {
            let taken: Vec<u16> = worlds.iter().map(|w| w.local_port).collect();
            let w = JoinedWorld {
                id: uuid::Uuid::new_v4().to_string(),
                name: invite.name.clone(),
                host: invite.host.clone(),
                world: invite.world.clone(),
                token: invite.token.clone(),
                loader: invite.loader,
                mc_version: invite.mc_version.clone(),
                loader_version: invite.loader_version.clone(),
                local_port: free_port(&taken)?,
                added_at: now_ms(),
                profile: None,
                game_dir: None,
                mods_rev: None,
                with_recommended: false,
                cover: None,
                code,
                trusted: Vec::new(),
                lan: invite.lan.clone(),
            };
            worlds.push(w.clone());
            w
        };
        self.save(&worlds).await?;
        drop(worlds);

        self.listen(app, &joined).await;
        let (me, app2, w) = (self.clone(), app.clone(), joined.clone());
        tauri::async_runtime::spawn(async move { me.poll(&app2, &w).await });
        Ok(joined)
    }

    /// Kaydı günceller (profil, mod özeti…).
    pub async fn update(
        &self,
        id: &str,
        f: impl FnOnce(&mut JoinedWorld),
    ) -> AppResult<JoinedWorld> {
        let mut worlds = self.worlds.lock().await;
        let w = worlds.iter_mut().find(|w| w.id == id).ok_or_else(|| {
            AppError::msg(tx!(
                "Bu dünya listede yok.",
                "This world isn't in the list."
            ))
        })?;
        f(w);
        let out = w.clone();
        self.save(&worlds).await?;
        Ok(out)
    }

    pub async fn remove(&self, id: &str) -> AppResult<JoinedWorld> {
        let mut worlds = self.worlds.lock().await;
        let index = worlds.iter().position(|w| w.id == id).ok_or_else(|| {
            AppError::msg(tx!(
                "Bu dünya listede yok.",
                "This world isn't in the list."
            ))
        })?;
        let removed = worlds.remove(index);
        self.save(&worlds).await?;
        drop(worlds);
        if let Some(t) = self.listeners.lock().await.remove(id) {
            t.cancel();
        }
        self.status.lock().await.remove(id);
        Ok(removed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn shared_target_follows_who_is_open() {
        let dir = std::env::temp_dir().join(format!("cubby-join-{}", uuid::Uuid::new_v4()));
        let p2p = P2p::bind(&dir).await.unwrap();
        let host = p2p.id();
        let m = JoinManager::load(&dir, p2p);
        let w = JoinedWorld {
            id: "j".into(),
            name: "W".into(),
            host: host.clone(),
            world: "w".into(),
            token: "t".into(),
            loader: LoaderKind::Vanilla,
            mc_version: "26.3".into(),
            loader_version: None,
            local_port: 25600,
            added_at: 0,
            profile: None,
            game_dir: None,
            mods_rev: None,
            with_recommended: false,
            cover: None,
            code: None,
            trusted: Vec::new(),
            lan: Vec::new(),
        };
        // Kimse açık değilse davetteki sahip.
        assert_eq!(m.target(&w).unwrap(), Target::Remote(host.parse().unwrap()));
        m.set_live("j", Some(Target::Local(25565)));
        assert_eq!(m.target(&w).unwrap(), Target::Local(25565));
        m.set_live("j", None);
        assert_eq!(m.target(&w).unwrap(), Target::Remote(host.parse().unwrap()));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn status_mapping() {
        let ok = status_from(Ok((
            Reply::Ok {
                running: true,
                name: "x".into(),
                mods_rev: None,
                cover: None,
                code: None,
            },
            PathKind::Direct,
        )));
        assert_eq!(ok.reachable, Some(true));
        assert!(ok.running);
        assert_eq!(ok.path, Some(PathKind::Direct));

        let denied = status_from(Ok((Reply::Denied, PathKind::Relay)));
        assert!(denied.error.is_some());
        assert!(!denied.running);

        let down = status_from(Err(AppError::msg("x")));
        assert_eq!(down.reachable, Some(false));
    }

    #[test]
    fn free_port_skips_taken() {
        let p = free_port(&[25600, 25601]).unwrap();
        assert!(PORTS.contains(&p) && p != 25600 && p != 25601);
    }
}
