//! İnternetten katılım. Dünya "internete açık" ve çalışırken modemde port açılır (UPnP).
//! Modem izin vermiyorsa (ya da CGNAT varsa) M7'de uygulamalar arası doğrudan bağlantı devreye girer.

pub mod firewall;
pub mod upnp;

use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Listener, Manager};
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;

use crate::commands::{AppState, server_port};
use crate::error::{AppError, AppResult};
use crate::server::{EVENT_STATUS, ServerStatus};
use crate::{instance, paths};
use upnp::Mapping;

pub const EVENT_NET: &str = "net://status";
/// Modem eşlemeyi bıraktı: dünya hâlâ açık ve internete açıksa eşleme baştan kurulur.
const EVENT_REOPEN: &str = "net://reopen";

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RouteState {
    /// Dünya kapalı ya da internete açık değil.
    #[default]
    Off,
    Working,
    Ok,
    Error,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Route {
    pub state: RouteState,
    pub address: Option<String>,
    pub message: Option<String>,
    /// Dışarıdan deneme (Cubby'nin sitesi bağlandı mı); `None`: denenmedi ya da sürüyor.
    pub reachable: Option<bool>,
    /// Windows Güvenlik Duvarı'nda bu portun kuralı var mı.
    pub firewall: Option<bool>,
    /// Hatanın türü (`noGateway`, `doubleNat`, `cgnat`…): arayüz ipucunu buna göre seçer.
    pub reason: Option<&'static str>,
}

impl Route {
    fn working() -> Self {
        Self {
            state: RouteState::Working,
            ..Default::default()
        }
    }
    fn ok(address: String) -> Self {
        Self {
            state: RouteState::Ok,
            address: Some(address),
            ..Default::default()
        }
    }
    fn error(message: String, reason: Option<&'static str>) -> Self {
        Self {
            state: RouteState::Error,
            message: Some(message),
            reason,
            ..Default::default()
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionView {
    pub lan: Option<String>,
    pub internet: bool,
    /// Modem üzerinden (UPnP)
    pub direct: Route,
}

#[derive(Serialize, Clone)]
struct NetPayload<'a> {
    id: &'a str,
    view: &'a ConnectionView,
}

#[derive(Default)]
struct World {
    direct: Route,
    mapping: Option<Mapping>,
    renew: Option<CancellationToken>,
}

pub struct NetManager {
    http: reqwest::Client,
    worlds: Mutex<HashMap<String, World>>,
}

/// LAN adresi: sanal kartlar (VPN, WSL) değil, evdeki ağın kartı.
fn local_ipv4() -> Option<Ipv4Addr> {
    upnp::pick_local(None, &upnp::local_ifaces()).or_else(|| {
        match local_ip_address::local_ip().ok()? {
            IpAddr::V4(ip) => Some(ip),
            IpAddr::V6(_) => None,
        }
    })
}

/// Cubby'nin sitesi bu bilgisayarın dış IP'sine (isteği yapanın kendi adresi) `port`'tan bağlanıp
/// Minecraft'ın el sıkışmasını dener. Hairpin'e (modemin kendi dış IP'sine dönüş) güvenmez.
/// `None`: deneme yapılamadı (site yanıt vermedi).
async fn probe(port: u16) -> Option<bool> {
    // Site IPv4'ten görmeli: dış adresimiz modemin IPv4'ü.
    let http = reqwest::Client::builder()
        .local_address(IpAddr::V4(Ipv4Addr::UNSPECIFIED))
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .ok()?;
    let url = format!("{}/api/page?probe={port}", crate::consts::JOIN_WEB);
    let res = http.get(url).send().await.ok()?;
    if !res.status().is_success() {
        return None;
    }
    #[derive(Deserialize)]
    struct Probe {
        open: bool,
    }
    res.json::<Probe>().await.ok().map(|p| p.open)
}

fn is_running(app: &AppHandle, id: &str) -> bool {
    app.state::<AppState>().servers.snapshot(id).status == ServerStatus::Running
}

impl NetManager {
    pub fn new(http: reqwest::Client) -> Self {
        Self {
            http,
            worlds: Mutex::new(HashMap::new()),
        }
    }

    pub async fn view(&self, app: &AppHandle, id: &str) -> AppResult<ConnectionView> {
        let inst = instance::get(app, id)?;
        let port = server_port(&paths::server_dir(app, id)?, inst.port);
        let worlds = self.worlds.lock().await;
        Ok(ConnectionView {
            lan: local_ipv4().map(|ip| format!("{ip}:{port}")),
            internet: wants_internet(&inst),
            direct: worlds.get(id).map(|w| w.direct.clone()).unwrap_or_default(),
        })
    }

    pub async fn emit(&self, app: &AppHandle, id: &str) {
        if let Ok(view) = self.view(app, id).await {
            let _ = app.emit(EVENT_NET, NetPayload { id, view: &view });
        }
    }

    /// Dünya çalışıyor ve internete açık: modemde port aç.
    pub async fn up(self: &Arc<Self>, app: &AppHandle, id: &str) {
        {
            let mut worlds = self.worlds.lock().await;
            if worlds.contains_key(id) {
                return;
            }
            worlds.insert(
                id.to_string(),
                World {
                    direct: Route::working(),
                    ..Default::default()
                },
            );
        }
        self.emit(app, id).await;

        let (me, app2, id2) = (self.clone(), app.clone(), id.to_string());
        tauri::async_runtime::spawn(async move { me.up_direct(&app2, &id2).await });
    }

    async fn up_direct(self: &Arc<Self>, app: &AppHandle, id: &str) {
        let result = async {
            let inst = instance::get(app, id).map_err(|e| (e.to_string(), None))?;
            let port = server_port(
                &paths::server_dir(app, id).map_err(|e| (e.to_string(), None))?,
                inst.port,
            );
            upnp::open(&self.http, port)
                .await
                .map(|m| (m, port))
                .map_err(|e| (e.message(), Some(e.kind())))
        }
        .await;

        let mut worlds = self.worlds.lock().await;
        let Some(world) = worlds.get_mut(id) else {
            // Bu arada dünya kapandı.
            if let Ok((m, _)) = result {
                m.close().await;
            }
            return;
        };
        let mut check = None;
        match result {
            Ok((mapping, port)) => {
                world.direct = Route::ok(mapping.public.to_string());
                world.mapping = Some(mapping);
                let token = CancellationToken::new();
                world.renew = Some(token.clone());
                let (me, id, app) = (self.clone(), id.to_string(), app.clone());
                tauri::async_runtime::spawn(async move {
                    loop {
                        tokio::select! {
                            _ = token.cancelled() => return,
                            _ = tokio::time::sleep(upnp::RENEW_EVERY) => {}
                        }
                        let renewed = {
                            let worlds = me.worlds.lock().await;
                            let Some(m) = worlds.get(&id).and_then(|w| w.mapping.as_ref()) else {
                                return;
                            };
                            m.renew().await
                        };
                        // Modem eşlemeyi bıraktıysa sessiz kalınmaz: baştan açılır.
                        if renewed.is_err() {
                            me.down(&app, &id).await;
                            // Yeniden açma `install`'daki dinleyiciden: up → up_direct → bu döngü
                            // doğrudan çağrılırsa future kendini içerir.
                            let _ = app.emit(EVENT_REOPEN, &id);
                            return;
                        }
                    }
                });
                check = Some(port);
            }
            Err((message, reason)) => world.direct = Route::error(message, reason),
        }
        drop(worlds);
        self.emit(app, id).await;
        if let Some(port) = check {
            self.check(app, id, port).await;
        }
    }

    /// Eşleme açıldıktan sonra: güvenlik duvarı kuralı var mı, dışarıdan erişiliyor mu.
    async fn check(&self, app: &AppHandle, id: &str, port: u16) {
        let firewall = firewall::has_rule(port).await;
        let reachable = probe(port).await;
        if let Some(w) = self.worlds.lock().await.get_mut(id)
            && w.direct.state == RouteState::Ok
        {
            w.direct.firewall = Some(firewall);
            w.direct.reachable = reachable;
        }
        self.emit(app, id).await;
    }

    /// "Güvenlik duvarına izin ver": kuralı ekler (UAC), sonra yeniden dener.
    pub async fn allow_firewall(&self, app: &AppHandle, id: &str) -> AppResult<ConnectionView> {
        let inst = instance::get(app, id)?;
        let port = server_port(&paths::server_dir(app, id)?, inst.port);
        match firewall::ensure_rule(port).await {
            Ok(()) => {}
            Err(firewall::FirewallError::Denied) => {
                return Err(crate::error::AppError::msg(tx!(
                    "Yönetici izni verilmedi; güvenlik duvarı değişmedi.",
                    "Administrator permission wasn't given; the firewall wasn't changed."
                )));
            }
            Err(firewall::FirewallError::Failed) => {
                return Err(crate::error::AppError::msg(tx!(
                    "Güvenlik duvarı kuralı eklenemedi.",
                    "Couldn't add the firewall rule."
                )));
            }
        }
        if is_running(app, id) {
            self.check(app, id, port).await;
        }
        self.view(app, id).await
    }

    /// Dünya kapandı ya da internetten çıkarıldı.
    pub async fn down(&self, app: &AppHandle, id: &str) {
        let world = self.worlds.lock().await.remove(id);
        if let Some(world) = world {
            if let Some(t) = world.renew {
                t.cancel();
            }
            if let Some(m) = world.mapping {
                m.close().await;
            }
        }
        self.emit(app, id).await;
    }

    pub async fn set_internet(
        self: &Arc<Self>,
        app: &AppHandle,
        id: &str,
        on: bool,
    ) -> AppResult<ConnectionView> {
        if on && !INTERNET_ENABLED {
            return Err(AppError::msg(tx!(
                "İnternete açma şimdilik kapalı; arkadaşların Cubby ile davet koduyla girebilir.",
                "Opening to the internet is off for now; friends can join with Cubby and an invite code."
            )));
        }
        instance::modify(&paths::instance_dir(app, id)?, |i| {
            i.internet = on;
            Ok(())
        })?;
        if on {
            let inst = instance::get(app, id)?;
            let port = server_port(&paths::server_dir(app, id)?, inst.port);
            let _ = firewall::ensure_rule(port).await;
        }
        if is_running(app, id) {
            if on {
                self.up(app, id).await;
            } else {
                self.down(app, id).await;
            }
        }
        self.view(app, id).await
    }

    pub async fn shutdown(&self) {
        let worlds: Vec<World> = self.worlds.lock().await.drain().map(|(_, w)| w).collect();
        for w in worlds {
            if let Some(t) = w.renew {
                t.cancel();
            }
            if let Some(m) = w.mapping {
                m.close().await;
            }
        }
    }
}

#[derive(Deserialize)]
struct StatusPayload {
    id: String,
    status: String,
}

/// "İnternete aç" şimdilik kapalı: arayüzde yok, daha önce açılmış dünyalar da port açmaz.
/// Cubby'si olmayanlar için genel çözüm (aracı sunucu) gelince yeniden açılacak.
pub const INTERNET_ENABLED: bool = false;

/// Dünya internete açılmak isteniyor ve özellik açık mı.
fn wants_internet(inst: &instance::Instance) -> bool {
    INTERNET_ENABLED && inst.internet
}

/// Sunucu durumlarını dinler: açılınca port açılır, kapanınca kapatılır.
pub fn install(app: &AppHandle, net: Arc<NetManager>) {
    let (handle, net2) = (app.clone(), net.clone());
    app.listen_any(EVENT_REOPEN, move |event| {
        let Ok(id) = serde_json::from_str::<String>(event.payload()) else {
            return;
        };
        let (app, net) = (handle.clone(), net2.clone());
        tauri::async_runtime::spawn(async move {
            if is_running(&app, &id) && instance::get(&app, &id).is_ok_and(|i| wants_internet(&i)) {
                net.up(&app, &id).await;
            }
        });
    });
    let handle = app.clone();
    app.listen_any(EVENT_STATUS, move |event| {
        let Ok(p) = serde_json::from_str::<StatusPayload>(event.payload()) else {
            return;
        };
        let (app, net) = (handle.clone(), net.clone());
        tauri::async_runtime::spawn(async move {
            match p.status.as_str() {
                "running" if instance::get(&app, &p.id).is_ok_and(|i| wants_internet(&i)) => {
                    net.up(&app, &p.id).await;
                }
                "stopped" | "crashed" => net.down(&app, &p.id).await,
                _ => {}
            }
        });
    });
}
