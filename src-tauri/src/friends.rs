//! Arkadaşlar: hesap varken arkada durum gönderimi (`presence.beat`), liste yoklaması
//! (`friends.list`) ve yeni istek/davet bildirimleri. Sunucu tarafı `web/lib/friends.ts`.
//!
//! - Durum 60 sn'de bir ve değişince gider: kısa kodu olan açık bir dünya varsa "hosting", bir
//!   arkadaşın dünyasında oynanıyorsa "playing", yoksa "online". "Görünmez" açıkken yalnız
//!   `presence.hide` gider.
//! - Liste pencere görünürken 30 sn'de, gizliyken 90 sn'de bir yoklanır; değişince arayüze
//!   `friends://changed` gider.
//! - Yeni gelen istek ve davetler (görülenler `app_data/friends_seen.json`'da) uygulama içinde
//!   kısa bir bildirimle, pencere önde değilse Windows bildirimiyle de duyurulur.
//! - Arkadaşının açtığı dünya da öyle duyurulur (`opened`): kapanıp hemen açılan dünya yeniden
//!   duyurulmaz, oyundayken oyun kapanana kadar bekler.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Listener, Manager};

use crate::commands::AppState;
use crate::error::AppResult;
use crate::identity::AccountCache;
use crate::instance;
use crate::join::JoinManager;
use crate::p2p::P2p;
use crate::paths;
use crate::properties::Properties;
use crate::settings::SettingsStore;

/// Liste değişti (yük: `FriendsView`).
pub const EVENT_CHANGED: &str = "friends://changed";
/// Yeni istek ya da davet geldi (yük: `Fresh`): uygulama içi kısa bildirim.
pub const EVENT_NEW: &str = "friends://new";
/// Bildirimden dönüldü: Arkadaşlar paneli açılsın.
pub const EVENT_OPEN: &str = "friends://open";

const SEEN_FILE: &str = "friends_seen.json";
const OPEN_FILE: &str = "friends_open.json";
/// Döngünün adımı; durum değişikliği en geç bu kadar sonra gider (olaylar döngüyü hemen uyandırır).
const TICK: Duration = Duration::from_secs(15);
const BEAT_EVERY: Duration = Duration::from_secs(60);
const POLL_VISIBLE: Duration = Duration::from_secs(30);
const POLL_HIDDEN: Duration = Duration::from_secs(90);
/// Windows bildiriminden sonra pencere bu süre içinde öne gelirse Arkadaşlar açılır.
const OPEN_AFTER_NOTICE: Duration = Duration::from_secs(5 * 60);
/// Bundan çok yeni şey varsa tek tek değil, tek bildirimle söylenir.
const MAX_NOTICES: usize = 3;
/// Dünya en az bu kadar (sn) kapalı kaldıysa açılışı yeniden duyurulur.
const REOPEN_AFTER: u64 = 30 * 60;

// ---- Sunucunun biçimi ----

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceWorld {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    #[serde(default)]
    pub players: u32,
    #[serde(default)]
    pub max: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Presence {
    /// `online`, `hosting` ya da `playing`.
    pub state: String,
    #[serde(default)]
    pub world: Option<PresenceWorld>,
    /// Oyundaki Minecraft adı (eşlikçi mod bildirdiyse).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub player: Option<String>,
    #[serde(default)]
    pub at: u64,
}

/// Bir hesabın görünen kısmı. `avatar` sunucuya göre bağıl adres (`/heads/preset-2.png`,
/// `/avatar/<id>/<sürüm>`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub id: String,
    pub handle: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub avatar: String,
    /// İsteklerde: ne zaman gönderildi.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<u64>,
    /// Giyilen kozmetikler (`frame`, `color`, `title` → eşya kimliği).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub equipped: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Friend {
    pub id: String,
    pub handle: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub avatar: String,
    #[serde(default)]
    pub presence: Option<Presence>,
    /// Giyilen kozmetikler (`frame`, `color`, `title` → eşya kimliği).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub equipped: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendInvite {
    pub id: String,
    pub from: Person,
    pub code: String,
    /// Dünyanın adı (sunucu nesne gönderirse `name`'i alınır).
    #[serde(default, deserialize_with = "world_name")]
    pub world: String,
    #[serde(default)]
    pub at: u64,
}

fn world_name<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    let v = Value::deserialize(d)?;
    Ok(match &v {
        Value::String(s) => s.clone(),
        Value::Object(o) => o
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
        _ => String::new(),
    })
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendsList {
    #[serde(default)]
    pub friends: Vec<Friend>,
    #[serde(default)]
    pub incoming: Vec<Person>,
    #[serde(default)]
    pub outgoing: Vec<Person>,
    #[serde(default)]
    pub invites: Vec<FriendInvite>,
}

/// Arayüze giden görünüm.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendsView {
    /// Bu cihaz bir Cubby hesabına bağlı.
    pub account: bool,
    /// Sunucudan en az bir kez alındı.
    pub loaded: bool,
    /// Son yoklamada sunucuya ulaşılamadı; gösterilen eski liste.
    pub offline: bool,
    #[serde(flatten)]
    pub list: FriendsList,
}

/// Arkadaşının açtığı dünya.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    pub from: Person,
    pub world: String,
    pub code: String,
}

/// Yeni gelenler (uygulama içi bildirim için).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Fresh {
    pub requests: Vec<Person>,
    pub invites: Vec<FriendInvite>,
    pub opened: Vec<Opened>,
}

impl Fresh {
    fn len(&self) -> usize {
        self.requests.len() + self.invites.len() + self.opened.len()
    }

    fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

// ---- Durum ----

/// `presence.beat` gövdesi.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Beat {
    pub state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub world: Option<PresenceWorld>,
    /// İçinde oynanan dünyanın kodu: arkadaşlara gösterilmez, sunucu oynama süresini bununla
    /// doğrular (ev sahibinin raporu ile misafirin kendi cihazı aynı dünyayı söylemeli).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub play: Option<String>,
    /// Oyundaki Minecraft adı (eşlikçi mod bildirdiyse): arkadaşlar kozmetiği doğru oyuncuya koyar.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub player: Option<String>,
}

/// Açık ve kısa kodu olan bir dünya.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Hosted {
    pub name: String,
    pub code: String,
    pub players: u32,
    pub max: u32,
}

/// Oynanan katılınan dünya: adı ve (biliniyorsa) kodu.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Playing {
    pub name: String,
    pub code: Option<String>,
}

/// Önce kendi açık dünyan (en kalabalığı), sonra oynadığın arkadaş dünyası, yoksa yalnız çevrimiçi.
pub fn compute(hosted: &[Hosted], playing: Option<Playing>) -> Beat {
    let play = playing.as_ref().and_then(|p| p.code.clone());
    if let Some(h) = hosted.iter().max_by_key(|h| h.players) {
        return Beat {
            play,
            player: None,
            state: "hosting",
            world: Some(PresenceWorld {
                name: h.name.clone(),
                code: Some(h.code.clone()),
                players: h.players,
                max: h.max,
            }),
        };
    }
    if let Some(p) = playing {
        return Beat {
            play,
            player: None,
            state: "playing",
            world: Some(PresenceWorld {
                name: p.name,
                code: p.code,
                players: 0,
                max: 0,
            }),
        };
    }
    Beat {
        state: "online",
        world: None,
        play: None,
        player: None,
    }
}

/// En son ne gönderildi.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Sent {
    Beat(Beat),
    /// Görünmez; içindeki: oynanan dünyanın kodu (varsa kalp atışıyla yenilenir).
    Hidden(Option<String>),
}

/// Bir önceki gönderimden sonra yenisi gerekiyor mu: değiştiyse ya da kalp atışı zamanı geldiyse
/// (gizlilik bir kez gönderilir).
fn beat_due(last: Option<&(Sent, Instant)>, want: &Sent) -> bool {
    match last {
        None => true,
        Some((sent, at)) => {
            sent != want
                || (matches!(want, Sent::Beat(_) | Sent::Hidden(Some(_)))
                    && at.elapsed() >= BEAT_EVERY)
        }
    }
}

// ---- Görülenler ----

fn request_key(p: &Person) -> String {
    format!("r:{}:{}", p.id, p.at.unwrap_or(0))
}

fn invite_key(i: &FriendInvite) -> String {
    format!("i:{}", i.id)
}

/// Listede daha önce görülmemiş istek ve davetler; yeni görülen kümesi yalnız listede şu an
/// olanlardır (dosya büyümesin). Reddedilip yeniden gönderilen istek (`at` değişir) yine yenidir.
pub fn diff(seen: &BTreeSet<String>, list: &FriendsList) -> (Fresh, BTreeSet<String>) {
    let mut fresh = Fresh::default();
    let mut now = BTreeSet::new();
    for p in &list.incoming {
        let k = request_key(p);
        if !seen.contains(&k) {
            fresh.requests.push(p.clone());
        }
        now.insert(k);
    }
    for i in &list.invites {
        let k = invite_key(i);
        if !seen.contains(&k) {
            fresh.invites.push(i.clone());
        }
        now.insert(k);
    }
    (fresh, now)
}

/// Arkadaşların açık görülen dünyaları (`hesap:kod`) ve en son ne zaman açık oldukları (sn).
type OpenSeen = BTreeMap<String, u64>;

/// Duyurulacak yeni açık dünyalar ve yeni kayıt. Kayıtta süresi dolmamış dünya, içinde oynadığın
/// dünya (`here`) ve az önce davet edildiğin dünya duyurulmaz. `hold`: oyundasın; yeniler
/// kaydedilmez ki oyun kapanınca hâlâ açıklarsa duyurulsunlar.
fn opened(
    seen: &OpenSeen,
    list: &FriendsList,
    invites: &[FriendInvite],
    here: Option<&str>,
    hold: bool,
    now: u64,
) -> (Vec<Opened>, OpenSeen) {
    let mut fresh = Vec::new();
    let mut next: OpenSeen = seen
        .iter()
        .filter(|(_, at)| now.saturating_sub(**at) < REOPEN_AFTER)
        .map(|(k, at)| (k.clone(), *at))
        .collect();
    for f in &list.friends {
        let Some(p) = f.presence.as_ref().filter(|p| p.state == "hosting") else {
            continue;
        };
        let Some((world, code)) = p
            .world
            .as_ref()
            .and_then(|w| Some((&w.name, w.code.as_ref()?)))
        else {
            continue;
        };
        let key = format!("{}:{code}", f.id);
        let known = next.contains_key(&key)
            || here == Some(code.as_str())
            || invites.iter().any(|i| i.from.id == f.id && i.code == *code);
        if !known {
            if hold {
                continue;
            }
            fresh.push(Opened {
                from: Person {
                    id: f.id.clone(),
                    handle: f.handle.clone(),
                    name: f.name.clone(),
                    avatar: f.avatar.clone(),
                    at: None,
                    equipped: f.equipped.clone(),
                },
                world: world.clone(),
                code: code.clone(),
            });
        }
        next.insert(key, now);
    }
    (fresh, next)
}

fn load_seen<T: DeserializeOwned + Default>(file: &Path) -> T {
    std::fs::read(file)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn save_seen<T: Serialize>(file: &Path, seen: &T) {
    if let Ok(b) = serde_json::to_vec(seen) {
        let tmp = file.with_extension("json.tmp");
        if std::fs::write(&tmp, b).is_ok() {
            let _ = std::fs::rename(tmp, file);
        }
    }
}

// ---- Durum yöneticisi ----

pub struct Friends {
    seen_file: PathBuf,
    open_file: PathBuf,
    view: Mutex<FriendsView>,
    sent: Mutex<Option<(Sent, Instant)>>,
    last_poll: Mutex<Option<Instant>>,
    noticed_at: Mutex<Option<Instant>>,
    /// Aynı anda iki yoklama aynı yeniyi iki kez duyurmasın.
    polling: tokio::sync::Mutex<()>,
    wake: tokio::sync::Notify,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Friends {
    pub fn new(app_data: &Path) -> Self {
        Self {
            seen_file: app_data.join(SEEN_FILE),
            open_file: app_data.join(OPEN_FILE),
            view: Mutex::new(FriendsView::default()),
            sent: Mutex::new(None),
            last_poll: Mutex::new(None),
            noticed_at: Mutex::new(None),
            polling: tokio::sync::Mutex::new(()),
            wake: tokio::sync::Notify::new(),
        }
    }

    pub fn view(&self) -> FriendsView {
        lock(&self.view).clone()
    }

    /// Döngü hemen bir adım atsın (ör. "Görünmez" değişti, dünya açıldı).
    pub fn nudge(&self) {
        self.wake.notify_one();
    }
}

async fn call(app: &AppHandle, action: &str, fields: Value) -> AppResult<Value> {
    let http = app.state::<AppState>().http.clone();
    let p2p = app.state::<Arc<P2p>>().inner().clone();
    crate::identity::call(&http, &p2p, action, fields, None).await
}

fn has_account(app: &AppHandle) -> bool {
    app.state::<AccountCache>().get().account.is_some()
}

fn set_view(app: &AppHandle, view: FriendsView) -> FriendsView {
    let fr = app.state::<Friends>();
    let changed = {
        let mut cur = lock(&fr.view);
        let changed = *cur != view;
        *cur = view.clone();
        changed
    };
    if changed {
        let _ = app.emit(EVENT_CHANGED, &view);
    }
    view
}

/// Listede yeni açılmış dünyalar. Arkadaş bildirimleri kapalıysa görüldü sayılır, duyurulmaz.
async fn newly_opened(
    app: &AppHandle,
    list: &FriendsList,
    invites: &[FriendInvite],
) -> Vec<Opened> {
    let file = app.state::<Friends>().open_file.clone();
    let seen: OpenSeen = load_seen(&file);
    let here = playing(app).await.and_then(|p| p.code);
    let now = crate::signed::now_secs();
    let find = |hold| opened(&seen, list, invites, here.as_deref(), hold, now);
    let (mut fresh, mut next) = find(false);
    // Süreçlere bakmak pahalı: yalnız duyurulacak bir şey varken.
    if !fresh.is_empty()
        && tokio::task::spawn_blocking(crate::join::client::minecraft_running)
            .await
            .unwrap_or(false)
    {
        (fresh, next) = find(true);
    }
    if next != seen {
        save_seen(&file, &next);
    }
    if !app.state::<SettingsStore>().get().friend_notifications {
        fresh.clear();
    }
    fresh
}

/// Listeyi sunucudan alır, saklar, değiştiyse arayüze bildirir; yenileri duyurur.
pub async fn poll(app: &AppHandle) -> AppResult<FriendsView> {
    let fr = app.state::<Friends>();
    let _guard = fr.polling.lock().await;
    *lock(&fr.last_poll) = Some(Instant::now());
    if !has_account(app) {
        return Ok(set_view(
            app,
            FriendsView {
                loaded: true,
                ..Default::default()
            },
        ));
    }
    match call(app, "friends.list", json!({})).await {
        Ok(v) => {
            if let Some(at) = v.get("emblemsAt").and_then(Value::as_u64) {
                crate::achievements::on_friends_at(app, at);
            }
            if let Some(at) = v.get("creditsAt").and_then(Value::as_u64) {
                crate::credits::on_friends_at(app, at);
            }
            let list: FriendsList = serde_json::from_value(v)?;
            let (mut fresh, seen) = diff(&load_seen(&fr.seen_file), &list);
            save_seen(&fr.seen_file, &seen);
            fresh.opened = newly_opened(app, &list, &fresh.invites).await;
            let view = set_view(
                app,
                FriendsView {
                    account: true,
                    loaded: true,
                    offline: false,
                    list,
                },
            );
            if !fresh.is_empty() {
                announce(app, &fresh);
            }
            Ok(view)
        }
        Err(e) if e.to_string().starts_with("[OFFLINE]") => {
            let mut view = fr.view();
            view.account = true;
            view.offline = true;
            Ok(set_view(app, view))
        }
        Err(e) if e.to_string().starts_with("[NO_ACCOUNT]") => Ok(set_view(
            app,
            FriendsView {
                loaded: true,
                ..Default::default()
            },
        )),
        Err(e) => Err(e),
    }
}

/// Ana pencere görünür mü (simge durumunda ya da tepside değil).
fn window_visible(app: &AppHandle) -> bool {
    app.get_webview_window("main")
        .is_some_and(|w| w.is_visible().unwrap_or(true) && !w.is_minimized().unwrap_or(false))
}

fn window_focused(app: &AppHandle) -> bool {
    app.get_webview_window("main")
        .is_some_and(|w| w.is_focused().unwrap_or(false) && window_visible(app))
}

/// Bildirim metinleri.
fn notice_texts(fresh: &Fresh) -> Vec<(String, String)> {
    let total = fresh.len();
    if total > MAX_NOTICES {
        return vec![(
            "Cubby".to_string(),
            tx!(
                "Arkadaşlarından {total} yeni haber var.",
                "You have {total} new updates from friends."
            ),
        )];
    }
    let shown = |p: &Person| {
        if p.name.is_empty() {
            format!("@{}", p.handle)
        } else {
            format!("{} (@{})", p.name, p.handle)
        }
    };
    // Zaten arkadaşın: kullanıcı adı gerekmez.
    let known = |p: &Person| {
        if p.name.is_empty() {
            format!("@{}", p.handle)
        } else {
            p.name.clone()
        }
    };
    let mut out: Vec<(String, String)> = fresh
        .invites
        .iter()
        .map(|i| {
            let who = shown(&i.from);
            let world = &i.world;
            (
                tx!("Dünya daveti", "World invite"),
                tx!(
                    "{who} seni {world} dünyasına çağırıyor.",
                    "{who} is inviting you to {world}."
                ),
            )
        })
        .collect();
    out.extend(fresh.opened.iter().map(|o| {
        let who = known(&o.from);
        let world = &o.world;
        (
            tx!("Dünya açıldı", "World open"),
            tx!("{who}, {world} dünyasını açtı.", "{who} opened {world}."),
        )
    }));
    out.extend(fresh.requests.iter().map(|p| {
        let who = shown(p);
        (
            tx!("Arkadaşlık isteği", "Friend request"),
            tx!(
                "{who} seninle arkadaş olmak istiyor.",
                "{who} wants to be your friend."
            ),
        )
    }));
    out
}

fn announce(app: &AppHandle, fresh: &Fresh) {
    let _ = app.emit(EVENT_NEW, fresh);
    if window_focused(app) || !app.state::<SettingsStore>().get().friend_notifications {
        return;
    }
    use tauri_plugin_notification::NotificationExt;
    let mut shown = false;
    for (title, body) in notice_texts(fresh) {
        match app.notification().builder().title(title).body(body).show() {
            Ok(()) => shown = true,
            Err(e) => background!("Arkadaş bildirimi gösterilemedi: {e}"),
        }
    }
    if shown {
        *lock(&app.state::<Friends>().noticed_at) = Some(Instant::now());
    }
}

/// Pencere öne geldi (bildirime tıklandı ya da ikinci kopya açıldı): az önce bildirim gösterildiyse
/// Arkadaşlar açılır.
pub fn on_focus(app: &AppHandle) {
    let Some(fr) = app.try_state::<Friends>() else {
        return;
    };
    let recent = lock(&fr.noticed_at)
        .take()
        .is_some_and(|at| at.elapsed() < OPEN_AFTER_NOTICE);
    if recent {
        let _ = app.emit(EVENT_OPEN, ());
    }
}

/// Şu an oynanan arkadaş dünyası.
async fn playing(app: &AppHandle) -> Option<Playing> {
    let joins = app.state::<Arc<JoinManager>>().inner().clone();
    let w = joins.get(&joins.playing_world()?).await.ok()?;
    Some(Playing {
        name: w.name,
        code: w
            .code
            .map(|c| crate::short_invite::normalize(&c).unwrap_or(c)),
    })
}

/// Şu anki durum: açık dünyalar ve oynanan arkadaş dünyası.
async fn current_beat(app: &AppHandle) -> Beat {
    let servers = app.state::<AppState>().servers.clone();
    let hosted: Vec<Hosted> = instance::list(app)
        .into_iter()
        .filter_map(|inst| {
            let short = crate::invite_live::current_short(&inst)?;
            let snap = servers.snapshot(&inst.id);
            if snap.status != crate::server::ServerStatus::Running {
                return None;
            }
            let max = paths::server_dir(app, &inst.id)
                .ok()
                .and_then(|d| Properties::load(&d).ok())
                .and_then(|p| p.get("max-players").and_then(|v| v.parse().ok()))
                .unwrap_or(20);
            Some(Hosted {
                name: inst.name,
                code: short.code,
                players: snap.players.len() as u32,
                max,
            })
        })
        .collect();
    let mut beat = compute(&hosted, playing(app).await);
    beat.player = crate::companion::player(app);
    beat
}

async fn presence(app: &AppHandle) {
    let fr = app.state::<Friends>();
    let want = if app.state::<SettingsStore>().get().invisible {
        Sent::Hidden(current_beat(app).await.play)
    } else {
        Sent::Beat(current_beat(app).await)
    };
    if !beat_due(lock(&fr.sent).as_ref(), &want) {
        return;
    }
    let result = match &want {
        Sent::Beat(b) => {
            call(
                app,
                "presence.beat",
                serde_json::to_value(b).unwrap_or_default(),
            )
            .await
        }
        Sent::Hidden(play) => call(app, "presence.hide", json!({ "play": play })).await,
    };
    match result {
        Ok(_) => *lock(&fr.sent) = Some((want, Instant::now())),
        Err(e) => background!("Arkadaşlara durum gönderilemedi: {e}"),
    }
}

async fn tick(app: &AppHandle) {
    let fr = app.state::<Friends>();
    if !has_account(app) {
        *lock(&fr.sent) = None;
        if fr.view().account {
            let _ = poll(app).await;
        }
        return;
    }
    presence(app).await;
    // Oyundayken de sık: arkadaşın oyundaki adı gelince skin'i ve pelerini hemen görünsün.
    let every = if window_visible(app) || crate::companion::player(app).is_some() {
        POLL_VISIBLE
    } else {
        POLL_HIDDEN
    };
    let due = lock(&fr.last_poll).is_none_or(|at| at.elapsed() >= every);
    if due && let Err(e) = poll(app).await {
        background!("Arkadaş listesi alınamadı: {e}");
    }
}

/// Döngüyü kurar; sunucu durumu ve oyuncu olayları onu hemen uyandırır.
pub fn install(app: &AppHandle, app_data: &Path) {
    app.manage(Friends::new(app_data));
    for event in [crate::server::EVENT_STATUS, crate::server::EVENT_PLAYERS] {
        let handle = app.clone();
        app.listen_any(event, move |_| handle.state::<Friends>().nudge());
    }
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        // Açılışın işine karışmasın.
        tokio::time::sleep(Duration::from_secs(5)).await;
        loop {
            tick(&handle).await;
            let fr = handle.state::<Friends>();
            tokio::select! {
                _ = tokio::time::sleep(TICK) => {}
                _ = fr.wake.notified() => {}
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn person(id: &str, at: u64) -> Person {
        Person {
            id: id.into(),
            handle: format!("h{id}"),
            name: format!("N{id}"),
            avatar: "/heads/preset-1.png".into(),
            at: Some(at),
            equipped: Default::default(),
        }
    }

    fn invite(id: &str) -> FriendInvite {
        FriendInvite {
            id: id.into(),
            from: person("x", 0),
            code: "K7M2QX".into(),
            world: "Köy".into(),
            at: 1,
        }
    }

    #[test]
    fn presence_prefers_hosting_then_playing() {
        let a = Hosted {
            name: "A".into(),
            code: "AAAAAA".into(),
            players: 1,
            max: 10,
        };
        let b = Hosted {
            name: "B".into(),
            code: "BBBBBB".into(),
            players: 3,
            max: 20,
        };
        let playing = || {
            Some(Playing {
                name: "Ayşe'nin dünyası".into(),
                code: Some("K7M2QX".into()),
            })
        };
        let beat = compute(&[a.clone(), b], playing());
        assert_eq!(beat.state, "hosting");
        let w = beat.world.unwrap();
        assert_eq!((w.name.as_str(), w.players, w.max), ("B", 3, 20));
        assert_eq!(w.code.as_deref(), Some("BBBBBB"));

        let beat = compute(&[], playing());
        assert_eq!(beat.state, "playing");
        assert_eq!(beat.world.unwrap().name, "Ayşe'nin dünyası");

        let beat = compute(&[], None);
        assert_eq!(beat.state, "online");
        assert!(beat.world.is_none());
        assert_eq!(
            serde_json::to_value(&beat).unwrap(),
            json!({ "state": "online" })
        );
        assert_eq!(
            serde_json::to_value(compute(&[a], None)).unwrap(),
            json!({ "state": "hosting", "world": { "name": "A", "code": "AAAAAA", "players": 1, "max": 10 } })
        );
    }

    #[test]
    fn beat_resends_on_change_or_after_a_minute() {
        let online = Sent::Beat(compute(&[], None));
        assert!(beat_due(None, &online));
        let fresh = (online.clone(), Instant::now());
        assert!(!beat_due(Some(&fresh), &online));
        assert!(beat_due(Some(&fresh), &Sent::Hidden(None)));
        let old = (online.clone(), Instant::now() - BEAT_EVERY);
        assert!(beat_due(Some(&old), &online));
        // Gizlilik bir kez gider.
        let hidden = (Sent::Hidden(None), Instant::now() - BEAT_EVERY * 3);
        assert!(!beat_due(Some(&hidden), &Sent::Hidden(None)));
        assert!(beat_due(Some(&hidden), &online));
        // Görünmezken oynanan dünya: kod süresi dolmasın diye yenilenir.
        let playing = Sent::Hidden(Some("AAAAAA".into()));
        assert!(beat_due(
            Some(&(playing.clone(), Instant::now() - BEAT_EVERY)),
            &playing
        ));
        assert!(!beat_due(
            Some(&(playing.clone(), Instant::now())),
            &playing
        ));
    }

    #[test]
    fn diff_finds_only_new_requests_and_invites() {
        let list = FriendsList {
            incoming: vec![person("a", 1), person("b", 2)],
            invites: vec![invite("i1")],
            ..Default::default()
        };
        let (fresh, seen) = diff(&BTreeSet::new(), &list);
        assert_eq!(fresh.requests.len(), 2);
        assert_eq!(fresh.invites.len(), 1);

        // Aynı liste: yeni yok.
        let (again, seen2) = diff(&seen, &list);
        assert!(again.is_empty());
        assert_eq!(seen, seen2);

        // a gitti, a yeniden istedi (yeni zaman), yeni davet geldi.
        let list = FriendsList {
            incoming: vec![person("a", 9), person("b", 2)],
            invites: vec![invite("i1"), invite("i2")],
            ..Default::default()
        };
        let (fresh, seen3) = diff(&seen2, &list);
        assert_eq!(
            fresh
                .requests
                .iter()
                .map(|p| p.id.as_str())
                .collect::<Vec<_>>(),
            ["a"]
        );
        assert_eq!(
            fresh
                .invites
                .iter()
                .map(|i| i.id.as_str())
                .collect::<Vec<_>>(),
            ["i2"]
        );
        // Listede olmayanlar kümeden düşer.
        assert!(!seen3.contains("r:a:1"));
        assert_eq!(seen3.len(), 4);
    }

    fn friend(id: &str, state: &str, code: Option<&str>) -> Friend {
        Friend {
            id: id.into(),
            handle: format!("h{id}"),
            name: format!("N{id}"),
            avatar: String::new(),
            presence: Some(Presence {
                state: state.into(),
                world: Some(PresenceWorld {
                    name: "Köy".into(),
                    code: code.map(Into::into),
                    players: 0,
                    max: 10,
                }),
                player: None,
                at: 1,
            }),
            equipped: Default::default(),
        }
    }

    fn friends(friends: Vec<Friend>) -> FriendsList {
        FriendsList {
            friends,
            ..Default::default()
        }
    }

    #[test]
    fn an_opened_world_is_announced_once() {
        let open = friends(vec![friend("a", "hosting", Some("K7M2QX"))]);
        let closed = friends(vec![friend("a", "online", None)]);
        let t = 1_000_000;
        let (fresh, seen) = opened(&OpenSeen::new(), &open, &[], None, false, t);
        assert_eq!(fresh.len(), 1);
        assert_eq!(
            (fresh[0].from.name.as_str(), fresh[0].world.as_str()),
            ("Na", "Köy")
        );
        assert_eq!(fresh[0].code, "K7M2QX");

        // Saatlerce açık kalır: her yoklama süreyi yeniler, yeniden duyurulmaz.
        let mut seen = seen;
        for i in 1..200 {
            let (again, next) = opened(&seen, &open, &[], None, false, t + i * 90);
            assert!(again.is_empty());
            seen = next;
        }
        // Kapanıp kısa sürede açılır: duyurulmaz.
        let end = t + 199 * 90;
        let (_, seen) = opened(&seen, &closed, &[], None, false, end + 90);
        let (again, _) = opened(&seen, &open, &[], None, false, end + REOPEN_AFTER - 1);
        assert!(again.is_empty());
        // Uzun süre kapalı kaldıktan sonra yeniden duyurulur; eski kayıt da düşmüştür.
        let (_, gone) = opened(&seen, &closed, &[], None, false, end + REOPEN_AFTER);
        assert!(gone.is_empty());
        let (again, _) = opened(&seen, &open, &[], None, false, end + REOPEN_AFTER);
        assert_eq!(again.len(), 1);
    }

    #[test]
    fn a_world_opened_while_playing_waits_for_the_game() {
        let open = friends(vec![friend("a", "hosting", Some("K7M2QX"))]);
        let (fresh, seen) = opened(&OpenSeen::new(), &open, &[], None, true, 100);
        assert!(fresh.is_empty() && seen.is_empty());
        let (fresh, _) = opened(&seen, &open, &[], None, false, 200);
        assert_eq!(fresh.len(), 1);

        // İçinde oynadığın dünya çıkınca da duyurulmaz.
        let (_, seen) = opened(&OpenSeen::new(), &open, &[], Some("K7M2QX"), true, 100);
        let (fresh, _) = opened(&seen, &open, &[], None, false, 200);
        assert!(fresh.is_empty());
    }

    #[test]
    fn only_joinable_worlds_of_others_are_announced() {
        // Kodu olmayan dünya, başkasının dünyasında oynayan ve çevrimdışı arkadaş duyurulmaz.
        let mut offline = friend("c", "hosting", Some("CCCCCC"));
        offline.presence = None;
        let list = friends(vec![
            friend("a", "hosting", None),
            friend("b", "playing", Some("BBBBBB")),
            offline,
        ]);
        assert!(
            opened(&OpenSeen::new(), &list, &[], None, false, 1)
                .0
                .is_empty()
        );
        // Aynı anda davet de geldiyse yalnız davet görünür.
        let list = friends(vec![friend("x", "hosting", Some("K7M2QX"))]);
        let (fresh, seen) = opened(&OpenSeen::new(), &list, &[invite("i1")], None, false, 1);
        assert!(fresh.is_empty());
        assert_eq!(seen.len(), 1);
    }

    #[test]
    fn seen_survives_a_restart() {
        let dir = std::env::temp_dir().join(format!("cubby-friends-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join(SEEN_FILE);
        assert!(load_seen::<BTreeSet<String>>(&file).is_empty());
        let (_, seen) = diff(
            &BTreeSet::new(),
            &FriendsList {
                incoming: vec![person("a", 1)],
                ..Default::default()
            },
        );
        save_seen(&file, &seen);
        assert_eq!(load_seen::<BTreeSet<String>>(&file), seen);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn parses_the_server_list() {
        let v = json!({
            "friends": [
                { "id": "f1", "handle": "ayse", "name": "Ayşe", "avatar": "/heads/preset-2.png",
                  "presence": { "state": "hosting", "world": { "name": "Köy", "code": "K7M2QX", "players": 2, "max": 10 }, "at": 5 } },
                { "id": "f2", "handle": "can", "name": "Can", "avatar": "/avatar/f2/3", "presence": null }
            ],
            "incoming": [{ "id": "r1", "handle": "deniz", "name": "Deniz", "avatar": "/heads/preset-0.png", "at": 7 }],
            "outgoing": [],
            "invites": [{ "id": "i1", "from": { "id": "f1", "handle": "ayse", "name": "Ayşe", "avatar": "" },
                          "code": "K7M2QX", "world": { "name": "Köy" }, "at": 9 }]
        });
        let list: FriendsList = serde_json::from_value(v).unwrap();
        assert_eq!(list.friends[0].presence.as_ref().unwrap().state, "hosting");
        assert!(list.friends[1].presence.is_none());
        assert_eq!(list.incoming[0].at, Some(7));
        assert_eq!(list.invites[0].world, "Köy");
        let view = serde_json::to_value(FriendsView {
            account: true,
            loaded: true,
            offline: false,
            list,
        })
        .unwrap();
        assert_eq!(view["friends"][0]["handle"], "ayse");
        assert_eq!(view["invites"][0]["world"], "Köy");
    }

    #[test]
    fn many_news_become_one_notice() {
        crate::i18n::set_lang(crate::i18n::Lang::En);
        let fresh = Fresh {
            requests: vec![person("a", 1)],
            invites: vec![invite("i1")],
            opened: vec![Opened {
                from: person("b", 1),
                world: "Köy".into(),
                code: "K7M2QX".into(),
            }],
        };
        let texts = notice_texts(&fresh);
        assert_eq!(texts.len(), 3);
        assert_eq!(texts[0].1, "Nx (@hx) is inviting you to Köy.");
        assert_eq!(texts[1].1, "Nb opened Köy.");
        assert_eq!(texts[2].1, "Na (@ha) wants to be your friend.");
        let many = Fresh {
            requests: (0..4).map(|i| person(&i.to_string(), 1)).collect(),
            ..Default::default()
        };
        assert_eq!(notice_texts(&many).len(), 1);
    }

    /// Gerçek sunucuya karşı (ör. `vercel dev`):
    /// `CUBBY_JOIN_WEB=http://localhost:3007 cargo test live_friends -- --ignored`.
    #[tokio::test]
    #[ignore]
    async fn live_friends() {
        async fn go(p: &P2p, action: &str, fields: Value) -> AppResult<Value> {
            crate::identity::call(&reqwest::Client::new(), p, action, fields, None).await
        }
        let bind = || async {
            let dir = std::env::temp_dir().join(format!("cubby-fr-{}", crate::signed::nonce()));
            std::fs::create_dir_all(&dir).unwrap();
            P2p::bind(&dir).await.unwrap()
        };
        let (a, b) = (bind().await, bind().await);
        let mut ids = Vec::new();
        for (p, name) in [(&a, "A"), (&b, "B")] {
            let handle = format!("f{}", &p.id()[..8]);
            let v = go(
                p,
                "account.create",
                json!({ "handle": handle, "name": name, "avatar": "preset:1", "label": "Test" }),
            )
            .await
            .unwrap();
            ids.push((v["account"]["id"].as_str().unwrap().to_string(), handle));
        }
        let (a_id, _) = ids[0].clone();
        let (b_id, b_handle) = ids[1].clone();

        // İstek, kabul.
        let sent = go(&a, "friends.request", json!({ "handle": b_handle }))
            .await
            .unwrap();
        assert_eq!(sent["status"], "sent");
        // Aynı istek yeniden gönderilirse yine beklemede kalır.
        let again = go(&a, "friends.request", json!({ "handle": b_handle }))
            .await
            .unwrap();
        assert_eq!(again["status"], "sent");
        let list: FriendsList =
            serde_json::from_value(go(&b, "friends.list", json!({})).await.unwrap()).unwrap();
        assert_eq!(list.incoming[0].id, a_id);
        let (fresh, _) = diff(&BTreeSet::new(), &list);
        assert_eq!(fresh.requests.len(), 1);
        go(&b, "friends.accept", json!({ "account": a_id }))
            .await
            .unwrap();

        // Durum yalnız arkadaşa görünür; gizlenince düşer.
        let beat = compute(
            &[Hosted {
                name: "Köy".into(),
                code: "K7M2QX".into(),
                players: 2,
                max: 10,
            }],
            None,
        );
        go(&a, "presence.beat", serde_json::to_value(&beat).unwrap())
            .await
            .unwrap();
        let list: FriendsList =
            serde_json::from_value(go(&b, "friends.list", json!({})).await.unwrap()).unwrap();
        let p = list.friends[0].presence.clone().unwrap();
        assert_eq!(p.state, "hosting");
        assert_eq!(p.world.unwrap().players, 2);
        go(&a, "presence.hide", json!({})).await.unwrap();
        let list: FriendsList =
            serde_json::from_value(go(&b, "friends.list", json!({})).await.unwrap()).unwrap();
        assert!(list.friends[0].presence.is_none());

        // Kaldır; temizlik.
        go(&a, "friends.remove", json!({ "account": b_id }))
            .await
            .unwrap();
        let list: FriendsList =
            serde_json::from_value(go(&a, "friends.list", json!({})).await.unwrap()).unwrap();
        assert!(list.friends.is_empty());
        for p in [&a, &b] {
            go(p, "account.delete", json!({})).await.unwrap();
        }
    }
}
