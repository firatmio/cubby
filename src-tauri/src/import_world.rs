//! Dünya içeri aktarma: oyuncunun kendi Minecraft'ındaki (Resmi Launcher, TLauncher, Prism) tek
//! oyunculu dünyaları bulur ve yeni Cubby dünyasına kopyalar. Asıl dünyaya hiç dokunulmaz.
//!
//! - Liste `level.dat`'tan okunur: ad, sürüm, son oynanma, hangi altyapıyla oynandığı (`ServerBrands`).
//! - Kurulumda (`commands::create_instance`) dünya `server/world`'e kopyalanır, tek oyunculu kayıttaki
//!   eşyalar sahibin hesabına geçer, varsa uyumlu modlar da kurulur.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use base64::Engine;
use fastnbt::Value;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::content::{EXTRAS_DIR, Record};
use crate::error::{AppError, AppResult};
use crate::loaders::LoaderKind;
use crate::modrinth::{ClientNeed, Modrinth, client_need};
use crate::mods::ModRecord;
use crate::settings::SettingsStore;

/// Simge bundan büyükse gösterilmez (bozuk ya da tuhaf dosya).
const MAX_ICON: u64 = 512 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportWorld {
    pub path: String,
    pub folder: String,
    pub name: String,
    /// Minecraft sürümü (`Version.Name`); eski dünyalarda yok.
    pub version: Option<String>,
    pub loader: LoaderKind,
    /// Son oynanma (ms).
    pub last_played: i64,
    pub size: u64,
    /// `icon.png` (data URL).
    pub icon: Option<String>,
    /// "Minecraft", "TLauncher", "Prism · <örnek>"…
    pub source: String,
    /// Dünyanın yanındaki `mods` klasörü.
    pub mods_dir: Option<String>,
    /// `mods` yalnız bu oyuna mı ait (Prism örneği, profil klasörü)? Ortak `.minecraft/mods`'ta başka
    /// sürümlerin modları da olabilir: oradan yalnız Modrinth'te bu sürümle uyumlu olanlar alınır.
    pub mods_versioned: bool,
    pub mod_count: usize,
}

/// Bir oyun klasörü (içinde `saves`) ve nereden geldiği.
struct GameDir {
    dir: PathBuf,
    source: String,
    versioned: bool,
}

// ---- level.dat ----

struct Level {
    name: Option<String>,
    version: Option<String>,
    last_played: i64,
    loader: LoaderKind,
}

fn read_level(world: &Path) -> AppResult<Level> {
    let level = crate::solo::read_gz(&world.join("level.dat"))?;
    let data = match &level {
        Value::Compound(root) => match root.get("Data") {
            Some(Value::Compound(d)) => d.clone(),
            _ => HashMap::new(),
        },
        _ => HashMap::new(),
    };
    let s = |v: Option<&Value>| match v {
        Some(Value::String(s)) => Some(s.clone()),
        _ => None,
    };
    let version = match data.get("Version") {
        Some(Value::Compound(v)) => s(v.get("Name")),
        _ => None,
    };
    let last_played = match data.get("LastPlayed") {
        Some(Value::Long(n)) => *n,
        _ => 0,
    };
    let brands: Vec<String> = match data.get("ServerBrands") {
        Some(Value::List(l)) => l
            .iter()
            .filter_map(|v| s(Some(v)))
            .map(|b| b.to_ascii_lowercase())
            .collect(),
        _ => Vec::new(),
    };
    Ok(Level {
        name: s(data.get("LevelName")).filter(|n| !n.trim().is_empty()),
        version,
        last_played,
        loader: loader_of(&brands),
    })
}

/// Dünyanın en son oynandığı altyapı (`ServerBrands` sonuncusu en yenisi).
fn loader_of(brands: &[String]) -> LoaderKind {
    for b in brands.iter().rev() {
        let k = match b.as_str() {
            "fabric" => LoaderKind::Fabric,
            "quilt" => LoaderKind::Quilt,
            "neoforge" => LoaderKind::NeoForge,
            "forge" | "fml,forge" => LoaderKind::Forge,
            "vanilla" => LoaderKind::Vanilla,
            _ => continue,
        };
        return k;
    }
    LoaderKind::Vanilla
}

fn dir_size(dir: &Path) -> u64 {
    let mut total = 0;
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            match e.file_type() {
                Ok(t) if t.is_dir() => stack.push(e.path()),
                Ok(t) if t.is_file() => total += e.metadata().map(|m| m.len()).unwrap_or(0),
                _ => {}
            }
        }
    }
    total
}

fn jars(dir: &Path) -> usize {
    std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| {
            e.path()
                .extension()
                .is_some_and(|x| x.eq_ignore_ascii_case("jar"))
        })
        .count()
}

fn inspect_world(world: &Path, source: &str, game: Option<&GameDir>) -> AppResult<ImportWorld> {
    if !world.join("level.dat").is_file() {
        return Err(AppError::msg(tx!(
            "Bu klasörde bir Minecraft dünyası yok (level.dat bulunamadı).",
            "There's no Minecraft world in this folder (level.dat not found)."
        )));
    }
    let level = read_level(world)?;
    let folder = world
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let icon = world.join("icon.png");
    let icon = std::fs::metadata(&icon)
        .ok()
        .filter(|m| m.len() <= MAX_ICON)
        .and_then(|_| std::fs::read(&icon).ok())
        .map(|b| {
            format!(
                "data:image/png;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(b)
            )
        });
    // Elle seçilen klasörde: dünya `<oyun>/saves/<dünya>` ise oyunun `mods`'u.
    let mods_dir = match game {
        Some(g) => Some(g.dir.join("mods")),
        None => world
            .parent()
            .and_then(Path::parent)
            .map(|g| g.join("mods")),
    }
    .filter(|m| m.is_dir() && jars(m) > 0);
    let versioned = game.is_some_and(|g| g.versioned);
    Ok(ImportWorld {
        path: world.to_string_lossy().into_owned(),
        name: level.name.unwrap_or_else(|| folder.clone()),
        folder,
        version: level.version,
        loader: level.loader,
        last_played: level.last_played,
        size: dir_size(world),
        icon,
        source: source.to_string(),
        mod_count: if versioned {
            mods_dir.as_deref().map(jars).unwrap_or(0)
        } else {
            0
        },
        mods_dir: mods_dir.map(|m| m.to_string_lossy().into_owned()),
        mods_versioned: versioned,
    })
}

// ---- Kaynaklar ----

/// Cubby'nin kendi dünya bağlantıları (`cubby-<id>`) listede olmaz. Cubby'nin profil klasörleri
/// (`mcsm`) zaten taranmaz.
fn is_cubby(world: &Path) -> bool {
    world
        .file_name()
        .is_some_and(|n| n.to_string_lossy().starts_with("cubby-"))
}

fn game_dirs(mc: Option<&Path>) -> Vec<GameDir> {
    let mut out: Vec<GameDir> = Vec::new();
    let tl = crate::client::tlauncher::props_path().filter(|p| p.is_file());
    if let Some(mc) = mc {
        out.push(GameDir {
            dir: mc.to_path_buf(),
            source: if tl.is_some() {
                "TLauncher"
            } else {
                "Minecraft"
            }
            .into(),
            versioned: false,
        });
        // Resmi Launcher profillerinin kendi oyun klasörleri.
        if let Ok(text) = std::fs::read_to_string(mc.join("launcher_profiles.json"))
            && let Ok(v) = serde_json::from_str::<serde_json::Value>(&text)
            && let Some(profiles) = v.get("profiles").and_then(|p| p.as_object())
        {
            for (id, p) in profiles {
                let Some(dir) = p.get("gameDir").and_then(|d| d.as_str()) else {
                    continue;
                };
                if id.starts_with("mcsm") {
                    continue;
                }
                let name = p
                    .get("name")
                    .and_then(|n| n.as_str())
                    .filter(|n| !n.is_empty())
                    .unwrap_or(id);
                out.push(GameDir {
                    dir: PathBuf::from(dir),
                    source: format!("Minecraft · {name}"),
                    versioned: true,
                });
            }
        }
    }
    if let Some(dir) = tl.as_deref().and_then(crate::client::tlauncher::game_dir) {
        out.push(GameDir {
            dir,
            source: "TLauncher".into(),
            versioned: false,
        });
    }
    if let Some(prism) = crate::client::prism::find(None) {
        for e in std::fs::read_dir(&prism.instances)
            .into_iter()
            .flatten()
            .flatten()
        {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with("cubby-") || name.starts_with('_') {
                continue;
            }
            let game = [".minecraft", "minecraft"]
                .iter()
                .map(|d| e.path().join(d))
                .find(|d| d.is_dir());
            if let Some(dir) = game {
                out.push(GameDir {
                    dir,
                    source: format!("{} · {name}", prism.name),
                    versioned: true,
                });
            }
        }
    }
    out
}

fn scan(dirs: &[GameDir]) -> Vec<ImportWorld> {
    let mut seen: HashSet<PathBuf> = HashSet::new();
    let mut out = Vec::new();
    for g in dirs {
        let saves = g.dir.join("saves");
        for e in std::fs::read_dir(&saves).into_iter().flatten().flatten() {
            let path = e.path();
            // Bağlantılar (Cubby'nin tek başına dünyaları) ve Cubby klasörleri atlanır.
            let is_link = std::fs::symlink_metadata(&path).is_ok_and(|m| !m.is_dir());
            if is_link || !path.is_dir() || is_cubby(&path) {
                continue;
            }
            let key = std::fs::canonicalize(&path).unwrap_or_else(|_| path.clone());
            if !seen.insert(key) {
                continue;
            }
            if let Ok(w) = inspect_world(&path, &g.source, Some(g)) {
                out.push(w);
            }
        }
    }
    out.sort_by_key(|w| std::cmp::Reverse(w.last_played));
    out
}

#[tauri::command]
pub async fn import_list(settings: State<'_, SettingsStore>) -> AppResult<Vec<ImportWorld>> {
    let mc = settings.minecraft_dir().filter(|d| d.is_dir());
    tokio::task::spawn_blocking(move || scan(&game_dirs(mc.as_deref())))
        .await
        .map_err(|e| AppError::msg(e.to_string()))
}

#[tauri::command]
pub async fn import_inspect(path: String) -> AppResult<ImportWorld> {
    tokio::task::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        inspect_world(&p, &tx!("Seçilen klasör", "Chosen folder"), None)
    })
    .await
    .map_err(|e| AppError::msg(e.to_string()))?
}

// ---- Kurulum ----

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRef {
    pub path: PathBuf,
    #[serde(default)]
    pub mods_dir: Option<PathBuf>,
    #[serde(default)]
    pub mods_versioned: bool,
}

/// Kurulumdan önce: dünya hâlâ bir oyunda açıksa kopyası yarım olur.
pub fn check(r: &ImportRef) -> AppResult<()> {
    if !r.path.join("level.dat").is_file() {
        return Err(AppError::msg(tx!(
            "İçeri aktarılacak dünya bulunamadı.",
            "Couldn't find the world to import."
        )));
    }
    if crate::solo::world_in_use(&r.path) {
        return Err(AppError::msg(tx!(
            "Bu dünya şu an Minecraft'ta açık; kapatıp tekrar dene.",
            "This world is open in Minecraft right now; close it and try again."
        )));
    }
    Ok(())
}

/// Dünyayı `to`'ya kopyalar (`session.lock` hariç). `to` yoksa oluşturulur, varsa önce boşaltılır.
pub fn copy_world(from: &Path, to: &Path) -> AppResult<()> {
    if to.exists() {
        std::fs::remove_dir_all(to)?;
    }
    let mut stack = vec![(from.to_path_buf(), to.to_path_buf())];
    while let Some((src, dst)) = stack.pop() {
        std::fs::create_dir_all(&dst)?;
        for e in std::fs::read_dir(&src)?.flatten() {
            let name = e.file_name();
            if name == "session.lock" {
                continue;
            }
            let t = e.file_type()?;
            if t.is_dir() {
                stack.push((e.path(), dst.join(&name)));
            } else if t.is_file() {
                std::fs::copy(e.path(), dst.join(&name))?;
            }
        }
    }
    Ok(())
}

/// Tek oyunculu kayıttaki eşyalar sahibin hesabına (sunucu onun dosyasını yükler).
pub async fn move_items(app: &AppHandle, http: &reqwest::Client, world: &Path, offline: bool) {
    let Some(name) = crate::invite_live::player_name(app) else {
        return;
    };
    let uuid = match crate::players::resolve(http, &name, offline).await {
        Ok(p) => p.uuid,
        Err(e) => {
            background!("içeri aktarma: oyuncu kimliği bulunamadı: {e}");
            return;
        }
    };
    let world = world.to_path_buf();
    let r = tokio::task::spawn_blocking(move || crate::solo::level_to_player(&world, &uuid)).await;
    if let Ok(Err(e)) = r {
        background!("içeri aktarma: eşyalar taşınamadı: {e}");
    }
}

/// Bir jar nereye gider.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Dest {
    Server,
    Client,
    Skip,
}

/// Modrinth'te tanınan jar: sürüm ve altyapı uyuyorsa, oyuncuya özelse oyuncu tarafına.
fn place_known(
    game_versions: &[String],
    loaders: &[String],
    need: ClientNeed,
    mc: &str,
    loader: LoaderKind,
) -> Dest {
    let name = match loader {
        LoaderKind::Fabric => "fabric",
        LoaderKind::Quilt => "quilt",
        LoaderKind::Forge => "forge",
        LoaderKind::NeoForge => "neoforge",
        _ => return Dest::Skip,
    };
    // Quilt Fabric modlarını da yükler.
    let loader_ok = loaders
        .iter()
        .any(|l| l == name || (loader == LoaderKind::Quilt && l == "fabric"));
    if !loader_ok || !game_versions.iter().any(|v| v == mc) {
        return Dest::Skip;
    }
    if need == ClientNeed::ClientOnly {
        Dest::Client
    } else {
        Dest::Server
    }
}

/// Modrinth'te olmayan jar: yalnız sürüme özel klasörden gelirse; `fabric.mod.json` yalnız oyuncu
/// derse oyuncu tarafına.
fn place_unknown(jar: &Path, versioned: bool) -> Dest {
    if !versioned {
        return Dest::Skip;
    }
    let client_only = (|| {
        let f = std::fs::File::open(jar).ok()?;
        let mut z = zip::ZipArchive::new(f).ok()?;
        let mut e = z.by_name("fabric.mod.json").ok()?;
        let mut s = String::new();
        std::io::Read::read_to_string(&mut e, &mut s).ok()?;
        let v: serde_json::Value = serde_json::from_str(&s).ok()?;
        Some(v.get("environment").and_then(|x| x.as_str()) == Some("client"))
    })()
    .unwrap_or(false);
    if client_only {
        Dest::Client
    } else {
        Dest::Server
    }
}

/// Uyumlu modları kurar: sunucuda çalışanlar `content`'e (kayıtla), yalnız oyuncuda çalışanlar
/// dünyanın ekstralarına (oyuncunun Minecraft'ına eşitlenir). Dönen: kurulan sayısı.
pub async fn install_mods(
    http: &reqwest::Client,
    r: &ImportRef,
    mc: &str,
    loader: LoaderKind,
    content: &Path,
    meta: &Path,
) -> AppResult<usize> {
    let Some(dir) = r.mods_dir.as_deref().filter(|d| d.is_dir()) else {
        return Ok(0);
    };
    if !loader.is_modded() {
        return Ok(0);
    }
    let files: Vec<(PathBuf, String)> = std::fs::read_dir(dir)?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file() && p.extension().is_some_and(|x| x.eq_ignore_ascii_case("jar")))
        .filter_map(|p| {
            let sha =
                crate::hash::hash_bytes(crate::hash::HashAlgo::Sha1, &std::fs::read(&p).ok()?);
            Some((p, sha))
        })
        .collect();
    if files.is_empty() {
        return Ok(0);
    }
    let api = Modrinth::new(http);
    let shas: Vec<String> = files.iter().map(|(_, s)| s.clone()).collect();
    let known = api.version_files(&shas).await.unwrap_or_default();
    let ids: Vec<String> = known
        .values()
        .map(|v| v.project_id.clone())
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    let projects = api.projects(&ids).await.unwrap_or_default();

    std::fs::create_dir_all(content)?;
    let extras = meta.join(EXTRAS_DIR);
    let mut records = crate::mods::load_records(meta);
    let mut content_record = Record::load(meta);
    let mut count = 0;
    for (path, sha) in &files {
        let Some(file) = path.file_name().map(|f| f.to_string_lossy().into_owned()) else {
            continue;
        };
        let v = known.get(sha);
        let project = v.and_then(|v| projects.iter().find(|p| p.id == v.project_id));
        let need = project.map(|p| client_need(&p.environment, p.client_side));
        let dest = match v {
            Some(v) => place_known(
                &v.game_versions,
                &v.loaders,
                need.unwrap_or(ClientNeed::Unknown),
                mc,
                loader,
            ),
            None => place_unknown(path, r.mods_versioned),
        };
        let record = v.map(|v| ModRecord {
            file: file.clone(),
            sha1: sha.clone(),
            project_id: v.project_id.clone(),
            version_id: v.id.clone(),
            dependency: false,
            title: project.map(|p| p.title.clone()),
            need,
            managed: false,
        });
        match dest {
            Dest::Skip => continue,
            Dest::Server => {
                std::fs::copy(path, content.join(&file))?;
                if let Some(rec) = record {
                    records.retain(|x| x.file != file);
                    records.push(rec);
                }
            }
            Dest::Client => {
                std::fs::create_dir_all(&extras)?;
                std::fs::copy(path, extras.join(&file))?;
                let rec = record.unwrap_or(ModRecord {
                    file: file.clone(),
                    sha1: sha.clone(),
                    project_id: String::new(),
                    version_id: String::new(),
                    dependency: false,
                    title: None,
                    need: Some(ClientNeed::ClientOnly),
                    managed: false,
                });
                content_record.own_mods.retain(|x| x.file != file);
                content_record.own_mods.push(rec);
            }
        }
        count += 1;
    }
    crate::mods::save_records(meta, &records)?;
    content_record.save(meta)?;
    Ok(count)
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::Compression;
    use flate2::write::GzEncoder;
    use std::io::Write;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("cubby-import-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn level(world: &Path, name: &str, version: &str, brands: &[&str]) {
        let mut ver = HashMap::new();
        ver.insert("Name".to_string(), Value::String(version.into()));
        let mut data = HashMap::new();
        data.insert("LevelName".to_string(), Value::String(name.into()));
        data.insert("Version".to_string(), Value::Compound(ver));
        data.insert("LastPlayed".to_string(), Value::Long(1_700_000_000_000));
        data.insert(
            "ServerBrands".to_string(),
            Value::List(brands.iter().map(|b| Value::String((*b).into())).collect()),
        );
        let mut root = HashMap::new();
        root.insert("Data".to_string(), Value::Compound(data));
        let bytes = fastnbt::to_bytes(&Value::Compound(root)).unwrap();
        let mut enc = GzEncoder::new(Vec::new(), Compression::default());
        enc.write_all(&bytes).unwrap();
        std::fs::create_dir_all(world).unwrap();
        std::fs::write(world.join("level.dat"), enc.finish().unwrap()).unwrap();
    }

    #[test]
    fn reads_name_version_and_loader() {
        let w = tmp("read").join("saves").join("Ev");
        level(&w, "Benim Evim", "1.21.4", &["vanilla", "fabric"]);
        let i = inspect_world(&w, "Minecraft", None).unwrap();
        assert_eq!(i.name, "Benim Evim");
        assert_eq!(i.version.as_deref(), Some("1.21.4"));
        assert_eq!(i.loader, LoaderKind::Fabric);
        assert_eq!(i.last_played, 1_700_000_000_000);
        assert!(inspect_world(&w.with_file_name("yok"), "x", None).is_err());
    }

    #[test]
    fn finds_worlds_skips_cubby_and_duplicates() {
        let mc = tmp("scan");
        level(&mc.join("saves/A"), "A", "1.21.4", &["vanilla"]);
        level(&mc.join("saves/cubby-1234"), "Cubby", "26.4", &["fabric"]);
        let prism = tmp("prism");
        level(&prism.join("saves/B"), "B", "1.20.1", &["forge"]);
        std::fs::create_dir_all(prism.join("mods")).unwrap();
        std::fs::write(prism.join("mods/x.jar"), b"j").unwrap();
        let dirs = vec![
            GameDir {
                dir: mc.clone(),
                source: "Minecraft".into(),
                versioned: false,
            },
            GameDir {
                dir: mc.clone(),
                source: "TLauncher".into(),
                versioned: false,
            },
            GameDir {
                dir: prism.clone(),
                source: "Prism · B".into(),
                versioned: true,
            },
        ];
        let list = scan(&dirs);
        let names: Vec<_> = list.iter().map(|w| w.name.as_str()).collect();
        assert_eq!(names.len(), 2, "{names:?}");
        assert!(names.contains(&"A") && names.contains(&"B"));
        let b = list.iter().find(|w| w.name == "B").unwrap();
        assert_eq!(b.loader, LoaderKind::Forge);
        assert_eq!(b.mod_count, 1);
        assert!(b.mods_versioned);
    }

    /// Bu bilgisayardaki gerçek dünyalar: `cargo test --lib this_computer -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn this_computer() {
        let mc = crate::settings::default_minecraft_dir();
        for w in scan(&game_dirs(mc.as_deref())) {
            println!(
                "{} | {:?} {:?} | {} | mods {:?} ({}, {})",
                w.name, w.loader, w.version, w.source, w.mods_dir, w.mod_count, w.mods_versioned
            );
        }
    }

    #[test]
    fn copies_without_lock_and_leaves_source() {
        let src = tmp("copy-src");
        level(&src, "W", "1.21.4", &[]);
        std::fs::create_dir_all(src.join("region")).unwrap();
        std::fs::write(src.join("region/r.0.0.mca"), b"blocks").unwrap();
        std::fs::write(src.join("session.lock"), b"lock").unwrap();
        let dst = tmp("copy-dst").join("world");
        copy_world(&src, &dst).unwrap();
        assert_eq!(
            std::fs::read(dst.join("region/r.0.0.mca")).unwrap(),
            b"blocks"
        );
        assert!(!dst.join("session.lock").exists());
        assert!(src.join("session.lock").exists() && src.join("level.dat").is_file());
    }

    #[test]
    fn places_mods_by_version_loader_and_side() {
        let v = |s: &[&str]| s.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        let f = LoaderKind::Fabric;
        assert_eq!(
            place_known(
                &v(&["1.21.4"]),
                &v(&["fabric"]),
                ClientNeed::Required,
                "1.21.4",
                f
            ),
            Dest::Server
        );
        assert_eq!(
            place_known(
                &v(&["1.21.4"]),
                &v(&["fabric"]),
                ClientNeed::ClientOnly,
                "1.21.4",
                f
            ),
            Dest::Client
        );
        assert_eq!(
            place_known(
                &v(&["26.1"]),
                &v(&["fabric"]),
                ClientNeed::Required,
                "1.21.4",
                f
            ),
            Dest::Skip
        );
        assert_eq!(
            place_known(
                &v(&["1.21.4"]),
                &v(&["forge"]),
                ClientNeed::Required,
                "1.21.4",
                f
            ),
            Dest::Skip
        );
        assert_eq!(
            place_known(
                &v(&["1.21.4"]),
                &v(&["fabric"]),
                ClientNeed::Required,
                "1.21.4",
                LoaderKind::Quilt
            ),
            Dest::Server
        );
        let jar = tmp("jar").join("x.jar");
        std::fs::write(&jar, b"not a zip").unwrap();
        assert_eq!(
            place_unknown(&jar, false),
            Dest::Skip,
            "ortak klasörden tanınmayan alınmaz"
        );
        assert_eq!(place_unknown(&jar, true), Dest::Server);
    }
}
