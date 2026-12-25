//! Oyun içi Cubby: eşlikçi modun bağlandığı yerel kapı.
//!
//! - Cubby bir dünyayı açarken oyun klasörüne `config/cubby/session.json` yazar (kapı, anahtar,
//!   oturum, dünyanın adresi). Mod bunu okur ve bağlandığı sunucu o adresse kendini tanıtır.
//! - Oyunda gösterilecek her şeyi (arkadaşlar, kupalar, kozmetikler; çevrilmiş metinler ve
//!   çizilmiş görseller) arayüz hazırlar ve `companion_publish` / `companion_asset` ile buraya
//!   bırakır; mod yalnız gösterir. Böylece çeviri ve çizimler tek yerde kalır.
//! - Mod olayları uzun yoklamayla alır (`GET /v1/events?since=`), işlemleri (`davet`, `giy`,
//!   `Cubby'yi aç`) `POST /v1/action` ile ister.
//!
//! Kapı yalnız `127.0.0.1`'i dinler, her açılışta yeni bir anahtar ister ve tarayıcıdan gelen
//! (`Origin`'li) istekleri reddeder.

pub mod install;
mod server;

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU16, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use crate::error::{AppError, AppResult};

/// Arayüze: oyunda Cubby'ye bağlı bir oturum açıldı ya da kapandı (`CompanionState`).
pub const EVENT_STATE: &str = "companion://state";
/// Arayüze: oyundan "Cubby'yi aç" istendi (`{ tab }`).
pub const EVENT_OPEN: &str = "companion://open";

const SESSION_FILE: &str = "session.json";
/// Bu kadar süre istek gelmeyen oturum kapanmış sayılır (mod olayları sürekli yoklar).
const SESSION_IDLE: Duration = Duration::from_secs(90);
/// Kuyrukta en çok bu kadar olay tutulur.
const MAX_EVENTS: usize = 200;
/// Uzun yoklamanın en uzun bekleyişi.
pub(crate) const POLL_WAIT: Duration = Duration::from_secs(25);
const MAX_ASSET: usize = 2 * 1024 * 1024;
const MAX_ASSETS: usize = 400;

/// Oturumun dünyası: kendi dünyan ya da katıldığın arkadaş dünyası.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldRef {
    /// `own` ya da `joined`.
    pub kind: String,
    /// Kendi dünyanda örnek kimliği, katıldığında katılım anahtarı.
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone)]
struct Session {
    world: WorldRef,
    /// Modun bağlanması beklenen sunucu (`localhost:25565`, `127.0.0.1:25601`).
    address: String,
    game_dir: PathBuf,
    player: Option<String>,
    /// Mod kendini tanıttı ve adres tuttu.
    active: bool,
    last_seen: Instant,
}

/// Arayüze giden özet.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionState {
    /// Oyunda Cubby'ye bağlı en az bir oturum var.
    pub active: bool,
    pub world: Option<WorldRef>,
    pub player: Option<String>,
}

#[derive(Default)]
struct Inner {
    sessions: HashMap<String, Session>,
    view: Option<Value>,
    assets: HashMap<String, Arc<Vec<u8>>>,
    events: VecDeque<(u64, Value)>,
    seq: u64,
    /// Son oynatmada eşlikçi mod eklenmediyse nedeni (oyuncuya Oyna'dan sonra söylenir).
    skip: Option<(Instant, String)>,
}

pub struct Companion {
    token: String,
    port: AtomicU16,
    inner: Mutex<Inner>,
    wake: tokio::sync::Notify,
}

fn lock(m: &Mutex<Inner>) -> std::sync::MutexGuard<'_, Inner> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// 64 haneli rastgele anahtar (iki v4 UUID'nin rastgele baytları).
fn new_token() -> String {
    format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}

/// `localhost:25565` ≡ `127.0.0.1:25565` ≡ `localhost` (varsayılan kapı); büyük-küçük harf önemsiz.
pub fn same_address(a: &str, b: &str) -> bool {
    // Tek oyunculu dünya (`solo:<klasör>`): klasör adı tutmalı.
    let (sa, sb) = (
        crate::client::solo_world(a.trim()),
        crate::client::solo_world(b.trim()),
    );
    if sa.is_some() || sb.is_some() {
        return matches!((sa, sb), (Some(x), Some(y)) if x.eq_ignore_ascii_case(y));
    }
    fn norm(s: &str) -> Option<(String, u16)> {
        let s = s.trim().to_ascii_lowercase();
        let (host, port) = match s.rsplit_once(':') {
            Some((h, p)) => (h.to_string(), p.parse().ok()?),
            None => (s.clone(), 25565),
        };
        let host = match host.as_str() {
            "localhost" | "127.0.0.1" | "::1" | "[::1]" => "loopback".to_string(),
            _ => host,
        };
        Some((host, port))
    }
    matches!((norm(a), norm(b)), (Some(x), Some(y)) if x == y)
}

/// Görsel anahtarı: küçük harf, rakam, `.`, `_`, `-`; en çok 80 karakter.
pub fn valid_asset_key(k: &str) -> bool {
    !k.is_empty()
        && k.len() <= 80
        && k.bytes().all(|b| {
            b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'.' | b'_' | b'-')
        })
}

/// Sabit sürede karşılaştırma (anahtar tahmini zamanlamadan sızmasın).
pub(crate) fn token_eq(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0u8, |acc, (x, y)| acc | (x ^ y))
            == 0
}

impl Companion {
    fn new() -> Self {
        Self {
            token: new_token(),
            port: AtomicU16::new(0),
            inner: Mutex::new(Inner::default()),
            wake: tokio::sync::Notify::new(),
        }
    }

    pub(crate) fn token(&self) -> &str {
        &self.token
    }

    pub fn port(&self) -> u16 {
        self.port.load(Ordering::Relaxed)
    }

    fn state(&self) -> CompanionState {
        let inner = lock(&self.inner);
        let live = inner
            .sessions
            .values()
            .filter(|s| s.active)
            .max_by_key(|s| s.last_seen);
        // Oyun henüz dünyaya girmediyse (ana menü) en son açılan oturumun dünyası: arayüz görünümü
        // önceden hazırlar.
        let any = live.or_else(|| inner.sessions.values().max_by_key(|s| s.last_seen));
        CompanionState {
            active: live.is_some(),
            world: any.map(|s| s.world.clone()),
            player: live.and_then(|s| s.player.clone()),
        }
    }

    /// Oturumdan gelen her istek onu canlı tutar. Bilinmeyen oturum `None`; ikinci değer modun
    /// o dünyaya bağlı olup olmadığı (ana menüde görünüm okunabilir, işlem yapılamaz).
    pub(crate) fn touch(&self, session: &str) -> Option<(WorldRef, bool)> {
        let mut inner = lock(&self.inner);
        let s = inner.sessions.get_mut(session)?;
        s.last_seen = Instant::now();
        Some((s.world.clone(), s.active))
    }

    /// Mod kendini tanıttı. Sunucu adresi oturumunkiyle tutmazsa (başka bir sunucu) pasif kalır.
    pub(crate) fn hello(
        &self,
        session: &str,
        server: &str,
        player: Option<String>,
    ) -> Option<WorldRef> {
        let mut inner = lock(&self.inner);
        let s = inner.sessions.get_mut(session)?;
        s.last_seen = Instant::now();
        s.active = same_address(&s.address, server);
        if !s.active {
            eprintln!(
                "companion: oyunun sunucusu ({server}) oturumunkiyle ({}) tutmuyor",
                s.address
            );
        }
        s.player = player.filter(|p| valid_player(p));
        s.active.then(|| s.world.clone())
    }

    pub(crate) fn bye(&self, session: &str) {
        if let Some(s) = lock(&self.inner).sessions.get_mut(session) {
            s.active = false;
        }
    }

    /// Süresi geçen oturumları kapatır; değişiklik olduysa true.
    fn expire(&self) -> bool {
        let mut inner = lock(&self.inner);
        let mut changed = false;
        for s in inner.sessions.values_mut() {
            if s.active && s.last_seen.elapsed() > SESSION_IDLE {
                s.active = false;
                changed = true;
            }
        }
        changed
    }

    pub(crate) fn view(&self) -> Option<Value> {
        lock(&self.inner).view.clone()
    }

    pub(crate) fn asset(&self, key: &str) -> Option<Arc<Vec<u8>>> {
        lock(&self.inner).assets.get(key).cloned()
    }

    pub fn push_event(&self, event: Value) {
        {
            let mut inner = lock(&self.inner);
            inner.seq += 1;
            let seq = inner.seq;
            inner.events.push_back((seq, event));
            while inner.events.len() > MAX_EVENTS {
                inner.events.pop_front();
            }
        }
        self.wake.notify_waiters();
    }

    /// `since`'ten sonraki olaylar ve son sıra numarası. Cubby yeniden açıldıysa (mod daha büyük
    /// bir numara bilir) baştan alınır.
    pub(crate) fn events_since(&self, since: u64) -> (u64, Vec<Value>) {
        let inner = lock(&self.inner);
        let since = if since > inner.seq { 0 } else { since };
        let list = inner
            .events
            .iter()
            .filter(|(n, _)| *n > since)
            .map(|(n, e)| {
                let mut e = e.clone();
                if let Value::Object(o) = &mut e {
                    o.insert("seq".into(), json!(n));
                }
                e
            })
            .collect();
        (inner.seq, list)
    }

    pub(crate) async fn wait(&self) {
        let _ = tokio::time::timeout(POLL_WAIT, self.wake.notified()).await;
    }
}

/// Minecraft adı: 1–16 harf, rakam ya da `_`.
pub fn valid_player(p: &str) -> bool {
    (1..=16).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

/// Oyun klasöründe mod için oturum dosyası (`config/cubby/session.json`).
pub fn session_path(game_dir: &Path) -> PathBuf {
    game_dir.join("config").join("cubby").join(SESSION_FILE)
}

/// Oyun bu kadar saniye içinde açılırsa mod ilk ana ekranda dünyaya kendiliğinden girer.
const JOIN_WINDOW_SECS: u64 = 10 * 60;

/// Modun okuduğu oturum dosyasının içeriği. `joinUntil`: TLauncher gibi Quick Play bayrağını silen
/// launcher'larda giriş modun ana ekranından yapılır; süre geçtiyse (eski oturum) girilmez.
fn session_body(port: u16, token: &str, id: &str, address: &str, world: &str, now: u64) -> Value {
    json!({
        "v": 1,
        "port": port,
        "token": token,
        "session": id,
        "address": address,
        "world": world,
        "joinUntil": now + JOIN_WINDOW_SECS,
    })
}

/// Bu dünya Cubby'den açılıyor: oturum açar ve modun okuyacağı dosyayı yazar. Aynı oyun
/// klasöründeki eski oturum kapanır (tek oyun bir klasörü kullanır).
pub fn open_session(
    app: &AppHandle,
    game_dir: &Path,
    world: WorldRef,
    address: &str,
) -> AppResult<()> {
    let c = app.state::<Companion>();
    if c.port() == 0 {
        return Err(AppError::msg("companion: kapı açık değil"));
    }
    let id = uuid::Uuid::new_v4().simple().to_string();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let body = session_body(c.port(), c.token(), &id, address, &world.name, now);
    let path = session_path(game_dir);
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    crate::client::write_atomic(&path, serde_json::to_string_pretty(&body)?.as_bytes())?;
    let mut inner = lock(&c.inner);
    inner.sessions.retain(|_, s| s.game_dir != game_dir);
    inner.sessions.insert(
        id,
        Session {
            world,
            address: address.to_string(),
            game_dir: game_dir.to_path_buf(),
            player: None,
            active: false,
            last_seen: Instant::now(),
        },
    );
    drop(inner);
    // Arayüz görünümü oyun açılmadan hazırlasın.
    emit_state(app);
    Ok(())
}

/// Oyundaki Minecraft adı (bağlı bir oturum varsa): arkadaşlara giden varlık bilgisine eklenir.
pub fn player(app: &AppHandle) -> Option<String> {
    app.try_state::<Companion>()?.state().player
}

/// Kapanırken oturum dosyaları silinir; Cubby kapalıyken mod hiçbir şey yapmaz.
pub fn shutdown(app: &AppHandle) {
    let Some(c) = app.try_state::<Companion>() else {
        return;
    };
    let dirs: Vec<PathBuf> = lock(&c.inner)
        .sessions
        .values()
        .map(|s| s.game_dir.clone())
        .collect();
    for d in dirs {
        let _ = std::fs::remove_file(session_path(&d));
    }
}

fn emit_state(app: &AppHandle) {
    let state = app.state::<Companion>().state();
    let _ = app.emit(EVENT_STATE, &state);
    // Oyun adı varlık bilgisine girsin/çıksın.
    app.state::<crate::friends::Friends>().nudge();
}

pub(crate) fn on_sessions_changed(app: &AppHandle) {
    emit_state(app);
}

pub fn install(app: &AppHandle) {
    app.manage(Companion::new());
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = server::serve(handle).await {
            background!("companion: kapı açılamadı: {e}");
        }
    });
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(30)).await;
            if handle.state::<Companion>().expire() {
                emit_state(&handle);
            }
        }
    });
}

// ---- Komutlar (arayüz) ----

/// Oyunda bağlı bir oturum var mı, hangi dünyada.
#[tauri::command]
pub fn companion_state(app: AppHandle) -> CompanionState {
    app.state::<Companion>().state()
}

/// Oyunda gösterilecek görünüm (arayüz hazırlar: çevrilmiş metinler, görsel anahtarları).
#[tauri::command]
pub fn companion_publish(app: AppHandle, view: Value) -> AppResult<()> {
    let c = app.state::<Companion>();
    let changed = {
        let mut inner = lock(&c.inner);
        let changed = inner.view.as_ref() != Some(&view);
        inner.view = Some(view);
        changed
    };
    if changed {
        c.push_event(json!({ "type": "view" }));
    }
    Ok(())
}

/// Bir görseli (PNG, base64) bırakır. Aynı anahtar yeniden gelirse yenisi geçer.
#[tauri::command]
pub fn companion_asset(app: AppHandle, key: String, png: String) -> AppResult<()> {
    if !valid_asset_key(&key) {
        return Err(AppError::msg("companion: geçersiz görsel anahtarı"));
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(png.as_bytes())
        .map_err(|_| AppError::msg("companion: görsel çözülemedi"))?;
    store_asset(&app, key, bytes)
}

fn store_asset(app: &AppHandle, key: String, bytes: Vec<u8>) -> AppResult<()> {
    if bytes.len() > MAX_ASSET || !bytes.starts_with(b"\x89PNG") {
        return Err(AppError::msg("companion: görsel PNG değil ya da çok büyük"));
    }
    let c = app.state::<Companion>();
    let mut inner = lock(&c.inner);
    if inner.assets.len() >= MAX_ASSETS && !inner.assets.contains_key(&key) {
        inner.assets.clear();
    }
    inner.assets.insert(key, Arc::new(bytes));
    Ok(())
}

/// Kapak görselinin oyunda gösterilecek genişliği (piksel).
const COVER_WIDTH: u32 = 640;

/// Dünyanın kapağını küçültüp PNG olarak bırakır (`kind`: `own` ya da `joined`).
#[tauri::command]
pub async fn companion_asset_cover(
    app: AppHandle,
    key: String,
    kind: String,
    id: String,
) -> AppResult<()> {
    if !valid_asset_key(&key) {
        return Err(AppError::msg("companion: geçersiz görsel anahtarı"));
    }
    let file = crate::media::cover_file(&app, &kind, &id)
        .ok_or_else(|| AppError::msg("companion: kapak yok"))?;
    let png = tauri::async_runtime::spawn_blocking(move || -> AppResult<Vec<u8>> {
        let img = image::open(&file)
            .map_err(|e| AppError::msg(format!("companion: kapak okunamadı: {e}")))?;
        let img = if img.width() > COVER_WIDTH {
            img.resize(COVER_WIDTH, u32::MAX, image::imageops::FilterType::Triangle)
        } else {
            img
        };
        let mut out = std::io::Cursor::new(Vec::new());
        img.to_rgb8()
            .write_to(&mut out, image::ImageFormat::Png)
            .map_err(|e| AppError::msg(format!("companion: kapak yazılamadı: {e}")))?;
        Ok(out.into_inner())
    })
    .await
    .map_err(|e| AppError::msg(e.to_string()))??;
    store_asset(&app, key, png)
}

/// İndirilmesine izin verilen skin adresi: Cubby'nin sitesinde bir yol (`/avatar/…`, `/heads/…`)
/// ya da Minecraft'ın skin sunucusu. Başka adrese istek atılmaz.
fn skin_url(src: &str) -> Option<String> {
    if src.starts_with('/') && !src.starts_with("//") && !src.contains("..") {
        return Some(format!("{}{src}", crate::short_invite::web()));
    }
    let rest = src
        .strip_prefix("https://textures.minecraft.net/")
        .or_else(|| src.strip_prefix("http://textures.minecraft.net/"))?;
    (!rest.contains("..")).then(|| format!("https://textures.minecraft.net/{rest}"))
}

/// Bir skin'i (PNG) indirip bırakır; oyun kafayı skin'den kendisi keser.
#[tauri::command]
pub async fn companion_asset_skin(app: AppHandle, key: String, src: String) -> AppResult<()> {
    if !valid_asset_key(&key) {
        return Err(AppError::msg("companion: geçersiz görsel anahtarı"));
    }
    let url =
        skin_url(&src).ok_or_else(|| AppError::msg("companion: izin verilmeyen skin adresi"))?;
    let res = reqwest::Client::new()
        .get(url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?;
    let bytes = res.bytes().await?;
    store_asset(&app, key, bytes.to_vec())
}

/// Modrinth ikonunu oyundaki panel için 32 px PNG olarak bırakır; anahtarını döner. Olmazsa `None`
/// (panel ikonsuz gösterir).
pub(crate) async fn icon_asset(app: &AppHandle, project_id: &str, url: &str) -> Option<String> {
    let id: String = project_id
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(40)
        .collect();
    let key = format!("packicon.{id}");
    if !valid_asset_key(&key) || !url.starts_with("https://cdn.modrinth.com/") {
        return None;
    }
    if app.state::<Companion>().asset(&key).is_some() {
        return Some(key);
    }
    let bytes = reqwest::Client::new()
        .get(url)
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .bytes()
        .await
        .ok()?;
    let png = tokio::task::spawn_blocking(move || icon_png(&bytes))
        .await
        .ok()??;
    store_asset(app, key.clone(), png).ok()?;
    Some(key)
}

/// Görseli 32×32 PNG'ye çevirir (piksel sanatı bozulmasın diye küçükse en yakın komşu).
fn icon_png(bytes: &[u8]) -> Option<Vec<u8>> {
    use image::imageops::FilterType;
    let img = image::load_from_memory(bytes).ok()?;
    let filter = if img.width() <= 64 {
        FilterType::Nearest
    } else {
        FilterType::Triangle
    };
    let small = img.resize_exact(32, 32, filter).to_rgba8();
    let mut out = std::io::Cursor::new(Vec::new());
    small.write_to(&mut out, image::ImageFormat::Png).ok()?;
    Some(out.into_inner())
}

/// Günlük dosyası bu boyutu geçince eskisi `cubby.old.log` olur.
const LOG_MAX: u64 = 512 * 1024;
/// Atlanma notu bu kadar süre içindeki oynatmaya aittir.
const SKIP_FRESH: Duration = Duration::from_secs(120);

/// Oyun içi Cubby kararlarını `logs/cubby.log`'a yazar (sorun olunca nedeni buradan okunur).
pub fn log(app: &AppHandle, line: &str) {
    use std::io::Write;
    let Ok(dir) = app.path().app_data_dir().map(|d| d.join("logs")) else {
        return;
    };
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let path = dir.join("cubby.log");
    if std::fs::metadata(&path).is_ok_and(|m| m.len() > LOG_MAX) {
        let _ = std::fs::rename(&path, dir.join("cubby.old.log"));
    }
    let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
    {
        let _ = writeln!(f, "[{now}] {line}");
    }
}

/// Eşlikçi mod bu oynatmada eklenmedi: günlüğe yazılır; `tell` ise oyuncuya da söylenir.
pub fn skipped(app: &AppHandle, world: &str, why: &str, tell: Option<String>) {
    log(app, &format!("companion: {world}: eklenmedi ({why})"));
    if let (Some(text), Some(c)) = (tell, app.try_state::<Companion>()) {
        lock(&c.inner).skip = Some((Instant::now(), text));
    }
}

/// Eşlikçi mod bu dünyaya eklendi (günlük için).
pub fn added(app: &AppHandle, world: &str) {
    log(app, &format!("companion: {world}: eklendi"));
}

/// Son oynatmanın atlanma notu (bir kez okunur).
pub fn take_skip(app: &AppHandle) -> Option<String> {
    let c = app.try_state::<Companion>()?;
    let (at, text) = lock(&c.inner).skip.take()?;
    (at.elapsed() < SKIP_FRESH).then_some(text)
}

/// Oyunda duyurulacak bir olay (başarım, arkadaş geldi, dünya kapanıyor…); `type` alanı şart.
#[tauri::command]
pub fn companion_event(app: AppHandle, event: Value) -> AppResult<()> {
    if !event.get("type").is_some_and(Value::is_string) {
        return Err(AppError::msg("companion: olayın türü yok"));
    }
    app.state::<Companion>().push_event(event);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_asks_for_join_for_a_while() {
        let b = session_body(4000, "t", "s", "localhost:25565", "Modlu dünya", 1_000);
        assert_eq!(b["joinUntil"], 1_000 + JOIN_WINDOW_SECS);
        assert_eq!(b["address"], "localhost:25565");
        assert_eq!(b["session"], "s");
    }

    #[test]
    fn pack_icon_becomes_a_small_png() {
        let mut src = std::io::Cursor::new(Vec::new());
        image::RgbaImage::from_pixel(96, 96, image::Rgba([10, 200, 30, 255]))
            .write_to(&mut src, image::ImageFormat::Png)
            .unwrap();
        let png = icon_png(src.get_ref()).unwrap();
        assert!(png.starts_with(b"\x89PNG"));
        let back = image::load_from_memory(&png).unwrap();
        assert_eq!((back.width(), back.height()), (32, 32));
        assert!(icon_png(b"not an image").is_none());
    }

    #[test]
    fn skins_only_from_known_places() {
        assert!(
            skin_url("/avatar/abc/3")
                .unwrap()
                .ends_with("/avatar/abc/3")
        );
        assert!(
            skin_url("http://textures.minecraft.net/texture/ab12")
                .unwrap()
                .starts_with("https://textures.minecraft.net/")
        );
        assert_eq!(skin_url("//evil.example/x"), None);
        assert_eq!(skin_url("https://evil.example/x.png"), None);
        assert_eq!(skin_url("/../secret"), None);
    }

    #[test]
    fn addresses() {
        assert!(same_address("localhost:25565", "127.0.0.1:25565"));
        assert!(same_address("LOCALHOST", "127.0.0.1:25565"));
        assert!(same_address("127.0.0.1:25601", "localhost:25601"));
        assert!(!same_address("127.0.0.1:25601", "127.0.0.1:25602"));
        assert!(!same_address("play.example.com:25565", "localhost:25565"));
        assert!(!same_address("localhost:abc", "localhost:abc"));
        // Tek oyunculu dünya: klasör adı tutmalı, sunucu adresiyle karışmaz.
        assert!(same_address("solo:cubby-abc", "solo:CUBBY-abc"));
        assert!(!same_address("solo:cubby-abc", "solo:cubby-xyz"));
        assert!(!same_address("solo:cubby-abc", "localhost:25565"));
    }

    #[test]
    fn asset_keys_and_players() {
        assert!(valid_asset_key("trophy.miner-2"));
        assert!(!valid_asset_key("../x"));
        assert!(!valid_asset_key("A"));
        assert!(!valid_asset_key(""));
        assert!(valid_player("Selin_42"));
        assert!(!valid_player("a b"));
        assert!(!valid_player(&"x".repeat(17)));
    }

    #[test]
    fn tokens_compare() {
        assert!(token_eq("abc", "abc"));
        assert!(!token_eq("abc", "abd"));
        assert!(!token_eq("abc", "abcd"));
        assert_eq!(new_token().len(), 64);
    }

    fn with_session(c: &Companion, id: &str, address: &str) {
        lock(&c.inner).sessions.insert(
            id.into(),
            Session {
                world: WorldRef {
                    kind: "own".into(),
                    id: "w1".into(),
                    name: "Ada".into(),
                },
                address: address.into(),
                game_dir: PathBuf::from("x"),
                player: None,
                active: false,
                last_seen: Instant::now(),
            },
        );
    }

    #[test]
    fn hello_needs_the_right_server() {
        let c = Companion::new();
        with_session(&c, "s", "localhost:25565");
        assert!(c.hello("nope", "localhost:25565", None).is_none());
        assert!(
            c.hello("s", "play.example.com", Some("Selin".into()))
                .is_none()
        );
        assert!(!c.state().active);
        let w = c
            .hello("s", "127.0.0.1:25565", Some("Selin".into()))
            .unwrap();
        assert_eq!(w.name, "Ada");
        let st = c.state();
        assert!(st.active);
        assert_eq!(st.player.as_deref(), Some("Selin"));
        c.bye("s");
        assert!(!c.state().active);
    }

    #[test]
    fn events_are_numbered_and_capped() {
        let c = Companion::new();
        for i in 0..(MAX_EVENTS + 5) {
            c.push_event(json!({ "type": "t", "i": i }));
        }
        let (seq, all) = c.events_since(0);
        assert_eq!(seq, (MAX_EVENTS + 5) as u64);
        assert_eq!(all.len(), MAX_EVENTS);
        let (_, last) = c.events_since(seq - 1);
        assert_eq!(last.len(), 1);
        assert_eq!(last[0]["seq"], json!(seq));
        // Cubby yeniden açıldı: mod daha büyük bir numara biliyor, baştan alır.
        let (_, again) = c.events_since(seq + 50);
        assert_eq!(again.len(), MAX_EVENTS);
    }
}
