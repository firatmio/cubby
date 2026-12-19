//! Oyuncunun kendi Minecraft'ı: mod altyapısının (Fabric, Quilt, NeoForge, Forge) istemci sürümü,
//! dünyaya özel Launcher profili ve modların eşitlenmesi.
//! Host (kendi dünyası) ve katılımcı (arkadaşının dünyası) aynı kodu kullanır.
//!
//! - Resmi Launcher: her dünya `launcher_profiles.json`'da kendi profili ve `.minecraft/mcsm/<ad>` oyun klasörüyle.
//! - Yalnız TLauncher: ortak `.minecraft/mods`; bizim koyduklarımız dünya değişince `mods/_disabled`'a alınır.
//! - Prism Launcher: her dünyanın kendi örneği; oyun Prism'in komutuyla doğrudan açılır (`prism`).
//! - TLauncher'ı Cubby açar, dünyanın sürümü seçili gelir (`tlauncher`).

pub mod bridge;
pub mod curseforge;
pub mod launch;
pub mod manifest;
pub mod modrinth_app;
pub mod prism;
pub mod tlauncher;

use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::doctor::files::Move;
use crate::error::{AppError, AppResult};
use crate::hash::{HashAlgo, hash_bytes};
use crate::loaders::{self, LoaderKind};

/// Dünya profillerinin oyun klasörlerinin kökü: `.minecraft/mcsm/<ad>`.
pub const PROFILES_DIR: &str = "mcsm";
const PROFILES_FILE: &str = "launcher_profiles.json";
const RECORD_FILE: &str = ".mcsm.json";
const DISABLED_DIR: &str = "_disabled";
const FABRIC_META: &str = "https://meta.fabricmc.net/v2/versions/loader";
const QUILT_META: &str = "https://meta.quiltmc.org/v3/versions/loader";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
// "TLauncher" ürünün adı; arayüz "tLauncher" olarak bekliyor.
#[allow(clippy::enum_variant_names)]
pub enum Launcher {
    Official,
    TLauncher,
    Prism,
    CurseForge,
    ModrinthApp,
}

impl Launcher {
    /// Her dünyaya kendi örneğini açan launcher mı (`bridge`)? Oyun klasörü `.minecraft` değil.
    pub fn instance_based(self) -> bool {
        matches!(
            self,
            Launcher::Prism | Launcher::CurseForge | Launcher::ModrinthApp
        )
    }
}

/// Resmi Launcher'ın kendine özgü dosyaları varsa resmi; yoksa TLauncher izleri varsa TLauncher.
pub fn detect_launcher(mc: &Path) -> Option<Launcher> {
    let has = |n: &str| mc.join(n).exists();
    let official_marker = has("launcher_settings.json")
        || std::fs::read_dir(mc).ok().is_some_and(|it| {
            it.flatten().any(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("launcher_accounts")
            })
        });
    if official_marker {
        return Some(Launcher::Official);
    }
    if has("TlauncherProfiles.json") || has(".tlauncher") || has("tlauncher_profiles.json") {
        return Some(Launcher::TLauncher);
    }
    has(PROFILES_FILE).then_some(Launcher::Official)
}

/// Klasör adı için güvenli kısa ad: "Kardeşlerle survival" → "kardeslerle-survival".
pub fn slug(name: &str) -> String {
    let s: String = name
        .to_lowercase()
        .chars()
        .map(|c| match c {
            'ç' => 'c',
            'ğ' => 'g',
            'ı' | 'i' => 'i',
            'ö' => 'o',
            'ş' => 's',
            'ü' => 'u',
            c if c.is_ascii_alphanumeric() => c,
            _ => '-',
        })
        .collect();
    let s = s
        .split('-')
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    let mut s: String = s.chars().take(32).collect();
    if s.is_empty() {
        s = "dunya".into();
    }
    s
}

/// Launcher'daki sürüm klasörünün adı (modsuz türlerde `None`).
pub fn version_id(kind: LoaderKind, mc: &str, loader: &str) -> Option<String> {
    Some(match kind {
        LoaderKind::Fabric => format!("fabric-loader-{loader}-{mc}"),
        LoaderKind::Quilt => format!("quilt-loader-{loader}-{mc}"),
        LoaderKind::NeoForge => format!("neoforge-{loader}"),
        LoaderKind::Forge => format!("{mc}-forge-{loader}"),
        LoaderKind::Vanilla | LoaderKind::Paper => return None,
    })
}

fn version_file(mc_dir: &Path, id: &str) -> PathBuf {
    mc_dir.join("versions").join(id).join(format!("{id}.json"))
}

pub fn version_exists(mc_dir: &Path, id: &str) -> bool {
    version_file(mc_dir, id).is_file()
}

/// Fabric/Quilt: Launcher'ın görmesi için `versions/<id>/<id>.json`. Kütüphaneleri ve vanilla'yı
/// Launcher kendisi indirir.
pub async fn ensure_meta_version(
    http: &reqwest::Client,
    mc_dir: &Path,
    kind: LoaderKind,
    mc: &str,
    loader: &str,
) -> AppResult<String> {
    let id = version_id(kind, mc, loader).ok_or_else(|| {
        AppError::msg(tx!(
            "Bu dünya türü için istemci sürümü yok.",
            "There's no client version for this kind of world."
        ))
    })?;
    let file = version_file(mc_dir, &id);
    if file.is_file() {
        return Ok(id);
    }
    let meta = match kind {
        LoaderKind::Quilt => QUILT_META,
        _ => FABRIC_META,
    };
    let name = kind.label();
    let url = format!("{meta}/{mc}/{loader}/profile/json");
    let profile: Value = http
        .get(&url)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| {
            AppError::msg(tx!(
                "{name} istemci profili alınamadı: {e}",
                "Couldn't fetch the {name} client profile: {e}"
            ))
        })?
        .json()
        .await
        .map_err(|e| {
            AppError::msg(tx!(
                "{name} istemci profili okunamadı: {e}",
                "Couldn't read the {name} client profile: {e}"
            ))
        })?;
    if profile.get("id").and_then(Value::as_str) != Some(id.as_str()) {
        return Err(AppError::msg(tx!(
            "{name} istemci profili beklenmedik bir sürüm döndürdü.",
            "The {name} client profile returned an unexpected version."
        )));
    }
    std::fs::create_dir_all(file.parent().unwrap_or(mc_dir))?;
    write_atomic(&file, &serde_json::to_vec_pretty(&profile)?)?;
    Ok(id)
}

// ---- Doğrudan dünyaya bağlanan sürüm (Quick Play) ----

/// Minecraft 1.20 (23w14a) ve sonrası `--quickPlayMultiplayer` ile doğrudan sunucuya bağlanır.
pub fn quickplay_supported(mc: &str) -> bool {
    let base = mc.split(['-', ' ']).next().unwrap_or("");
    let mut parts = base.split('.').map(|p| p.parse::<u32>().ok());
    match (parts.next().flatten(), parts.next().flatten()) {
        (Some(1), Some(minor)) => minor >= 20,
        (Some(major), _) if major >= 26 => true,
        _ => {
            // Eski haftalık snapshot'lar: "23w14a"
            let (year, week) = base.split_once('w').unwrap_or(("", ""));
            match (
                year.parse::<u32>(),
                week.get(..2).and_then(|w| w.parse::<u32>().ok()),
            ) {
                (Ok(y), Some(w)) => y * 100 + w >= 2314,
                _ => false,
            }
        }
    }
}

/// Tek başına oynama: "adres" yerine `solo:<kayıt klasörü>` taşınır; Quick Play sunucuya değil
/// `saves/<klasör>`'deki dünyaya girer, sunucu listesine bir şey yazılmaz.
const SOLO_PREFIX: &str = "solo:";

pub fn solo_addr(folder: &str) -> String {
    format!("{SOLO_PREFIX}{folder}")
}

/// `solo:<klasör>` ise klasör adı.
pub fn solo_world(addr: &str) -> Option<&str> {
    addr.strip_prefix(SOLO_PREFIX)
}

/// Quick Play argümanları: sunucuya ya da tek oyunculu dünyaya.
pub fn quickplay_args(addr: &str) -> [&str; 2] {
    match solo_world(addr) {
        Some(world) => ["--quickPlaySingleplayer", world],
        None => ["--quickPlayMultiplayer", addr],
    }
}

/// Dünyanın Launcher sürümünün adı: `mcsm-<klasör adı>`.
pub fn quickplay_id(dir: &str) -> String {
    format!("mcsm-{dir}")
}

/// Asıl sürümü (`base`) devralan ve oyunu `addr`'e doğrudan bağlayan küçük sürüm JSON'u.
/// Kütüphaneler ve oyun dosyası asıl sürümden gelir; içerik aynıysa dosyaya dokunulmaz.
pub fn ensure_quickplay_version(
    mc_dir: &Path,
    id: &str,
    base: &str,
    addr: &str,
) -> AppResult<String> {
    if !crate::util::is_safe_name(id) {
        return Err(AppError::msg(tx!(
            "Geçersiz sürüm adı.",
            "Invalid version name."
        )));
    }
    let file = version_file(mc_dir, id);
    let old: Option<Value> = std::fs::read(&file)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok());
    let args = quickplay_args(addr);
    let same = old.as_ref().is_some_and(|v| {
        v.get("inheritsFrom").and_then(Value::as_str) == Some(base)
            && v.pointer("/arguments/game/0").and_then(Value::as_str) == Some(args[0])
            && v.pointer("/arguments/game/1").and_then(Value::as_str) == Some(args[1])
    });
    if !same {
        let now = crate::util::iso_utc(crate::util::now_ms());
        let json = json!({
            "id": id,
            "inheritsFrom": base,
            "type": "release",
            "time": now,
            "releaseTime": now,
            "arguments": { "game": args, "jvm": [] },
            "libraries": [],
        });
        std::fs::create_dir_all(file.parent().unwrap_or(mc_dir))?;
        write_atomic(&file, &serde_json::to_vec_pretty(&json)?)?;
    }
    Ok(id.to_string())
}

/// Yalnız bizim yazdığımız (`mcsm-`) sürüm klasörünü kaldırır.
pub fn remove_version(mc_dir: &Path, id: &str) {
    if id.starts_with("mcsm-") && crate::util::is_safe_name(id) {
        let _ = std::fs::remove_dir_all(mc_dir.join("versions").join(id));
    }
}

fn profile_keys(mc_dir: &Path) -> HashSet<String> {
    std::fs::read(mc_dir.join(PROFILES_FILE))
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .and_then(|v| {
            v.get("profiles")
                .and_then(Value::as_object)
                .map(|m| m.keys().cloned().collect())
        })
        .unwrap_or_default()
}

/// NeoForge/Forge: resmi installer'ı istemci kipinde çalıştırır (kütüphaneler + `versions/<id>`).
/// Installer'ın kendi eklediği "forge"/"NeoForge" profili geri alınır; dünya profili ayrıca yazılır.
#[allow(clippy::too_many_arguments)]
pub async fn install_forge_client(
    http: &reqwest::Client,
    mc_dir: &Path,
    kind: LoaderKind,
    mc: &str,
    loader: &str,
    java: &Path,
    work: &Path,
    on_line: &mut (impl FnMut(String) + Send),
) -> AppResult<String> {
    let id = version_id(kind, mc, loader).ok_or_else(|| {
        AppError::msg(tx!(
            "Bu dünya türü için istemci sürümü yok.",
            "There's no client version for this kind of world."
        ))
    })?;
    if version_exists(mc_dir, &id) {
        return Ok(id);
    }
    let flag = match kind {
        LoaderKind::NeoForge => "--install-client",
        _ => "--installClient",
    };
    let url = loaders::installer_url(kind, mc, loader).ok_or_else(|| {
        AppError::msg(tx!(
            "Bu dünya türü installer kullanmıyor.",
            "This kind of world doesn't use an installer."
        ))
    })?;
    std::fs::create_dir_all(work)?;
    let jar = work.join("mcsm-installer.jar");
    loaders::download_maven(http, &url, &jar, |_, _| {}).await?;
    let result = async {
        let real = loaders::installer_version_id(&jar)?;
        if real != id {
            return Err(AppError::msg(tx!(
                "Installer beklenmedik bir sürüm kuruyor ({real}).",
                "The installer is installing an unexpected version ({real})."
            )));
        }
        // Forge installer'ı bu dosya olmadan çalışmıyor (TLauncher'da olmayabilir).
        if !mc_dir.join(PROFILES_FILE).is_file() {
            edit_profiles(mc_dir, |_| {})?;
        }
        let before = profile_keys(mc_dir);
        let run = loaders::run_installer(
            java,
            &jar,
            &[flag.into(), mc_dir.as_os_str().to_owned()],
            work,
            on_line,
        )
        .await;
        let added: Vec<String> = profile_keys(mc_dir).difference(&before).cloned().collect();
        if !added.is_empty() {
            edit_profiles(mc_dir, |root| {
                for k in &added {
                    remove_profile(root, k);
                }
            })?;
        }
        run
    }
    .await;
    loaders::installer_cleanup(work, &jar).await;
    let _ = std::fs::remove_dir(work);
    result?;
    if !version_exists(mc_dir, &id) {
        return Err(AppError::msg(tx!(
            "{} istemci kurulumu tamamlanamadı.",
            "The {} client install couldn't be completed.",
            kind.label()
        )));
    }
    Ok(id)
}

pub struct ProfileSpec<'a> {
    pub key: &'a str,
    pub name: &'a str,
    pub version_id: &'a str,
    /// `None`: oyuncunun normal `.minecraft`'ı (modsuz dünyalar).
    pub game_dir: Option<&'a Path>,
    pub icon: &'a str,
    pub now: &'a str,
}

/// Profili ekler/günceller; dosyadaki diğer her şey olduğu gibi kalır. `lastUsed` şimdi olur ki Launcher seçili açsın.
pub fn upsert_profile(root: &mut Value, spec: &ProfileSpec) {
    if !root.is_object() {
        *root = json!({});
    }
    let profiles = root
        .as_object_mut()
        .expect("nesne")
        .entry("profiles")
        .or_insert_with(|| json!({}));
    if !profiles.is_object() {
        *profiles = json!({});
    }
    let map = profiles.as_object_mut().expect("nesne");
    let created = map
        .get(spec.key)
        .and_then(|p| p.get("created"))
        .cloned()
        .unwrap_or_else(|| json!(spec.now));
    let mut profile = map
        .get(spec.key)
        .cloned()
        .filter(Value::is_object)
        .unwrap_or_else(|| json!({}));
    let p = profile.as_object_mut().expect("nesne");
    p.insert("created".into(), created);
    p.insert("name".into(), json!(spec.name));
    p.insert("type".into(), json!("custom"));
    p.insert("lastVersionId".into(), json!(spec.version_id));
    match spec.game_dir {
        Some(dir) => p.insert("gameDir".into(), json!(dir.to_string_lossy())),
        None => p.remove("gameDir"),
    };
    p.insert("icon".into(), json!(spec.icon));
    p.insert("lastUsed".into(), json!(spec.now));
    map.insert(spec.key.to_string(), profile);
}

pub fn remove_profile(root: &mut Value, key: &str) -> bool {
    root.get_mut("profiles")
        .and_then(Value::as_object_mut)
        .is_some_and(|m| m.remove(key).is_some())
}

/// `launcher_profiles.json`'ı okur, değiştirir, yedekleyip yazar.
pub fn edit_profiles(mc_dir: &Path, f: impl FnOnce(&mut Value)) -> AppResult<()> {
    let path = mc_dir.join(PROFILES_FILE);
    let mut root: Value = match std::fs::read(&path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| {
            AppError::msg(tx!(
                "launcher_profiles.json okunamadı: {e}",
                "Couldn't read launcher_profiles.json: {e}"
            ))
        })?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => json!({ "profiles": {} }),
        Err(e) => return Err(e.into()),
    };
    f(&mut root);
    if path.exists() {
        std::fs::copy(&path, mc_dir.join(format!("{PROFILES_FILE}.mcsm-bak")))?;
    }
    write_atomic(&path, &serde_json::to_vec_pretty(&root)?)
}

pub(crate) fn write_atomic(path: &Path, bytes: &[u8]) -> AppResult<()> {
    let tmp = path.with_extension("mcsm-tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(tmp, path)?;
    Ok(())
}

/// Profil klasörü yeni oluşturuluyorsa ana klasördeki oyun ayarları (tuşlar, dil, grafik) kopyalanır.
pub fn prepare_game_dir(mc_dir: &Path, game_dir: &Path) -> AppResult<()> {
    if !game_dir.exists() {
        std::fs::create_dir_all(game_dir)?;
        let options = mc_dir.join("options.txt");
        if options.is_file() {
            std::fs::copy(options, game_dir.join("options.txt"))?;
        }
    }
    std::fs::create_dir_all(game_dir.join("mods"))?;
    Ok(())
}

// ---- fabric.mod.json / quilt.mod.json ----

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModEnv {
    Both,
    Client,
    Server,
}

/// Jar'ın kendi tanımındaki ortam: `fabric.mod.json` `environment` ya da `quilt.mod.json`
/// `minecraft.environment`. NeoForge/Forge'da böyle bir alan yok; bulunamazsa "her ikisi".
pub fn mod_env(jar: &Path) -> ModEnv {
    let read = || -> Option<String> {
        let mut zip = zip::ZipArchive::new(std::fs::File::open(jar).ok()?).ok()?;
        let mut json = |name: &str| -> Option<Value> {
            let entry = zip.by_name(name).ok()?;
            let mut text = String::new();
            entry.take(1024 * 1024).read_to_string(&mut text).ok()?;
            serde_json::from_str(&text).ok()
        };
        if let Some(v) = json("fabric.mod.json") {
            return v
                .get("environment")
                .and_then(Value::as_str)
                .map(str::to_string);
        }
        json("quilt.mod.json")?
            .pointer("/minecraft/environment")
            .and_then(Value::as_str)
            .map(str::to_string)
    };
    match read().as_deref() {
        Some("server" | "dedicated_server") => ModEnv::Server,
        Some("client") => ModEnv::Client,
        _ => ModEnv::Both,
    }
}

// ---- Mod eşitleme ----

/// Hedef `mods` klasöründe bizim koyduğumuz bir dosya.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Managed {
    pub file: String,
    pub sha1: String,
    /// Hangi dünya için (TLauncher'da ortak klasörde ayırt etmek için).
    pub world: String,
}

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Record {
    pub files: Vec<Managed>,
}

pub fn load_record(mods: &Path) -> Record {
    std::fs::read_to_string(mods.join(RECORD_FILE))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn save_record(mods: &Path, r: &Record) -> AppResult<()> {
    std::fs::create_dir_all(mods)?;
    write_atomic(&mods.join(RECORD_FILE), &serde_json::to_vec_pretty(r)?)
}

/// İstenen bir dosya: ad + sha1 (indirme/kopyalama kaynağı ayrıca verilir).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wanted {
    pub file: String,
    pub sha1: String,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Ops {
    /// `mods/` → `_disabled/` (başka dünyaların modları; yalnız ortak klasörde).
    pub disable: Vec<String>,
    /// `_disabled/` → `mods/` (bu dünyaya dönülünce).
    pub enable: Vec<String>,
    /// Artık istenmeyen, bizim koyduğumuz dosyalar (Geri Dönüşüm Kutusu'na).
    pub remove: Vec<String>,
    pub add: Vec<Wanted>,
    /// Aynı adlı ama farklı içerikli kullanıcı dosyası olduğu için eklenemeyenler.
    pub blocked: Vec<String>,
}

/// `present`: `mods/` içindeki dosyalar (ad → sha1); `disabled`: `_disabled/` içindekiler.
pub fn plan(
    record: &Record,
    present: &HashMap<String, String>,
    disabled: &HashMap<String, String>,
    world: &str,
    wanted: &[Wanted],
    shared: bool,
) -> Ops {
    let mut ops = Ops::default();
    let wanted_sha: HashSet<&str> = wanted.iter().map(|w| w.sha1.as_str()).collect();
    let present_sha: HashSet<&str> = present.values().map(String::as_str).collect();

    for m in &record.files {
        let in_mods = present.get(&m.file) == Some(&m.sha1);
        let in_disabled = disabled.get(&m.file) == Some(&m.sha1);
        if m.world == world {
            if !wanted_sha.contains(m.sha1.as_str()) {
                if in_mods || in_disabled {
                    ops.remove.push(m.file.clone());
                }
            } else if in_disabled && !in_mods && !present_sha.contains(m.sha1.as_str()) {
                ops.enable.push(m.file.clone());
            }
        } else if shared && in_mods && !wanted_sha.contains(m.sha1.as_str()) {
            ops.disable.push(m.file.clone());
        }
    }

    let enabled: HashSet<&str> = ops.enable.iter().map(String::as_str).collect();
    for w in wanted {
        let have = present_sha.contains(w.sha1.as_str())
            || record
                .files
                .iter()
                .any(|m| m.sha1 == w.sha1 && enabled.contains(m.file.as_str()));
        if have {
            continue;
        }
        match present.get(&w.file) {
            Some(other) if other != &w.sha1 && !record.files.iter().any(|m| m.file == w.file) => {
                ops.blocked.push(w.file.clone());
            }
            _ => ops.add.push(w.clone()),
        }
    }
    ops
}

fn scan_dir(dir: &Path) -> HashMap<String, String> {
    crate::mods::scan(dir).into_iter().collect()
}

/// Eşitlemenin sonucu: kaç dosya eklendi/kaldırıldı, hangileri eklenemedi.
#[derive(Debug, Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub added: usize,
    pub removed: usize,
    pub blocked: Vec<String>,
    /// TLauncher'ın ortak klasöründe bu eşitlemede kenara alınan kendi modları.
    pub stashed: usize,
}

/// Eşitlemeler sırayla: TLauncher'ın ortak `mods` klasöründe ikisi aynı anda çalışırsa biri
/// ötekinin kaydını eski haliyle yazıp onun dosyalarını sahipsiz bırakır.
static SYNC_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// `mods` klasörünü `wanted`'a getirir. Eksik dosyalar `fetch(wanted, hedef_yol)` ile yazılır
/// (kopyalama, Modrinth ya da arkadaşın bilgisayarı); `fetch` dosyayı doğrulamaktan sorumludur.
/// Kayıt her adımdan sonra yazılır: yarıda bir hata olsa da konan dosyalar sahipsiz kalmaz.
pub async fn sync<F, Fut>(
    mods: &Path,
    world: &str,
    wanted: &[Wanted],
    shared: bool,
    mut fetch: F,
) -> AppResult<SyncResult>
where
    F: FnMut(Wanted, PathBuf) -> Fut,
    Fut: std::future::Future<Output = AppResult<()>>,
{
    let _guard = SYNC_LOCK.lock().await;
    std::fs::create_dir_all(mods)?;
    // TLauncher'ın ortak klasörü: oyuncunun kendi modları (başka sürümler için) dünyanın modlarıyla
    // yan yana yüklenip oyunu çökertir. Oyun hangi yoldan açılırsa açılsın (Başlat, Başlat ve katıl,
    // tek başına, katılma) Cubby'nin modları konmadan kenara alınır; oyun bitince geri konur
    // (`doctor::crash`). Oyun açıksa dosyalar kilitli, oyuncu kendi profilinde: dokunulmaz.
    // Testlerde bilgisayarda açık bir oyun sonucu değiştirmesin.
    let game_open = !cfg!(test) && crate::join::client::minecraft_running();
    let stashed = if shared && !wanted.is_empty() && !game_open {
        stash_own_auto(mods)?.len()
    } else {
        0
    };
    let disabled_dir = mods.join(DISABLED_DIR);
    let mut record = load_record(mods);
    let ops = plan(
        &record,
        &scan_dir(mods),
        &scan_dir(&disabled_dir),
        world,
        wanted,
        shared,
    );

    // Günlüklü: arada kesilirse açılışta tamamlanır.
    let moves: Vec<Move> = ops
        .disable
        .iter()
        .map(|f| Move::new(mods.join(f), disabled_dir.join(f)))
        .chain(
            ops.enable
                .iter()
                .map(|f| Move::new(disabled_dir.join(f), mods.join(f))),
        )
        .collect();
    crate::doctor::files::apply(&moves)?;
    for f in &ops.remove {
        for p in [mods.join(f), disabled_dir.join(f)] {
            if p.exists() {
                trash::delete(&p).map_err(|e| {
                    AppError::msg(tx!("{f} kaldırılamadı: {e}", "Couldn't remove {f}: {e}"))
                })?;
            }
        }
        record.files.retain(|m| !(m.world == world && &m.file == f));
        save_record(mods, &record)?;
    }
    let staging = mods.join(".mcsm-downloads");
    for w in &ops.add {
        let name = crate::mods::sanitize_filename(&w.file).ok_or_else(|| {
            AppError::msg(tx!(
                "Güvenli olmayan dosya adı: {}",
                "Unsafe file name: {}",
                w.file
            ))
        })?;
        std::fs::create_dir_all(&staging)?;
        let tmp = staging.join(&name);
        fetch(w.clone(), tmp.clone()).await?;
        let got = hash_bytes(HashAlgo::Sha1, &std::fs::read(&tmp)?);
        if got != w.sha1 {
            let _ = std::fs::remove_file(&tmp);
            return Err(AppError::msg(tx!(
                "{name} doğrulanamadı (hash tutmadı).",
                "Couldn't verify {name} (hash mismatch)."
            )));
        }
        std::fs::rename(&tmp, mods.join(&name))?;
        record.files.retain(|m| m.file != name);
        record.files.push(Managed {
            file: name,
            sha1: w.sha1.clone(),
            world: world.to_string(),
        });
        save_record(mods, &record)?;
    }
    let _ = std::fs::remove_dir(&staging);
    save_record(mods, &record)?;
    Ok(SyncResult {
        added: ops.add.len(),
        removed: ops.remove.len(),
        blocked: ops.blocked,
        stashed,
    })
}

// ---- TLauncher: oyuncunun kendi modları ----

/// Ortak `mods` klasöründe oyuncunun kendi modlarının kenara alındığı yer. Mod yükleyiciler alt
/// klasörlere bakmaz; oyuncu isterse geri koyar.
pub const OWN_DIR: &str = "_kendi-modlarim";

/// `mods` klasöründe Cubby'nin koymadığı jar'lar (oyuncunun kendi modları).
pub fn own_mods(mods: &Path) -> Vec<String> {
    let record = load_record(mods);
    let mut out: Vec<String> = std::fs::read_dir(mods)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().is_file())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.to_ascii_lowercase().ends_with(".jar"))
        .filter(|n| !record.files.iter().any(|m| &m.file == n))
        .collect();
    out.sort();
    out
}

/// Kendi modlarını kenara almanın taşımaları (aynı adlı eski bir kopyanın üstüne yazılmaz).
fn stash_moves(mods: &Path) -> Vec<Move> {
    let dir = mods.join(OWN_DIR);
    own_mods(mods)
        .into_iter()
        .map(|n| {
            let mut dest = dir.join(&n);
            let mut i = 2;
            while dest.exists() {
                dest = dir.join(format!("{i}-{n}"));
                i += 1;
            }
            Move::new(mods.join(&n), dest)
        })
        .collect()
}

/// Oyuncunun kendi modlarını `mods/_kendi-modlarim`'a taşır; dönen: kaç dosya.
pub fn stash_own(mods: &Path) -> AppResult<usize> {
    let moves = stash_moves(mods);
    crate::doctor::files::apply(&moves)?;
    Ok(moves.len())
}

/// Kenara almayı Cubby kendisi yaptı (oyun bitince geri koyacak); oyuncunun Ayarlar'dan elle
/// kenara aldıkları bu işaret olmadan durur.
const AUTO_MARK: &str = ".cubby-auto";

/// Modlu dünya açılmadan: oyuncunun kendi modları kenara, oyun bitince [`hand_back`] geri koyar.
pub fn stash_own_auto(mods: &Path) -> AppResult<Vec<Move>> {
    let moves = stash_moves(mods);
    crate::doctor::files::apply(&moves)?;
    if !moves.is_empty() {
        std::fs::write(mods.join(OWN_DIR).join(AUTO_MARK), b"")?;
    }
    Ok(moves)
}

fn restore_moves(mods: &Path) -> Vec<Move> {
    let dir = mods.join(OWN_DIR);
    std::fs::read_dir(&dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().is_file() && !e.file_name().to_string_lossy().starts_with('.'))
        .filter(|e| !mods.join(e.file_name()).exists())
        .map(|e| Move::new(e.path(), mods.join(e.file_name())))
        .collect()
}

fn restore_all(mods: &Path) -> AppResult<Vec<Move>> {
    let moves = restore_moves(mods);
    crate::doctor::files::apply(&moves)?;
    let dir = mods.join(OWN_DIR);
    let _ = std::fs::remove_file(dir.join(AUTO_MARK));
    let _ = std::fs::remove_dir(&dir);
    Ok(moves)
}

/// Cubby'nin kendiliğinden kenara aldığı (oyun bitince geri koyacağı) mod sayısı.
pub fn auto_stashed(mods: &Path) -> usize {
    let dir = mods.join(OWN_DIR);
    if !dir.join(AUTO_MARK).exists() {
        return 0;
    }
    std::fs::read_dir(&dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().is_file() && !e.file_name().to_string_lossy().starts_with('.'))
        .count()
}

/// Kenara alınanları geri koyar (aynı adlı bir dosya varsa o kalır); dönen: kaç dosya.
pub fn restore_own(mods: &Path) -> AppResult<usize> {
    restore_all(mods).map(|m| m.len())
}

/// Cubby'nin oyunu bitince TLauncher'ın ortak `mods` klasörü oyuncunun kendi hâline döner:
/// Cubby'nin koyduğu dosyalar `_disabled`'a (sonraki açılışta eşitleme geri getirir), Cubby'nin
/// kendiliğinden kenara aldıkları yerine. Oyuncu kendi profiliyle oynarken bir şey çakışmaz.
/// Dönen: (kenara alınan Cubby dosyaları, geri konan kendi modları).
pub fn hand_back(mods: &Path) -> AppResult<(Vec<Move>, Vec<Move>)> {
    let record = load_record(mods);
    let present = scan_dir(mods);
    let disabled_dir = mods.join(DISABLED_DIR);
    let mut off = Vec::new();
    for m in &record.files {
        if present.get(&m.file) != Some(&m.sha1) {
            continue;
        }
        let dest = disabled_dir.join(&m.file);
        if dest.exists() {
            // Kenarda aynısı var: açıktaki kopya fazlalık.
            std::fs::remove_file(mods.join(&m.file))?;
        } else {
            off.push(Move::new(mods.join(&m.file), dest));
        }
    }
    crate::doctor::files::apply(&off)?;
    let back = if mods.join(OWN_DIR).join(AUTO_MARK).exists() {
        restore_all(mods)?
    } else {
        Vec::new()
    };
    Ok((off, back))
}

/// Geri verilecek bir şey var mı (Cubby dosyası açıkta ya da kendiliğinden kenara alınmış mod).
pub fn needs_hand_back(mods: &Path) -> bool {
    if mods.join(OWN_DIR).join(AUTO_MARK).exists() {
        return true;
    }
    let record = load_record(mods);
    let present = scan_dir(mods);
    record
        .files
        .iter()
        .any(|m| present.get(&m.file) == Some(&m.sha1))
}

/// Jar'ın Fabric/Quilt mod kimliği (çöküş metnindeki kimliği dosyaya eşlemek için).
pub fn mod_id(jar: &Path) -> Option<String> {
    let mut zip = zip::ZipArchive::new(std::fs::File::open(jar).ok()?).ok()?;
    let mut json = |name: &str| -> Option<Value> {
        let entry = zip.by_name(name).ok()?;
        let mut text = String::new();
        entry.take(1024 * 1024).read_to_string(&mut text).ok()?;
        serde_json::from_str(&text).ok()
    };
    if let Some(v) = json("fabric.mod.json") {
        return v.get("id").and_then(Value::as_str).map(str::to_string);
    }
    json("quilt.mod.json")?
        .pointer("/quilt_loader/id")
        .and_then(Value::as_str)
        .map(str::to_string)
}

/// Kayıtta mı (Cubby'nin koyduğu dosya).
pub fn is_cubby_file(mods: &Path, file: &str) -> bool {
    load_record(mods).files.iter().any(|m| m.file == file)
}

/// Oyuncunun kendi modunu (çöküşe yol açan) `_kendi-modlarim`'a alır.
pub fn set_aside(mods: &Path, files: &[String]) -> AppResult<Vec<Move>> {
    let dir = mods.join(OWN_DIR);
    let moves: Vec<Move> = files
        .iter()
        .filter(|f| mods.join(f).is_file())
        .map(|f| Move::new(mods.join(f), dir.join(f)))
        .collect();
    crate::doctor::files::apply(&moves)?;
    Ok(moves)
}

pub fn stashed_count(mods: &Path) -> usize {
    std::fs::read_dir(mods.join(OWN_DIR))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().is_file() && !e.file_name().to_string_lossy().starts_with('.'))
        .count()
}

/// Launcher'daki sürüm (ya da devraldığı) bir mod yükleyici mi (`version_id`'deki adlar).
pub fn version_is_modded(mc_dir: &Path, id: &str) -> bool {
    let mut id = id.to_string();
    for _ in 0..4 {
        let lower = id.to_ascii_lowercase();
        if lower.starts_with("fabric-loader-")
            || lower.starts_with("quilt-loader-")
            || lower.starts_with("neoforge-")
            || lower.contains("-forge-")
        {
            return true;
        }
        let parent = std::fs::read(version_file(mc_dir, &id))
            .ok()
            .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
            .and_then(|v| {
                v.get("inheritsFrom")
                    .and_then(Value::as_str)
                    .map(str::to_string)
            });
        match parent {
            Some(p) => id = p,
            None => return false,
        }
    }
    false
}

/// Hedef oyun klasörü ve `mods`'u (Launcher türüne göre).
pub fn targets(mc_dir: &Path, launcher: Launcher, dir_name: &str) -> (PathBuf, PathBuf) {
    match launcher {
        Launcher::Official => {
            let game = mc_dir.join(PROFILES_DIR).join(dir_name);
            let mods = game.join("mods");
            (game, mods)
        }
        Launcher::TLauncher => (mc_dir.to_path_buf(), mc_dir.join("mods")),
        // Örnekli launcher'ların klasörü `.minecraft` değil, örneğidir: `client_cmds::Target::dirs`.
        Launcher::Prism | Launcher::CurseForge | Launcher::ModrinthApp => {
            let game = mc_dir.join(PROFILES_DIR).join(dir_name);
            let mods = game.join("mods");
            (game, mods)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("mcsm-client-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn detects_launchers() {
        let d = tmp("detect");
        assert_eq!(detect_launcher(&d), None);
        std::fs::write(d.join("TlauncherProfiles.json"), "{}").unwrap();
        assert_eq!(detect_launcher(&d), Some(Launcher::TLauncher));
        std::fs::write(d.join("launcher_accounts_microsoft_store.json"), "{}").unwrap();
        assert_eq!(detect_launcher(&d), Some(Launcher::Official));
    }

    #[test]
    fn slugs() {
        assert_eq!(slug("Kardeşlerle survival!"), "kardeslerle-survival");
        assert_eq!(slug("🎮"), "dunya");
        assert!(slug(&"a".repeat(80)).len() <= 32);
    }

    #[test]
    fn profile_merge_keeps_unknown_fields() {
        let mut root = json!({
            "profiles": { "abc": { "name": "", "type": "latest-release" } },
            "settings": { "keepLauncherOpen": true },
            "version": 3
        });
        let dir = PathBuf::from(r"C:\mc\mcsm\test");
        let spec = ProfileSpec {
            key: "mcsm-1",
            name: "Test · Cubby",
            version_id: "fabric-loader-0.19.5-26.3",
            game_dir: Some(&dir),
            icon: "Furnace",
            now: "2026-10-10T10:00:00.000Z",
        };
        upsert_profile(&mut root, &spec);
        assert_eq!(root["settings"]["keepLauncherOpen"], json!(true));
        assert_eq!(root["profiles"]["abc"]["type"], json!("latest-release"));
        let p = &root["profiles"]["mcsm-1"];
        assert_eq!(p["lastVersionId"], json!("fabric-loader-0.19.5-26.3"));
        assert_eq!(p["type"], json!("custom"));

        // Güncelleme: oluşturma tarihi korunur, son kullanım değişir.
        let later = ProfileSpec {
            now: "2026-10-11T10:00:00.000Z",
            ..spec
        };
        upsert_profile(&mut root, &later);
        assert_eq!(
            root["profiles"]["mcsm-1"]["created"],
            json!("2026-10-10T10:00:00.000Z")
        );
        assert_eq!(
            root["profiles"]["mcsm-1"]["lastUsed"],
            json!("2026-10-11T10:00:00.000Z")
        );
        assert!(remove_profile(&mut root, "mcsm-1"));
        assert!(root["profiles"].get("mcsm-1").is_none());
    }

    #[test]
    fn plain_profile_has_no_game_dir() {
        let mut root = json!({ "profiles": { "mcsm-2": { "gameDir": "eski" } } });
        upsert_profile(
            &mut root,
            &ProfileSpec {
                key: "mcsm-2",
                name: "Ada · Cubby",
                version_id: "mcsm-ada-12345678",
                game_dir: None,
                icon: "Grass",
                now: "2026-10-12T10:00:00.000Z",
            },
        );
        assert!(root["profiles"]["mcsm-2"].get("gameDir").is_none());
    }

    #[test]
    fn quickplay_versions() {
        assert!(!quickplay_supported("1.19.4"));
        assert!(quickplay_supported("1.20"));
        assert!(quickplay_supported("1.21.11"));
        assert!(quickplay_supported("26.3"));
        assert!(quickplay_supported("26.1-snapshot-4"));
        assert!(quickplay_supported("23w14a"));
        assert!(!quickplay_supported("23w13a"));
        assert!(!quickplay_supported("b1.7.3"));

        let mc = tmp("qp");
        let id = quickplay_id("test-3a08f417");
        ensure_quickplay_version(&mc, &id, "fabric-loader-0.19.5-26.3", "localhost:25565").unwrap();
        let v: Value =
            serde_json::from_slice(&std::fs::read(version_file(&mc, &id)).unwrap()).unwrap();
        assert_eq!(v["id"], json!("mcsm-test-3a08f417"));
        assert_eq!(v["inheritsFrom"], json!("fabric-loader-0.19.5-26.3"));
        assert_eq!(
            v["arguments"]["game"],
            json!(["--quickPlayMultiplayer", "localhost:25565"])
        );
        // Port değişince güncellenir.
        ensure_quickplay_version(&mc, &id, "fabric-loader-0.19.5-26.3", "localhost:25570").unwrap();
        let v: Value =
            serde_json::from_slice(&std::fs::read(version_file(&mc, &id)).unwrap()).unwrap();
        assert_eq!(v["arguments"]["game"][1], json!("localhost:25570"));

        assert!(ensure_quickplay_version(&mc, "../x", "26.3", "a:1").is_err());
        remove_version(&mc, "26.3");
        remove_version(&mc, &id);
        assert!(!mc.join("versions").join(&id).exists());
    }

    fn w(file: &str, sha: &str) -> Wanted {
        Wanted {
            file: file.into(),
            sha1: sha.into(),
        }
    }
    fn m(file: &str, sha: &str, world: &str) -> Managed {
        Managed {
            file: file.into(),
            sha1: sha.into(),
            world: world.into(),
        }
    }
    fn map(items: &[(&str, &str)]) -> HashMap<String, String> {
        items
            .iter()
            .map(|(a, b)| (a.to_string(), b.to_string()))
            .collect()
    }

    #[test]
    fn plan_profile_mode() {
        let record = Record {
            files: vec![m("old.jar", "o", "W"), m("keep.jar", "k", "W")],
        };
        let present = map(&[
            ("old.jar", "o"),
            ("keep.jar", "k"),
            ("user.jar", "u"),
            ("clash.jar", "x"),
        ]);
        let ops = plan(
            &record,
            &present,
            &HashMap::new(),
            "W",
            &[
                w("keep.jar", "k"),
                w("new.jar", "n"),
                w("clash.jar", "c"),
                w("user-copy.jar", "u"),
            ],
            false,
        );
        assert_eq!(ops.remove, vec!["old.jar"]);
        assert_eq!(ops.add, vec![w("new.jar", "n")]);
        assert_eq!(ops.blocked, vec!["clash.jar"]);
        assert!(ops.disable.is_empty() && ops.enable.is_empty());
    }

    #[test]
    fn plan_shared_mode_swaps_worlds() {
        // A dünyasının modu açık, B'ye geçiliyor; B'nin modu daha önce kapatılmıştı.
        let record = Record {
            files: vec![
                m("a.jar", "a", "A"),
                m("b.jar", "b", "B"),
                m("api.jar", "p", "A"),
            ],
        };
        let present = map(&[("a.jar", "a"), ("api.jar", "p"), ("mine.jar", "u")]);
        let disabled = map(&[("b.jar", "b")]);
        let ops = plan(
            &record,
            &present,
            &disabled,
            "B",
            &[w("b.jar", "b"), w("api.jar", "p")],
            true,
        );
        assert_eq!(ops.disable, vec!["a.jar"]); // ortak bağımlılık (api) açık kalır
        assert_eq!(ops.enable, vec!["b.jar"]);
        assert!(ops.add.is_empty() && ops.remove.is_empty());
    }

    #[tokio::test]
    async fn sync_copies_verifies_and_records() {
        let src = tmp("src");
        let mods = tmp("mods");
        std::fs::write(src.join("x.jar"), b"jar-x").unwrap();
        let sha = hash_bytes(HashAlgo::Sha1, b"jar-x");
        let wanted = vec![w("x.jar", &sha)];
        let r = sync(&mods, "W", &wanted, false, |w, dest| {
            let src = src.clone();
            async move {
                std::fs::copy(src.join(&w.file), dest)?;
                Ok(())
            }
        })
        .await
        .unwrap();
        assert_eq!(r.added, 1);
        assert!(mods.join("x.jar").is_file());
        assert_eq!(load_record(&mods).files.len(), 1);

        // Yanlış içerik reddedilir.
        let bad = vec![w("y.jar", "0000")];
        let err = sync(&mods, "W", &bad, false, |_, dest| async move {
            std::fs::write(dest, b"baska")?;
            Ok(())
        })
        .await;
        assert!(err.is_err());
        assert!(!mods.join("y.jar").exists());
    }

    /// Yarıda hata: o ana kadar konanlar kayıtta kalır (yoksa bir daha kenara alınamazlar), ve
    /// aynı anda çalışan iki eşitleme birbirinin kaydını silmez.
    #[tokio::test]
    async fn sync_keeps_records_on_failure_and_concurrency() {
        let mods = tmp("partial");
        let a = hash_bytes(HashAlgo::Sha1, b"a");
        let b = hash_bytes(HashAlgo::Sha1, b"b");
        let wanted = vec![w("a.jar", &a), w("b.jar", &b)];
        let err = sync(&mods, "W1", &wanted, true, |w, dest| async move {
            if w.file == "b.jar" {
                return Err(AppError::msg("ağ koptu"));
            }
            std::fs::write(dest, b"a")?;
            Ok(())
        })
        .await;
        assert!(err.is_err());
        assert_eq!(load_record(&mods).files.len(), 1, "a.jar kayıtta");

        // İki dünya aynı anda: ikisinin dosyaları da kayda girer.
        let (m1, m2) = (mods.clone(), mods.clone());
        let c = hash_bytes(HashAlgo::Sha1, b"c");
        let d = hash_bytes(HashAlgo::Sha1, b"d");
        let one = tokio::spawn(async move {
            sync(&m1, "W2", &[w("c.jar", &c)], true, |_, dest| async move {
                tokio::time::sleep(std::time::Duration::from_millis(50)).await;
                std::fs::write(dest, b"c")?;
                Ok(())
            })
            .await
        });
        let two = tokio::spawn(async move {
            sync(&m2, "W3", &[w("d.jar", &d)], true, |_, dest| async move {
                std::fs::write(dest, b"d")?;
                Ok(())
            })
            .await
        });
        one.await.unwrap().unwrap();
        two.await.unwrap().unwrap();
        let worlds: HashSet<String> = load_record(&mods)
            .files
            .into_iter()
            .map(|m| m.world)
            .collect();
        assert!(worlds.contains("W2") && worlds.contains("W3"), "{worlds:?}");
    }

    #[tokio::test]
    async fn stashes_and_restores_own_mods() {
        let mc = tmp("own");
        let mods = mc.join("mods");
        let sha = hash_bytes(HashAlgo::Sha1, b"cubby");
        sync(
            &mods,
            "W",
            &[w("cubby.jar", &sha)],
            true,
            |_, dest| async move {
                std::fs::write(dest, b"cubby")?;
                Ok(())
            },
        )
        .await
        .unwrap();
        std::fs::write(mods.join("sodium-benim.jar"), b"x").unwrap();
        std::fs::write(mods.join("oku-beni.txt"), b"x").unwrap();
        assert_eq!(own_mods(&mods), ["sodium-benim.jar"]);
        assert_eq!(stash_own(&mods).unwrap(), 1);
        assert!(own_mods(&mods).is_empty());
        assert!(mods.join("cubby.jar").is_file(), "Cubby'ninkine dokunulmaz");
        assert_eq!(stashed_count(&mods), 1);
        // Kenarda varken aynı ad yeniden kenara alınırsa ikisi de korunur.
        std::fs::write(mods.join("sodium-benim.jar"), b"y").unwrap();
        stash_own(&mods).unwrap();
        assert_eq!(stashed_count(&mods), 2);
        assert_eq!(restore_own(&mods).unwrap(), 2);
        assert!(
            mods.join("sodium-benim.jar").is_file() && mods.join("2-sodium-benim.jar").is_file()
        );
        assert_eq!(stashed_count(&mods), 0);
    }

    /// Ortak klasörde (TLauncher) eşitleme oyuncunun kendi modlarını kenara alır; Cubby'nin kayıtlı
    /// dosyalarına dokunmaz. Launcher'ın dünyaya özel klasöründe hiçbir şey taşınmaz.
    #[tokio::test]
    async fn shared_sync_sets_own_mods_aside() {
        let sha = hash_bytes(HashAlgo::Sha1, b"cubby");
        let fetch = |_, dest: PathBuf| async move {
            std::fs::write(dest, b"cubby")?;
            Ok(())
        };
        let mc = tmp("syncstash");
        let mods = mc.join("mods");
        std::fs::create_dir_all(&mods).unwrap();
        std::fs::write(mods.join("iris-26.1.jar"), b"x").unwrap();
        let r = sync(&mods, "W", &[w("cubby.jar", &sha)], true, fetch)
            .await
            .unwrap();
        assert_eq!(r.stashed, 1);
        assert!(!mods.join("iris-26.1.jar").exists());
        assert!(mods.join("cubby.jar").is_file());
        assert_eq!(auto_stashed(&mods), 1);
        // İkinci eşitleme: Cubby'nin dosyası kendi modu sayılmaz.
        let again = sync(&mods, "W", &[w("cubby.jar", &sha)], true, fetch)
            .await
            .unwrap();
        assert_eq!(again.stashed, 0);
        assert!(mods.join("cubby.jar").is_file());

        let own = tmp("syncprofile").join("mods");
        std::fs::create_dir_all(&own).unwrap();
        std::fs::write(own.join("iris-26.1.jar"), b"x").unwrap();
        let r = sync(&own, "W", &[w("cubby.jar", &sha)], false, fetch)
            .await
            .unwrap();
        assert_eq!(r.stashed, 0);
        assert!(
            own.join("iris-26.1.jar").is_file(),
            "kendi profil klasöründe dokunulmaz"
        );
    }

    /// Oyun bitince klasör oyuncunun hâline döner; sonraki açılışta Cubby'ninkiler geri gelir.
    #[tokio::test]
    async fn hands_the_shared_folder_back() {
        let mc = tmp("handback");
        let mods = mc.join("mods");
        let sha = hash_bytes(HashAlgo::Sha1, b"cubby");
        let put = |mods: PathBuf| {
            let sha = sha.clone();
            async move {
                sync(
                    &mods,
                    "W",
                    &[w("cubby.jar", &sha)],
                    true,
                    |_, dest| async move {
                        std::fs::write(dest, b"cubby")?;
                        Ok(())
                    },
                )
                .await
                .unwrap()
            }
        };
        put(mods.clone()).await;
        std::fs::write(mods.join("iris-benim.jar"), b"x").unwrap();
        assert_eq!(stash_own_auto(&mods).unwrap().len(), 1);
        assert!(needs_hand_back(&mods));
        assert_eq!(stashed_count(&mods), 1, "işaret dosyası sayılmaz");

        let (off, back) = hand_back(&mods).unwrap();
        assert_eq!((off.len(), back.len()), (1, 1));
        assert!(mods.join("iris-benim.jar").is_file(), "kendi modu yerinde");
        assert!(!mods.join("cubby.jar").exists(), "Cubby'ninki kenarda");
        assert!(!mods.join(AUTO_MARK).exists() && !mods.join(OWN_DIR).exists());
        assert!(!needs_hand_back(&mods));

        // Elle kenara alınanlar (işaretsiz) oyun bitince geri gelmez.
        std::fs::write(mods.join("sodium-benim.jar"), b"y").unwrap();
        stash_own(&mods).unwrap();
        let (off, back) = hand_back(&mods).unwrap();
        assert!(off.is_empty() && back.is_empty());
        assert!(!mods.join("sodium-benim.jar").exists());
        restore_own(&mods).unwrap();

        // Sonraki açılış: eşitleme Cubby'ninkini geri açar.
        let r = put(mods.clone()).await;
        assert_eq!(r.added, 0);
        assert!(mods.join("cubby.jar").is_file());
    }

    #[test]
    fn knows_modded_versions() {
        let mc = tmp("ver");
        let write = |id: &str, parent: &str| {
            let f = version_file(&mc, id);
            std::fs::create_dir_all(f.parent().unwrap()).unwrap();
            std::fs::write(f, format!(r#"{{"id":"{id}","inheritsFrom":"{parent}"}}"#)).unwrap();
        };
        write("mcsm-modlu", "fabric-loader-0.19.5-26.3");
        write("mcsm-saf", "26.3");
        assert!(version_is_modded(&mc, "mcsm-modlu"));
        assert!(!version_is_modded(&mc, "mcsm-saf"));
        assert!(version_is_modded(&mc, "1.20.1-forge-47.3.0"));
        assert!(version_is_modded(&mc, "neoforge-21.1.77"));
        assert!(!version_is_modded(&mc, "yok"));
    }

    #[test]
    fn reads_mod_environment() {
        let d = tmp("fmj");
        let make_as = |name: &str, entry: &str, json: &str| {
            let p = d.join(name);
            let mut zw = zip::ZipWriter::new(std::fs::File::create(&p).unwrap());
            zw.start_file(entry, zip::write::SimpleFileOptions::default())
                .unwrap();
            std::io::Write::write_all(&mut zw, json.as_bytes()).unwrap();
            zw.finish().unwrap();
            p
        };
        let make = |name: &str, json: &str| make_as(name, "fabric.mod.json", json);
        assert_eq!(
            mod_env(&make_as(
                "q.jar",
                "quilt.mod.json",
                r#"{"quilt_loader":{},"minecraft":{"environment":"dedicated_server"}}"#
            )),
            ModEnv::Server
        );
        assert_eq!(
            mod_env(&make_as(
                "n.jar",
                "META-INF/neoforge.mods.toml",
                "modLoader=\"javafml\""
            )),
            ModEnv::Both
        );
        assert_eq!(
            mod_env(&make("s.jar", r#"{"environment":"server"}"#)),
            ModEnv::Server
        );
        assert_eq!(
            mod_env(&make("c.jar", r#"{"environment":"client"}"#)),
            ModEnv::Client
        );
        assert_eq!(mod_env(&make("b.jar", r#"{"id":"x"}"#)), ModEnv::Both);
        assert_eq!(mod_env(&d.join("yok.jar")), ModEnv::Both);
    }

    #[tokio::test]
    #[ignore]
    async fn live_fabric_profile_json() {
        let http = reqwest::Client::builder()
            .user_agent(crate::consts::USER_AGENT)
            .build()
            .unwrap();
        let mc = tmp("mc");
        let id = ensure_meta_version(&http, &mc, LoaderKind::Fabric, "26.3", "0.19.5")
            .await
            .unwrap();
        assert_eq!(id, "fabric-loader-0.19.5-26.3");
        assert!(version_exists(&mc, &id));
        let id = ensure_meta_version(&http, &mc, LoaderKind::Quilt, "26.3", "0.30.1")
            .await
            .unwrap();
        assert_eq!(id, "quilt-loader-0.30.1-26.3");
        assert!(version_exists(&mc, &id));
    }

    /// Geçici bir `.minecraft`'a NeoForge istemcisi; installer'ın kendi profili geri alınmalı.
    #[tokio::test]
    #[ignore = "ağ erişimi ve Java gerekir"]
    async fn live_neoforge_client() {
        let http = reqwest::Client::builder()
            .user_agent(crate::consts::USER_AGENT)
            .build()
            .unwrap();
        let mc = tmp("mc-neo");
        edit_profiles(&mc, |root| {
            upsert_profile(
                root,
                &ProfileSpec {
                    key: "mine",
                    name: "Benim",
                    version_id: "26.3",
                    game_dir: Some(&mc),
                    icon: "Grass",
                    now: "2026-10-12T00:00:00.000Z",
                },
            )
        })
        .unwrap();
        let java = crate::java::test_java(25).await;
        let id = install_forge_client(
            &http,
            &mc,
            LoaderKind::NeoForge,
            "26.3",
            "26.3.0.76",
            &java,
            &mc.join("work"),
            &mut |l| println!("  {l}"),
        )
        .await
        .unwrap();
        assert_eq!(id, "neoforge-26.3.0.76");
        assert!(version_exists(&mc, &id));
        assert_eq!(profile_keys(&mc), HashSet::from(["mine".to_string()]));
        assert!(!mc.join("work").exists());
    }
}
