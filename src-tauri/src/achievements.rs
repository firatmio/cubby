//! Kupalar: dünyayı açan Cubby oyuncuların istatistiklerini okur ve hesaba raporlar
//! (`emblems.report`, sunucu tarafı `web/lib/emblems-api.ts`). Her değer onu kazanan oyuncunun
//! hesabına yazılır: sahibin kendisi `self`, davetle gelen arkadaş cihaz anahtarıyla.
//!
//! - Oyun kupaları oyuncunun istatistik dosyasından: elmas cevheri, yol (km), yaratık, ejderha.
//!   Minecraft 26.x dosyayı `<dünya>/players/stats/<uuid>.json`'a yazar, öncekiler
//!   `<dünya>/stats/<uuid>.json`'a; ikisine de bakılır.
//! - Nether: dünya açıkken 15 sn'de bir oyuncuların boyutu sessizce sorulur
//!   (`data get entity <ad> Dimension`); Nether'e her geçiş +1. Sayaç dünyanın `.mcsm/` klasöründe.
//! - Cubby kupaları sahibe: aynı anda en çok oyuncu, 03:00–03:59 arası en az iki kişi (gecede bir),
//!   davetle gelen cihazlar.
//! - Rapor oyuncu çıkınca, dünya kapanınca, açıkken istatistik dosyaları yazılınca (Minecraft
//!   otomatik kayıtta, ~5 dk) ve 10 dk'da bir gider; değişmediyse gitmez.
//! - Hesabın durumu değişince (rapor yanıtı ya da `friends.list`'teki `emblemsAt`) arayüze
//!   `emblems://changed {before, state}` gider; arayüz derecesi artan kupayı duyurur. Son bilinen
//!   durum `app_data/emblems_seen.json`'da: açılışta eski kupalar yeniden duyurulmaz.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Listener, Manager};

use crate::commands::AppState;
use crate::error::{AppError, AppResult};
use crate::identity::AccountCache;
use crate::p2p::P2p;
use crate::server::log::{EntityReply, entity_reply, is_player_name};

pub const EVENT_CHANGED: &str = "emblems://changed";

/// Boyut yoklaması aralığı; bundan kısa Nether ziyaretleri kaçabilir.
const POLL: Duration = Duration::from_secs(15);
/// Açık dünyada rapor aralığı (yoklama adımı cinsinden: 40 × 15 sn = 10 dk).
const REPORT_EVERY: u32 = 40;
/// Yanıtların beklendiği süre.
const REPLY_WAIT: Duration = Duration::from_secs(3);
const META_FILE: &str = "achievements.json";
const SEEN_FILE: &str = "emblems_seen.json";
const NETHER: &str = "minecraft:the_nether";
const MAX_GUESTS: usize = 64;
/// Bakış yönü bu kadar yoklamada bir sorulur (15 sn × 4 = dakikada bir).
const LOOK_EVERY: u32 = 4;
/// Bakış bu kadar (derecenin onda biri) değişmediyse o dakika etkin sayılmaz (AFK).
const LOOK_MOVE: i32 = 5;

// ---- Saf hesaplar ----

/// Bir oyuncunun istatistik dosyasından oyun kupaları.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize)]
pub struct GameStats {
    pub miner: u64,
    /// km (aşağı yuvarlanır).
    pub explorer: u64,
    pub warrior: u64,
    pub dragon: u64,
}

pub fn game_stats(json: &str) -> Option<GameStats> {
    let v: Value = serde_json::from_str(json).ok()?;
    let s = v.get("stats")?;
    let get = |cat: &str, key: &str| {
        s.get(cat)
            .and_then(|c| c.get(key))
            .and_then(Value::as_u64)
            .unwrap_or(0)
    };
    let cm: u64 = s
        .get("minecraft:custom")
        .and_then(Value::as_object)
        .map(|o| {
            o.iter()
                .filter(|(k, _)| k.ends_with("_one_cm"))
                .filter_map(|(_, n)| n.as_u64())
                .sum()
        })
        .unwrap_or(0);
    Some(GameStats {
        miner: get("minecraft:mined", "minecraft:diamond_ore")
            + get("minecraft:mined", "minecraft:deepslate_diamond_ore"),
        explorer: cm / 100_000,
        warrior: get("minecraft:custom", "minecraft:mob_kills"),
        dragon: get("minecraft:killed", "minecraft:ender_dragon"),
    })
}

/// `usercache.json`: UUID (küçük harf) → ad.
/// İstatistik klasörleri, yeniden eskiye: 26.x `players/stats`, öncesi `stats`.
pub fn stats_dirs(level: &Path) -> [PathBuf; 2] {
    [level.join("players").join("stats"), level.join("stats")]
}

/// Oyuncunun istatistik dosyası (ilk bulunan klasörden); hiçbirinde yoksa `None`.
fn read_stats(level: &Path, uuid: &str) -> Option<String> {
    stats_dirs(level)
        .iter()
        .find_map(|d| std::fs::read_to_string(d.join(format!("{uuid}.json"))).ok())
}

/// İstatistik klasörlerindeki en yeni yazım zamanı (dosyalar değişti mi diye).
fn stats_stamp(level: &Path) -> Option<std::time::SystemTime> {
    stats_dirs(level)
        .iter()
        .filter_map(|d| std::fs::read_dir(d).ok())
        .flatten()
        .filter_map(|e| e.ok()?.metadata().ok()?.modified().ok())
        .max()
}

pub fn usercache(json: &str) -> HashMap<String, String> {
    #[derive(Deserialize)]
    struct Entry {
        name: String,
        uuid: String,
    }
    serde_json::from_str::<Vec<Entry>>(json)
        .unwrap_or_default()
        .into_iter()
        .map(|e| (e.uuid.to_ascii_lowercase(), e.name))
        .collect()
}

/// Bir oyuncu kime yazılır.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Owner {
    /// Bu bilgisayarın oyuncusu (dünyanın sahibi).
    Me,
    Device(String),
}

/// Ad → hesap sahibi: sahibin adı `Me`, davetle girmiş cihazın son kullandığı ad o cihaz.
pub fn owner_of(
    name: &str,
    me: Option<&str>,
    seen: &BTreeMap<String, crate::players_guard::Seen>,
) -> Option<Owner> {
    if me.is_some_and(|m| m.eq_ignore_ascii_case(name)) {
        return Some(Owner::Me);
    }
    seen.iter()
        .filter(|(_, s)| s.name.eq_ignore_ascii_case(name))
        .max_by_key(|(_, s)| s.last)
        .map(|(d, _)| Owner::Device(d.to_ascii_lowercase()))
}

/// Dünyanın kupa sayaçları (`.mcsm/achievements.json`).
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorldMeta {
    /// Küçük harfli ad → Nether'e giriş sayısı.
    #[serde(default)]
    pub nether: BTreeMap<String, u64>,
    /// Aynı anda en çok oyuncu.
    #[serde(default)]
    pub crowd: u64,
    /// Gece kuşu sayacı ve en son sayıldığı gece (yerel tarih).
    #[serde(default)]
    pub night: u64,
    #[serde(default)]
    pub night_last: Option<String>,
}

impl WorldMeta {
    /// Oyuncu sayısı değişti: en kalabalık ve gece kuşu. Değiştiyse `true`.
    pub fn on_players(&mut self, count: usize, date: &str, hour: u32) -> bool {
        let mut changed = false;
        if count as u64 > self.crowd {
            self.crowd = count as u64;
            changed = true;
        }
        if hour == 3 && count >= 2 && self.night_last.as_deref() != Some(date) {
            self.night += 1;
            self.night_last = Some(date.to_string());
            changed = true;
        }
        changed
    }

    /// Yoklanan boyut: önceki biliniyor ve Nether değilse, Nether'e geçiş sayılır.
    pub fn on_dimension(
        &mut self,
        last: &mut HashMap<String, String>,
        name: &str,
        dim: &str,
    ) -> bool {
        let key = name.to_ascii_lowercase();
        let entered = last.get(&key).is_some_and(|prev| prev != NETHER) && dim == NETHER;
        last.insert(key.clone(), dim.to_string());
        if entered {
            *self.nether.entry(key).or_default() += 1;
        }
        entered
    }
}

/// Sunucunun kabul ettiği dünya kimliği (`[A-Za-z0-9_-]{1,64}`): klasör adı özetlenir.
fn world_key(id: &str) -> String {
    hex::encode(&Sha256::digest(id.as_bytes())[..16])
}

// ---- Durum ----

#[derive(Default)]
struct Run {
    /// Son bilinen boyutlar (küçük harfli ad).
    dims: HashMap<String, String>,
    players: usize,
    polling: bool,
    /// En son gönderilen rapor (aynısı tekrar gitmez).
    sent: Option<Value>,
    /// İstatistik dosyalarının son görülen yazım zamanı.
    stats_at: Option<std::time::SystemTime>,
    /// Son bakış yönü (küçük harfli ad).
    look: HashMap<String, (i32, i32)>,
    /// Son rapordan beri etkin dakika (küçük harfli ad): bakış yönü değişen dakikalar.
    active: HashMap<String, u32>,
}

/// Dakikalık bakış ölçümü: önceki ölçümden belirgin değiştiyse o dakika etkin. AFK havuzları ve
/// otomatik düzenekler oyuncuyu taşır ama kafasını çevirmez.
pub fn on_look(
    look: &mut HashMap<String, (i32, i32)>,
    active: &mut HashMap<String, u32>,
    name: &str,
    yaw: i32,
    pitch: i32,
) {
    let key = name.to_ascii_lowercase();
    if let Some((y, p)) = look.insert(key.clone(), (yaw, pitch)) {
        // Yaw 360°'de döner: en kısa fark.
        let dy = ((yaw - y).rem_euclid(3600)).min((y - yaw).rem_euclid(3600));
        if dy + (pitch - p).abs() >= LOOK_MOVE {
            *active.entry(key).or_default() += 1;
        }
    }
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
struct Seen {
    at: u64,
    progress: BTreeMap<String, u64>,
}

pub struct Achievements {
    runs: Mutex<HashMap<String, Run>>,
    seen_file: PathBuf,
    /// Durum yenileme ve raporlar sırayla.
    busy: tokio::sync::Mutex<()>,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn meta_path(app: &AppHandle, id: &str) -> AppResult<PathBuf> {
    Ok(crate::paths::instance_dir(app, id)?
        .join(crate::sessions::META_DIR)
        .join(META_FILE))
}

fn load_meta(path: &Path) -> WorldMeta {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn save_meta(path: &Path, meta: &WorldMeta) {
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(t) = serde_json::to_string_pretty(meta) {
        let _ = std::fs::write(path, t);
    }
}

fn update_meta(app: &AppHandle, id: &str, f: impl FnOnce(&mut WorldMeta) -> bool) {
    let Ok(path) = meta_path(app, id) else {
        return;
    };
    let mut meta = load_meta(&path);
    if f(&mut meta) {
        save_meta(&path, &meta);
    }
}

fn has_account(app: &AppHandle) -> bool {
    app.state::<AccountCache>().get().account.is_some()
}

async fn call(app: &AppHandle, action: &str, fields: Value) -> AppResult<Value> {
    let http = app.state::<AppState>().http.clone();
    let p2p = app.state::<Arc<P2p>>().inner().clone();
    crate::identity::call(&http, &p2p, action, fields, None).await
}

// ---- Rapor ----

/// Dünyanın raporu: istatistik dosyası olan ve kimliği bilinen her oyuncu, sahibin Cubby kupaları,
/// son rapordan beri etkin dakikalar (`play`) ve dünyanın davet kodu. İkincisi: rapora giren dakikalar.
fn build_report(app: &AppHandle, id: &str) -> AppResult<(Value, HashMap<String, u32>)> {
    let server = crate::paths::server_dir(app, id)?;
    let meta_dir = crate::paths::instance_dir(app, id)?.join(crate::sessions::META_DIR);
    let names = std::fs::read_to_string(server.join("usercache.json"))
        .map(|t| usercache(&t))
        .unwrap_or_default();
    let me = crate::invite_live::player_name(app);
    let ids = crate::players_guard::load(&meta_dir);
    let meta = load_meta(&meta_dir.join(META_FILE));

    // Oyuncular usercache'ten gelir: Minecraft istatistik dosyasını ancak otomatik kayıtta (~5 dk)
    // ya da çıkışta yazar; dosyası henüz olmayan oyuncunun Nether girişi de beklemeden gider.
    // Sunucu her değerin en büyüğünü tuttuğu için eksik istatistiğin sıfırı bir şeyi düşürmez.
    let level = crate::content::level_dir(&server);
    let active = lock(&app.state::<Achievements>().runs)
        .get(id)
        .map(|r| r.active.clone())
        .unwrap_or_default();
    let mut played = HashMap::new();
    let mut players = Vec::new();
    for (uuid, name) in &names {
        let Some(owner) = owner_of(name, me.as_deref(), &ids.seen) else {
            continue;
        };
        let key = name.to_ascii_lowercase();
        let play = active.get(&key).copied().unwrap_or(0);
        let file = read_stats(&level, uuid);
        let nether = meta.nether.get(&key).copied().unwrap_or(0);
        let stats = match file.as_deref().map(game_stats) {
            Some(Some(s)) => Some(s),
            // Bozuk dosya: istatistik bu sefer atlanır.
            Some(None) => None,
            // Dosya yok: yalnız Nether sayısı varsa gönder.
            None if nether > 0 => Some(GameStats::default()),
            None => None,
        };
        if stats.is_none() && play == 0 {
            continue;
        }
        let mut p = match owner {
            Owner::Me => json!({ "self": true }),
            Owner::Device(d) => json!({ "device": d }),
        };
        if let Some(stats) = stats {
            let mut s = serde_json::to_value(&stats)?;
            s["nether"] = json!(nether);
            p["stats"] = s;
        }
        if play > 0 {
            p["play"] = json!(play);
            played.insert(key, play);
        }
        players.push(p);
    }
    let code = crate::instance::get(app, id)
        .ok()
        .and_then(|inst| crate::invite_live::current_short(&inst))
        .map(|s| s.code);
    let mut guests: Vec<(&String, u64)> = ids.seen.iter().map(|(d, s)| (d, s.last)).collect();
    guests.sort_by_key(|g| std::cmp::Reverse(g.1));
    let guests: Vec<String> = guests
        .into_iter()
        .take(MAX_GUESTS)
        .map(|(d, _)| d.to_ascii_lowercase())
        .collect();
    players.truncate(64);
    let mut body = json!({
        "world": world_key(id),
        "players": players,
        "host": { "crowd": meta.crowd, "night": meta.night, "guests": guests },
    });
    if let Some(code) = code {
        body["code"] = json!(code);
    }
    Ok((body, played))
}

/// Raporu gönderir (hesap yoksa ya da değişmediyse gitmez).
pub async fn report(app: &AppHandle, id: &str) {
    if !has_account(app) {
        return;
    }
    let a = app.state::<Achievements>();
    let _busy = a.busy.lock().await;
    let (body, played) = match build_report(app, id) {
        Ok(b) => b,
        Err(e) => {
            background!("Kupa raporu hazırlanamadı: {e}");
            return;
        }
    };
    if lock(&a.runs).get(id).and_then(|r| r.sent.as_ref()) == Some(&body) {
        return;
    }
    match call(app, "emblems.report", body.clone()).await {
        Ok(state) => {
            {
                let mut runs = lock(&a.runs);
                let run = runs.entry(id.to_string()).or_default();
                run.sent = Some(body);
                // Gönderilen dakikalar düşülür (rapor hazırlanırken gelenler kalır).
                for (name, n) in played {
                    if let Some(v) = run.active.get_mut(&name) {
                        *v = v.saturating_sub(n);
                    }
                }
                run.active.retain(|_, v| *v > 0);
            }
            on_state(app, &state);
            crate::credits::on_report(app);
        }
        Err(e) => background!("Kupa raporu gönderilemedi: {e}"),
    }
}

// ---- Durum değişimi ----

fn load_seen(path: &Path) -> Option<Seen> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
}

fn progress_of(state: &Value) -> BTreeMap<String, u64> {
    state
        .get("progress")
        .and_then(Value::as_object)
        .map(|o| {
            o.iter()
                .filter_map(|(k, v)| v.as_u64().map(|n| (k.clone(), n)))
                .collect()
        })
        .unwrap_or_default()
}

/// Hesabın yeni durumu: önceki bilinen durumla birlikte arayüze gider (ilk kez görülüyorsa
/// `before` boş; arayüz o zaman duyurmaz).
fn on_state(app: &AppHandle, state: &Value) {
    let a = app.state::<Achievements>();
    let before = load_seen(&a.seen_file);
    let now = Seen {
        at: state.get("at").and_then(Value::as_u64).unwrap_or(0),
        progress: progress_of(state),
    };
    if before
        .as_ref()
        .is_some_and(|b| b.at == now.at && b.progress == now.progress)
    {
        return;
    }
    if let Ok(t) = serde_json::to_string(&now) {
        let _ = std::fs::write(&a.seen_file, t);
    }
    let _ = app.emit(
        EVENT_CHANGED,
        json!({ "before": before.map(|b| b.progress), "state": state }),
    );
}

async fn refresh(app: &AppHandle) -> AppResult<Value> {
    let state = call(app, "emblems.me", json!({})).await?;
    on_state(app, &state);
    Ok(state)
}

/// Arkadaş listesindeki `emblemsAt`: bilinenden farklıysa durum çekilir (arkadaşın dünyasında
/// kazanılan kupa böylece fark edilir).
pub fn on_friends_at(app: &AppHandle, at: u64) {
    let a = app.state::<Achievements>();
    if load_seen(&a.seen_file).is_some_and(|s| s.at == at) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let a = app.state::<Achievements>();
        let _busy = a.busy.lock().await;
        if let Err(e) = refresh(&app).await {
            background!("Kupalar alınamadı: {e}");
        }
    });
}

// ---- Nether yoklaması ----

async fn poll_dimensions(app: &AppHandle, id: &str, look: bool) {
    let servers = app.state::<AppState>().servers.clone();
    let players: Vec<String> = servers
        .players(id)
        .into_iter()
        .filter(|n| is_player_name(n))
        .collect();
    if players.is_empty() {
        return;
    }
    let Some(mut rx) = servers.subscribe(id) else {
        return;
    };
    let fields: &[&str] = if look {
        &["Dimension", "Rotation"]
    } else {
        &["Dimension"]
    };
    for name in &players {
        for field in fields {
            if servers
                .send_quiet(id, &format!("data get entity {name} {field}"))
                .await
                .is_err()
            {
                return;
            }
        }
    }
    let mut replies = Vec::new();
    let mut looks = Vec::new();
    let deadline = tokio::time::Instant::now() + REPLY_WAIT;
    let mut left = players.len() * fields.len();
    while left > 0 {
        match tokio::time::timeout_at(deadline, rx.recv()).await {
            Ok(Ok(line)) => match entity_reply(&line) {
                Some(EntityReply::Dimension { name, dim }) => {
                    replies.push((name, dim));
                    left -= 1;
                }
                Some(EntityReply::Rotation { name, yaw, pitch }) => {
                    looks.push((name, yaw, pitch));
                    left -= 1;
                }
                Some(EntityReply::NotFound) => left -= 1,
                None => {}
            },
            Ok(Err(tokio::sync::broadcast::error::RecvError::Lagged(_))) => {}
            _ => break,
        }
    }
    let a = app.state::<Achievements>();
    if !looks.is_empty() {
        let mut runs = lock(&a.runs);
        let run = runs.entry(id.to_string()).or_default();
        let (look, active) = (&mut run.look, &mut run.active);
        for (name, yaw, pitch) in &looks {
            on_look(look, active, name, *yaw, *pitch);
        }
    }
    if replies.is_empty() {
        return;
    }
    let mut dims = std::mem::take(&mut lock(&a.runs).entry(id.to_string()).or_default().dims);
    let mut entered = false;
    update_meta(app, id, |meta| {
        for (name, dim) in &replies {
            entered |= meta.on_dimension(&mut dims, name, dim);
        }
        entered
    });
    lock(&a.runs).entry(id.to_string()).or_default().dims = dims;
    // Nether'e giriş seyrek: beklemeden raporlanır.
    if entered {
        report(app, id).await;
    }
}

/// Minecraft istatistik dosyalarını yeniden yazdı mı (otomatik kayıt)? İlk bakışta yalnız not alınır.
fn stats_written(app: &AppHandle, id: &str) -> bool {
    let Ok(server) = crate::paths::server_dir(app, id) else {
        return false;
    };
    let now = stats_stamp(&crate::content::level_dir(&server));
    let a = app.state::<Achievements>();
    let mut runs = lock(&a.runs);
    let run = runs.entry(id.to_string()).or_default();
    let before = std::mem::replace(&mut run.stats_at, now);
    before.is_some() && now > before
}

fn start_polling(app: &AppHandle, id: &str) {
    {
        let a = app.state::<Achievements>();
        let mut runs = lock(&a.runs);
        let run = runs.entry(id.to_string()).or_default();
        if run.polling {
            return;
        }
        run.polling = true;
        run.dims.clear();
        run.look.clear();
    }
    let app = app.clone();
    let id = id.to_string();
    tauri::async_runtime::spawn(async move {
        let servers = app.state::<AppState>().servers.clone();
        let mut tick = 0u32;
        loop {
            tokio::time::sleep(POLL).await;
            if !servers.is_running(&id) {
                break;
            }
            tick += 1;
            poll_dimensions(&app, &id, tick.is_multiple_of(LOOK_EVERY)).await;
            if stats_written(&app, &id) || tick.is_multiple_of(REPORT_EVERY) {
                report(&app, &id).await;
            }
        }
        lock(&app.state::<Achievements>().runs)
            .entry(id)
            .or_default()
            .polling = false;
    });
}

// ---- Kurulum ----

#[derive(Deserialize)]
struct StatusPayload {
    id: String,
    status: String,
}

#[derive(Deserialize)]
struct PlayersPayload {
    id: String,
    players: Vec<String>,
}

pub fn install(app: &AppHandle, app_data: &Path) {
    app.manage(Achievements {
        runs: Mutex::new(HashMap::new()),
        seen_file: app_data.join(SEEN_FILE),
        busy: tokio::sync::Mutex::new(()),
    });

    let handle = app.clone();
    app.listen_any(crate::server::EVENT_STATUS, move |event| {
        let Ok(p) = serde_json::from_str::<StatusPayload>(event.payload()) else {
            return;
        };
        match p.status.as_str() {
            "running" => start_polling(&handle, &p.id),
            "stopped" | "crashed" => {
                let app = handle.clone();
                tauri::async_runtime::spawn(async move { report(&app, &p.id).await });
            }
            _ => {}
        }
    });

    let handle = app.clone();
    app.listen_any(crate::server::EVENT_PLAYERS, move |event| {
        let Ok(p) = serde_json::from_str::<PlayersPayload>(event.payload()) else {
            return;
        };
        let count = p.players.len();
        let now = chrono::Local::now();
        let date = now.format("%Y-%m-%d").to_string();
        let hour = chrono::Timelike::hour(&now);
        update_meta(&handle, &p.id, |meta| meta.on_players(count, &date, hour));
        let left = {
            let a = handle.state::<Achievements>();
            let mut runs = lock(&a.runs);
            let run = runs.entry(p.id.clone()).or_default();
            let left = count < run.players;
            run.players = count;
            left
        };
        if left {
            // Oyuncu çıkınca sunucu istatistiğini kaydeder; biraz bekleyip raporlanır.
            let app = handle.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_secs(3)).await;
                report(&app, &p.id).await;
            });
        }
    });
}

// ---- Komutlar ----

/// Hesabın kupaları (hesap yoksa null).
#[tauri::command]
pub async fn emblems_get(app: AppHandle) -> AppResult<Value> {
    if !has_account(&app) {
        return Ok(Value::Null);
    }
    let a = app.state::<Achievements>();
    let _busy = a.busy.lock().await;
    refresh(&app).await
}

/// Videolardaki kodun (`K7M-2QX`) rozeti; hesapta zaten varsa bir şey değişmez.
#[tauri::command]
pub async fn emblems_bird(app: AppHandle) -> AppResult<Value> {
    let a = app.state::<Achievements>();
    let _busy = a.busy.lock().await;
    let state = call(&app, "emblems.bird", json!({ "code": "K7M2QX" })).await?;
    on_state(&app, &state);
    Ok(state)
}

/// Vitrini yazar; yalnız sahip olunan amblemler.
#[tauri::command]
pub async fn emblems_set_shelf(app: AppHandle, keys: Vec<String>) -> AppResult<Vec<String>> {
    let v = call(&app, "emblems.shelf", json!({ "keys": keys })).await?;
    serde_json::from_value(v.get("shelf").cloned().unwrap_or(Value::Null))
        .map_err(|_| AppError::msg(tx!("Vitrin kaydedilemedi", "Couldn't save the showcase")))
}

#[cfg(test)]
mod tests {
    #[test]
    fn stats_from_new_and_old_layout() {
        let level = std::env::temp_dir().join(format!("cubby-stats-{}", uuid::Uuid::new_v4()));
        let [new, old] = stats_dirs(&level);
        std::fs::create_dir_all(&new).unwrap();
        std::fs::create_dir_all(&old).unwrap();
        assert_eq!(stats_stamp(&level), None);
        // 26.x: players/stats; eski dünya: stats. Yenisi önce.
        std::fs::write(new.join("a.json"), "yeni").unwrap();
        std::fs::write(old.join("a.json"), "eski").unwrap();
        std::fs::write(old.join("b.json"), "eski b").unwrap();
        assert_eq!(read_stats(&level, "a").as_deref(), Some("yeni"));
        assert_eq!(read_stats(&level, "b").as_deref(), Some("eski b"));
        assert_eq!(read_stats(&level, "c"), None);
        assert!(stats_stamp(&level).is_some());
        std::fs::remove_dir_all(&level).ok();
    }

    use super::*;
    use crate::players_guard::Seen as Visit;

    #[test]
    fn reads_game_stats() {
        let json = r#"{"stats":{
            "minecraft:mined":{"minecraft:diamond_ore":3,"minecraft:deepslate_diamond_ore":9,"minecraft:stone":500},
            "minecraft:custom":{"minecraft:walk_one_cm":150000,"minecraft:sprint_one_cm":60000,"minecraft:fly_one_cm":10000,"minecraft:mob_kills":42,"minecraft:jump":7},
            "minecraft:killed":{"minecraft:ender_dragon":1,"minecraft:zombie":30}
        },"DataVersion":3953}"#;
        assert_eq!(
            game_stats(json),
            Some(GameStats {
                miner: 12,
                explorer: 2,
                warrior: 42,
                dragon: 1
            })
        );
        assert_eq!(game_stats(r#"{"stats":{}}"#), Some(GameStats::default()));
        assert_eq!(game_stats("bozuk"), None);
    }

    #[test]
    fn maps_uuid_to_name_to_device() {
        let cache = usercache(
            r#"[{"name":"Steve","uuid":"AB-12","expiresOn":"x"},{"name":"Alex","uuid":"cd-34"}]"#,
        );
        assert_eq!(cache.get("ab-12").map(String::as_str), Some("Steve"));
        let mut seen = BTreeMap::new();
        seen.insert(
            "AA".repeat(32),
            Visit {
                name: "alex".into(),
                last: 5,
            },
        );
        seen.insert(
            "bb".repeat(32),
            Visit {
                name: "Alex".into(),
                last: 9,
            },
        );
        assert_eq!(owner_of("steve", Some("Steve"), &seen), Some(Owner::Me));
        assert_eq!(
            owner_of("Alex", Some("Steve"), &seen),
            Some(Owner::Device("bb".repeat(32)))
        );
        assert_eq!(owner_of("Herobrine", Some("Steve"), &seen), None);
        assert_eq!(owner_of("Steve", None, &seen), None);
    }

    #[test]
    fn parses_dimension_replies() {
        let l = "[12:00:01] [Server thread/INFO]: Steve has the following entity data: \"minecraft:the_nether\"";
        assert_eq!(
            entity_reply(l),
            Some(EntityReply::Dimension {
                name: "Steve".into(),
                dim: NETHER.into()
            })
        );
        let old = "[12:00:01 INFO]: Alex has the following entity data: -1";
        assert_eq!(
            entity_reply(old),
            Some(EntityReply::Dimension {
                name: "Alex".into(),
                dim: NETHER.into()
            })
        );
        assert_eq!(
            entity_reply("[12:00:01] [Server thread/INFO]: No entity was found"),
            Some(EntityReply::NotFound)
        );
        // 26.x: konsol yanıtı sistem sohbeti olarak yazılır.
        let new = "[17:51:44] [Server thread/INFO]: System chat: firatmio has the following entity data: \"minecraft:the_nether\"";
        assert_eq!(
            entity_reply(new),
            Some(EntityReply::Dimension {
                name: "firatmio".into(),
                dim: NETHER.into()
            })
        );
        assert_eq!(
            entity_reply("[17:51:44] [Server thread/INFO]: System chat: No entity was found"),
            Some(EntityReply::NotFound)
        );
        assert_eq!(
            entity_reply(
                "[12:00:01] [Server thread/INFO]: <Steve> Steve has the following entity data: x"
            ),
            None
        );
    }

    #[test]
    fn parses_rotation_replies() {
        let l = "[17:51:44] [Server thread/INFO]: System chat: Steve has the following entity data: [12.5f, -3.0f]";
        assert_eq!(
            entity_reply(l),
            Some(EntityReply::Rotation {
                name: "Steve".into(),
                yaw: 125,
                pitch: -30
            })
        );
        let bad = "[17:51:44] [Server thread/INFO]: Steve has the following entity data: [1.0f, 2.0f, 3.0f]";
        assert_eq!(entity_reply(bad), None);
    }

    #[test]
    fn idle_look_is_not_active() {
        let (mut look, mut active) = (HashMap::new(), HashMap::new());
        on_look(&mut look, &mut active, "Steve", 100, 0);
        assert!(active.is_empty(), "ilk ölçüm sayılmaz");
        on_look(&mut look, &mut active, "steve", 101, 1);
        assert!(active.is_empty(), "titreme sayılmaz");
        on_look(&mut look, &mut active, "Steve", 400, 0);
        assert_eq!(active.get("steve"), Some(&1));
        // 359.9° → 0.1°: kısa fark 0.2°, sayılmaz.
        on_look(&mut look, &mut active, "Alex", 3599, 0);
        on_look(&mut look, &mut active, "Alex", 1, 0);
        assert_eq!(active.get("alex"), None);
    }

    #[test]
    fn counts_nether_entries() {
        let mut meta = WorldMeta::default();
        let mut last = HashMap::new();
        // İlk görülüşte zaten Nether'de: sayılmaz (girişi görülmedi).
        assert!(!meta.on_dimension(&mut last, "Steve", NETHER));
        assert!(!meta.on_dimension(&mut last, "Steve", "minecraft:overworld"));
        assert!(meta.on_dimension(&mut last, "STEVE", NETHER));
        assert!(!meta.on_dimension(&mut last, "Steve", NETHER));
        assert!(!meta.on_dimension(&mut last, "Steve", "minecraft:the_end"));
        assert!(meta.on_dimension(&mut last, "Steve", NETHER));
        assert_eq!(meta.nether.get("steve"), Some(&2));
    }

    #[test]
    fn night_owl_once_per_night_and_crowd() {
        let mut m = WorldMeta::default();
        assert!(!m.on_players(0, "2026-12-09", 3));
        assert!(m.on_players(1, "2026-12-09", 2));
        assert_eq!(m.night, 0);
        assert!(m.on_players(2, "2026-12-09", 3));
        assert_eq!((m.night, m.crowd), (1, 2));
        assert!(!m.on_players(2, "2026-12-09", 3));
        assert!(m.on_players(3, "2026-12-10", 3));
        assert_eq!((m.night, m.crowd), (2, 3));
        assert!(!m.on_players(2, "2026-12-10", 4));
    }

    #[test]
    fn world_key_is_accepted_by_server() {
        let k = world_key("Benim Dünyam");
        assert_eq!(k.len(), 32);
        assert!(k.chars().all(|c| c.is_ascii_hexdigit()));
    }
}
