//! CurseForge: her dünyanın kendi örneği (`Instances/cubby-<dünya>/minecraftinstance.json`) olur ve
//! oyun CurseForge'un kendi adresiyle (`curseforge://launch-game?instanceId=…`) açılır. Minecraft'ı ve
//! mod altyapısını CurseForge kendisi kurar (`Install/` klasöründeki kendi Minecraft Launcher'ıyla);
//! burada yalnız örneğin kaydı, modları ve sunucu listesi yazılır. Hesap CurseForge'un kendi hesabıdır.

use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::prism::InstanceSpec;
use crate::error::{AppError, AppResult};
use crate::loaders::LoaderKind;

const EXE: &str = "curseforge.exe";
/// CurseForge'da Minecraft'ın oyun kimliği.
const GAME_ID: u32 = 432;
const RECORD: &str = "minecraftinstance.json";
const PREFIX: &str = "cubby-";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CurseForgeInstall {
    pub exe: Option<PathBuf>,
    /// `~/curseforge/minecraft`
    pub root: PathBuf,
    pub instances: PathBuf,
}

/// CurseForge'u bulur: Minecraft klasörü (`~/curseforge/minecraft/Instances`) şart, exe varsa o da.
pub fn find(exe_override: Option<&Path>) -> Option<CurseForgeInstall> {
    let exe = exe_override
        .filter(|p| p.is_file())
        .map(Path::to_path_buf)
        .or_else(running_exe)
        .or_else(known_exe);
    let root = custom_root()
        .or_else(|| {
            std::env::var_os("USERPROFILE")
                .or_else(|| std::env::var_os("HOME"))
                .map(|h| PathBuf::from(h).join("curseforge").join("minecraft"))
        })
        .filter(|r| r.join("Instances").is_dir() || r.join("Install").is_dir())?;
    Some(CurseForgeInstall {
        exe,
        instances: root.join("Instances"),
        root,
    })
}

/// CurseForge'da Minecraft klasörü değiştirildiyse (Ayarlar › Minecraft › Klasör) o. Ayar
/// `%APPDATA%\CurseForge\…` altındaki JSON'larda `minecraftRoot` benzeri bir anahtardadır; bulunamazsa
/// varsayılan kullanılır.
fn custom_root() -> Option<PathBuf> {
    let dir = PathBuf::from(std::env::var_os("APPDATA")?).join("CurseForge");
    for name in ["settings.json", "storage.json"] {
        let Ok(text) = std::fs::read_to_string(dir.join(name)) else {
            continue;
        };
        let Ok(v) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        if let Some(p) = find_key(&v, "minecraftRoot")
            .or_else(|| find_key(&v, "modsFolder"))
            .and_then(Value::as_str)
            .map(PathBuf::from)
            .filter(|p| p.join("Instances").is_dir())
        {
            return Some(p);
        }
    }
    None
}

fn find_key<'a>(v: &'a Value, key: &str) -> Option<&'a Value> {
    match v {
        Value::Object(m) => m
            .get(key)
            .or_else(|| m.values().find_map(|c| find_key(c, key))),
        Value::Array(a) => a.iter().find_map(|c| find_key(c, key)),
        _ => None,
    }
}

fn running_exe() -> Option<PathBuf> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet),
    );
    sys.processes().values().find_map(|p| {
        (p.name().to_string_lossy().to_ascii_lowercase() == EXE)
            .then(|| p.exe().map(Path::to_path_buf))
            .flatten()
            .filter(|e| e.is_file())
    })
}

fn known_exe() -> Option<PathBuf> {
    let local = PathBuf::from(std::env::var_os("LOCALAPPDATA")?);
    let exe = local
        .join("Programs")
        .join("CurseForge Windows")
        .join("CurseForge.exe");
    exe.is_file().then_some(exe)
}

// ---- Örnek ----

/// Dünyanın örneğinin klasör adı.
pub fn instance_dir(dir: &str) -> String {
    format!("{PREFIX}{dir}")
}

/// Örneğin oyun klasörü (CurseForge'da örneğin kendisi).
pub fn game_dir(install: &CurseForgeInstall, dir: &str) -> PathBuf {
    install.instances.join(instance_dir(dir))
}

/// Örneği hazırlar; kayıt varsa CurseForge'un kendi alanları (süre, bellek, eklentiler) korunur,
/// yalnız ad ve sürümler güncellenir. Dönen: (oyun klasörü, örneğin CurseForge kimliği).
pub fn prepare(
    install: &CurseForgeInstall,
    dir: &str,
    spec: &InstanceSpec,
) -> AppResult<(PathBuf, String)> {
    let folder = instance_dir(dir);
    if !crate::util::is_safe_name(&folder) {
        return Err(AppError::msg(tx!(
            "Geçersiz örnek adı.",
            "Invalid instance name."
        )));
    }
    let game = game_dir(install, dir);
    std::fs::create_dir_all(&game)?;
    let path = game.join(RECORD);
    let old: Option<Value> = std::fs::read(&path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok());
    let record = instance_record(old.clone(), &game, spec, &uuid::Uuid::new_v4().to_string());
    if old.as_ref() != Some(&record) {
        write_atomic(&path, &serde_json::to_vec_pretty(&record)?)?;
    }
    if let Some(png) = &spec.icon_png {
        let icon = game.join("cubby-icon.png");
        if std::fs::read(&icon).ok().as_deref() != Some(png.as_slice()) {
            std::fs::write(&icon, png)?;
        }
    }
    let guid = record
        .get("guid")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    Ok((game, guid))
}

/// `minecraftinstance.json`: eski kayıt üzerine yalnız bizim alanlarımız yazılır.
pub fn instance_record(
    old: Option<Value>,
    game: &Path,
    spec: &InstanceSpec,
    new_guid: &str,
) -> Value {
    let mut v = match old {
        Some(Value::Object(m)) => Value::Object(m),
        _ => blank(new_guid),
    };
    if v.get("guid")
        .and_then(Value::as_str)
        .is_none_or(str::is_empty)
    {
        v["guid"] = json!(new_guid);
    }
    let mut install_path = game.display().to_string();
    if !install_path.ends_with(['\\', '/']) {
        install_path.push(std::path::MAIN_SEPARATOR);
    }
    v["name"] = json!(spec.name);
    v["installPath"] = json!(install_path);
    v["gameVersion"] = json!(spec.mc_version);
    v["gameTypeID"] = json!(GAME_ID);
    v["profileImagePath"] = match &spec.icon_png {
        Some(_) => json!(game.join("cubby-icon.png").display().to_string()),
        None => Value::Null,
    };
    match loader_of(spec.kind, spec.mc_version, spec.loader_version) {
        Some((loader, id)) => {
            // CurseForge eksik alanları (indirme adresi, sürüm JSON'u) kendisi tamamlar; sürüm
            // değişmediyse onun yazdıklarına dokunulmaz.
            let same = v.pointer("/baseModLoader/name").and_then(Value::as_str)
                == loader.get("name").and_then(Value::as_str);
            if !same {
                v["baseModLoader"] = loader;
            }
            v["isVanilla"] = json!(false);
            v["manifest"] = json!({
                "minecraft": {
                    "version": spec.mc_version,
                    "modLoaders": [{ "id": id, "primary": true }],
                },
                "manifestType": "minecraftModpack",
                "manifestVersion": 1,
                "name": spec.name,
                "files": [],
                "overrides": "overrides",
            });
        }
        None => {
            v["baseModLoader"] = Value::Null;
            v["manifest"] = Value::Null;
            v["isVanilla"] = json!(true);
        }
    }
    v
}

/// CurseForge'un mod altyapısı kaydı (`baseModLoader`) ve paket bildirimindeki kimliği.
fn loader_of(kind: LoaderKind, mc: &str, version: Option<&str>) -> Option<(Value, String)> {
    let v = version?;
    let (ty, id, name) = match kind {
        LoaderKind::Fabric => (4, format!("fabric-{v}"), format!("fabric-{v}-{mc}")),
        LoaderKind::Quilt => (5, format!("quilt-{v}"), format!("quilt-{v}-{mc}")),
        LoaderKind::Forge => (1, format!("forge-{v}"), format!("forge-{v}")),
        LoaderKind::NeoForge => (6, format!("neoforge-{v}"), format!("neoforge-{v}")),
        LoaderKind::Vanilla | LoaderKind::Paper => return None,
    };
    Some((
        json!({
            "forgeVersion": v,
            "name": name,
            "type": ty,
            "minecraftVersion": mc,
        }),
        id,
    ))
}

/// Yeni örneğin CurseForge'un kendi oluşturduklarıyla aynı biçimdeki boş kaydı.
fn blank(guid: &str) -> Value {
    let mut v = json!({
        "baseModLoader": null,
        "isUnlocked": true,
        "javaArgsOverride": null,
        "lastPlayed": "0001-01-01T00:00:00",
        "playedCount": 0,
        "timePlayed": 0,
        "manifest": null,
        "fileDate": "0001-01-01T00:00:00",
        "installedModpack": null,
        "projectID": 0,
        "fileID": 0,
        "customAuthor": "Cubby",
        "modpackOverrides": [],
        "isMemoryOverride": false,
        "allocatedMemory": 0,
        "profileImagePath": null,
        "groupId": null,
        "isVanilla": true,
        "guid": guid,
        "gameTypeID": GAME_ID,
        "installPath": "",
        "name": "",
        "cachedScans": [],
        "isValid": true,
        "lastPreviousMatchUpdate": "0001-01-01T00:00:00",
        "lastRefreshAttempt": "0001-01-01T00:00:00",
        "isEnabled": true,
        "gameVersion": "",
        "gameVersionFlavor": null,
        "gameVersionTypeId": null,
    });
    // `json!` tek seferde bu kadar alanı açamıyor (özyineleme sınırı): kalanı ayrıca.
    let rest = json!({
        "preferenceAlternateFile": false,
        "preferenceAutoInstallUpdates": false,
        "preferenceDeleteOrphanedDependencies": false,
        "preferenceDeleteSavedVariables": false,
        "preferenceReleaseType": 1,
        "preferenceModdingFolderPath": null,
        "syncProfile": {
            "PreferenceEnabled": false,
            "PreferenceAutoSync": true,
            "PreferenceAutoDelete": false,
            "PreferenceBackupSavedVariables": false,
            "GameInstanceGuid": "00000000-0000-0000-0000-000000000000",
            "SyncProfileID": 0,
            "SavedVariablesProfile": null,
            "LastSyncDate": "0001-01-01T00:00:00"
        },
        "installDate": crate::util::iso_utc(crate::util::now_ms()),
        "installedAddons": [],
        "installedGamePrerequisites": [],
        "wasNameManuallyChanged": false,
        "wasGameVersionTypeIdManuallyChanged": false
    });
    if let (Value::Object(m), Value::Object(r)) = (&mut v, rest) {
        m.extend(r);
    }
    v
}

/// Silinen dünyanın örneği: Geri Dönüşüm Kutusu'na (oyuncunun o örnekte kayıtları olabilir).
pub fn forget(install: &CurseForgeInstall, dir: &str) {
    let game = game_dir(install, dir);
    if game.join(RECORD).is_file() {
        let _ = trash::delete(&game);
    }
}

/// Örneği CurseForge'un kendi adresiyle başlatır (CurseForge kapalıysa açılır).
pub fn launch(guid: &str) -> bool {
    if guid.is_empty() {
        return false;
    }
    let url = format!("curseforge://launch-game?instanceId={guid}&gameId={GAME_ID}");
    tauri_plugin_opener::open_url(url, None::<&str>).is_ok()
}

fn write_atomic(path: &Path, bytes: &[u8]) -> AppResult<()> {
    let tmp = path.with_extension("cubby-tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(tmp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec<'a>(kind: LoaderKind, loader: Option<&'a str>) -> InstanceSpec<'a> {
        InstanceSpec {
            name: "Ada · Cubby",
            kind,
            mc_version: "26.3",
            loader_version: loader,
            addr: None,
            icon_png: None,
        }
    }

    #[test]
    fn new_record_has_curseforge_shape() {
        let game = Path::new("C:/cf/Instances/cubby-ada");
        let v = instance_record(None, game, &spec(LoaderKind::Fabric, Some("0.19.5")), "g-1");
        assert_eq!(v["guid"], "g-1");
        assert_eq!(v["name"], "Ada · Cubby");
        assert_eq!(v["gameVersion"], "26.3");
        assert_eq!(v["isVanilla"], false);
        assert_eq!(v["baseModLoader"]["type"], 4);
        assert_eq!(v["baseModLoader"]["name"], "fabric-0.19.5-26.3");
        assert_eq!(
            v["manifest"]["minecraft"]["modLoaders"][0]["id"],
            "fabric-0.19.5"
        );
        assert!(v["installPath"].as_str().unwrap().ends_with(['\\', '/']));
        assert_eq!(v["installedAddons"], json!([]));
    }

    #[test]
    fn keeps_curseforge_fields_and_guid() {
        let game = Path::new("C:/cf/Instances/cubby-ada");
        let mut old = instance_record(None, game, &spec(LoaderKind::Fabric, Some("0.19.5")), "g-1");
        old["timePlayed"] = json!(1234);
        old["allocatedMemory"] = json!(8192);
        old["baseModLoader"]["versionJson"] = json!("{...}");
        // Aynı sürüm: CurseForge'un tamamladığı alanlar kalır, kimlik değişmez.
        let v = instance_record(
            Some(old.clone()),
            game,
            &spec(LoaderKind::Fabric, Some("0.19.5")),
            "g-2",
        );
        assert_eq!(v["guid"], "g-1");
        assert_eq!(v["timePlayed"], 1234);
        assert_eq!(v["allocatedMemory"], 8192);
        assert_eq!(v["baseModLoader"]["versionJson"], "{...}");
        // Yeni altyapı sürümü: kayıt yenilenir.
        let v = instance_record(
            Some(old),
            game,
            &spec(LoaderKind::Fabric, Some("0.20.0")),
            "g-2",
        );
        assert_eq!(v["baseModLoader"]["name"], "fabric-0.20.0-26.3");
        assert!(v["baseModLoader"].get("versionJson").is_none());
    }

    /// Bu bilgisayardaki CurseForge'a `cubby-deneme` örneğini yazar (açmak elle: kimliği yazdırır).
    #[test]
    #[ignore]
    fn live_prepare_instance() {
        let install = find(None).expect("CurseForge bulunmalı");
        let (game, guid) = prepare(
            &install,
            "deneme",
            &InstanceSpec {
                name: "Cubby deneme · Cubby",
                kind: LoaderKind::Fabric,
                mc_version: "26.3",
                loader_version: Some("0.19.5"),
                addr: None,
                icon_png: None,
            },
        )
        .unwrap();
        println!("{} {guid}", game.display());
        assert!(game.join(RECORD).is_file());
    }

    #[test]
    fn vanilla_and_other_loaders() {
        let game = Path::new("C:/cf/Instances/cubby-ada");
        let v = instance_record(None, game, &spec(LoaderKind::Vanilla, None), "g");
        assert_eq!(v["isVanilla"], true);
        assert!(v["baseModLoader"].is_null());
        let v = instance_record(None, game, &spec(LoaderKind::NeoForge, Some("21.4.1")), "g");
        assert_eq!(v["baseModLoader"]["type"], 6);
        assert_eq!(v["baseModLoader"]["name"], "neoforge-21.4.1");
    }
}
