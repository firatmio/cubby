//! Modrinth App: her dünyanın kendi örneği (profili) olur. Modrinth App örnek kayıtlarını kendi
//! veritabanında tutar (biçimi sık değişir); bu yüzden örneği Cubby oluşturmaz, Modrinth App'in kendi
//! paket içe alma yoluyla oluşturulur:
//!
//! 1. Örnek henüz yokken modlar ve sunucu listesi Cubby'deki hazırlık klasörüne yazılır.
//! 2. "Oyna"da bir `.mrpack` yapılır ve Modrinth App'e verilir (dosya ilişkilendirmesi; açıksa
//!    çalışan uygulamaya iletilir). Pakette yalnız dünyanın işaret dosyası (`cubby-world.txt`) ve sunucu
//!    listesi vardır: Modrinth'te yayınlanmamış dosya (ör. oyun içi Cubby) olsa Modrinth App korkutucu
//!    bir "bilinmeyen dosya" uyarısı gösterir.
//! 3. Modrinth App kurmaya başlayınca örnek klasörü (`profiles/<ad>`) işaretinden bulunur ve hazırlık
//!    klasöründekiler (modlar) oraya kopyalanır; kurulum bitip oyuncu "Oyna"ya basmadan yetişir.
//!    Sonraki eşitlemeler doğrudan oraya yazılır, "Oyna" Modrinth App'i öne getirir.

use std::io::Write;
use std::path::{Path, PathBuf};

use serde_json::json;

use super::prism::InstanceSpec;
use crate::error::{AppError, AppResult};
use crate::loaders::LoaderKind;

const EXE: &str = "modrinth app.exe";
const MARK: &str = "cubby-world.txt";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModrinthInstall {
    pub exe: Option<PathBuf>,
    /// `%APPDATA%\ModrinthApp`
    pub data_dir: PathBuf,
    /// Örnek kurulana kadar dünyaların hazırlık klasörleri (Cubby'nin verisinde).
    pub staging: PathBuf,
}

/// Modrinth App'i bulur: exe ya da veri klasörü (`%APPDATA%\ModrinthApp`).
pub fn find(exe_override: Option<&Path>, staging: PathBuf) -> Option<ModrinthInstall> {
    let exe = exe_override
        .filter(|p| p.is_file())
        .map(Path::to_path_buf)
        .or_else(running_exe)
        .or_else(registry_exe)
        .or_else(known_exe);
    let data_dir = PathBuf::from(std::env::var_os("APPDATA")?).join("ModrinthApp");
    (exe.is_some() || data_dir.is_dir()).then_some(ModrinthInstall {
        exe,
        data_dir,
        staging,
    })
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

#[cfg(windows)]
fn registry_exe() -> Option<PathBuf> {
    use winreg::RegKey;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
    const UNINSTALL: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";
    for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        let Ok(root) = RegKey::predef(hive).open_subkey_with_flags(UNINSTALL, KEY_READ) else {
            continue;
        };
        for key in root.enum_keys().flatten() {
            if !key.to_ascii_lowercase().contains("modrinth") {
                continue;
            }
            let Ok(k) = root.open_subkey_with_flags(&key, KEY_READ) else {
                continue;
            };
            let dir: String = k.get_value("InstallLocation").unwrap_or_default();
            let exe = PathBuf::from(dir.trim_matches('"')).join("Modrinth App.exe");
            if exe.is_file() {
                return Some(exe);
            }
        }
    }
    None
}

#[cfg(not(windows))]
fn registry_exe() -> Option<PathBuf> {
    None
}

fn known_exe() -> Option<PathBuf> {
    let env = |v: &str| std::env::var_os(v).map(PathBuf::from);
    [env("LOCALAPPDATA"), env("ProgramFiles")]
        .into_iter()
        .flatten()
        .map(|d| d.join("Modrinth App").join("Modrinth App.exe"))
        .find(|e| e.is_file())
}

// ---- Örnek ----

fn profiles(install: &ModrinthInstall) -> PathBuf {
    install.data_dir.join("profiles")
}

/// Modrinth App'in kurduğu örnek (işaret dosyasında bu dünyanın klasör adı yazan).
pub fn installed(install: &ModrinthInstall, dir: &str) -> Option<PathBuf> {
    std::fs::read_dir(profiles(install))
        .ok()?
        .flatten()
        .map(|e| e.path())
        .find(|p| std::fs::read_to_string(p.join(MARK)).is_ok_and(|t| t.trim() == dir))
}

/// Oyun klasörü: kurulu örnek, yoksa hazırlık klasörü.
pub fn game_dir(install: &ModrinthInstall, dir: &str) -> PathBuf {
    installed(install, dir).unwrap_or_else(|| install.staging.join(dir))
}

/// Örneği (ya da hazırlık klasörünü) hazırlar. Dönen: (oyun klasörü, dünyanın klasör adı).
pub fn prepare(
    install: &ModrinthInstall,
    dir: &str,
    spec: &InstanceSpec,
) -> AppResult<(PathBuf, String)> {
    if !crate::util::is_safe_name(dir) {
        return Err(AppError::msg(tx!(
            "Geçersiz örnek adı.",
            "Invalid instance name."
        )));
    }
    let game = game_dir(install, dir);
    std::fs::create_dir_all(&game)?;
    if std::fs::read_to_string(game.join(MARK)).ok().as_deref() != Some(dir) {
        std::fs::write(game.join(MARK), dir)?;
    }
    // Paketin ne olacağı (sürüm, altyapı, ad) hazırlık klasöründe durur.
    let index = index(spec);
    let path = install.staging.join(format!("{dir}.index.json"));
    std::fs::create_dir_all(&install.staging)?;
    let bytes = serde_json::to_vec_pretty(&index)?;
    if std::fs::read(&path).ok().as_deref() != Some(bytes.as_slice()) {
        std::fs::write(&path, bytes)?;
    }
    Ok((game, dir.to_string()))
}

/// `modrinth.index.json`: dosyaların hepsi `overrides/` içinde, indirilecek dosya yok.
pub fn index(spec: &InstanceSpec) -> serde_json::Value {
    let mut deps = serde_json::Map::new();
    deps.insert("minecraft".into(), json!(spec.mc_version));
    let key = match spec.kind {
        LoaderKind::Fabric => Some("fabric-loader"),
        LoaderKind::Quilt => Some("quilt-loader"),
        LoaderKind::Forge => Some("forge"),
        LoaderKind::NeoForge => Some("neoforge"),
        LoaderKind::Vanilla | LoaderKind::Paper => None,
    };
    if let (Some(k), Some(v)) = (key, spec.loader_version) {
        deps.insert(k.into(), json!(v));
    }
    json!({
        "formatVersion": 1,
        "game": "minecraft",
        "versionId": "cubby",
        "name": spec.name,
        "summary": "Cubby",
        "files": [],
        "dependencies": deps,
    })
}

/// Pakete giren dosyalar: modlar ve diğer oyun dosyaları örnek kurulunca kopyalanır.
const IN_PACK: &[&str] = &[MARK, "servers.dat"];

/// Hazırlık klasöründen `.mrpack` (işaret ve sunucu listesi `overrides/` altında).
pub fn build_pack(install: &ModrinthInstall, dir: &str) -> AppResult<PathBuf> {
    let src = install.staging.join(dir);
    let index = std::fs::read(install.staging.join(format!("{dir}.index.json")))?;
    let out = install.staging.join(format!("{dir}.mrpack"));
    let file = std::fs::File::create(&out)?;
    let mut zip = zip::ZipWriter::new(file);
    let opts = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    zip.start_file("modrinth.index.json", opts)
        .map_err(|e| AppError::msg(e.to_string()))?;
    zip.write_all(&index)?;
    for name in IN_PACK {
        let Ok(bytes) = std::fs::read(src.join(name)) else {
            continue;
        };
        zip.start_file(format!("overrides/{name}"), opts)
            .map_err(|e| AppError::msg(e.to_string()))?;
        zip.write_all(&bytes)?;
    }
    zip.finish().map_err(|e| AppError::msg(e.to_string()))?;
    Ok(out)
}

/// Kurulu örnekte Modrinth App öne getirilir; değilse paket Modrinth App'e verilir (içe alma) ve
/// örnek klasörü belirince hazırlık klasöründekiler oraya taşınır. Dönen: açılabildi mi.
pub fn launch(install: &ModrinthInstall, dir: &str) -> bool {
    let Some(exe) = &install.exe else {
        return false;
    };
    let mut cmd = std::process::Command::new(exe);
    let fresh = installed(install, dir).is_none();
    if fresh {
        match build_pack(install, dir) {
            Ok(pack) => {
                cmd.arg(pack);
            }
            Err(e) => {
                background!("Modrinth App paketi yapılamadı: {e}");
                return false;
            }
        }
    }
    let opened = cmd
        .current_dir(exe.parent().unwrap_or(Path::new(".")))
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .is_ok();
    if opened && fresh {
        let (install, dir) = (install.clone(), dir.to_string());
        std::thread::spawn(move || hand_over_when_installed(&install, &dir));
    }
    opened
}

/// Oyuncu içe almayı onaylayıp Modrinth App örneği kurmaya başlayınca (en çok 30 dk beklenir)
/// hazırlık klasöründekiler örneğe kopyalanır.
fn hand_over_when_installed(install: &ModrinthInstall, dir: &str) {
    for _ in 0..30 * 60 {
        if let Some(profile) = installed(install, dir) {
            // Klasör yeni açıldıysa Modrinth App paketi açarken yazmaya devam ediyor olabilir.
            std::thread::sleep(std::time::Duration::from_secs(1));
            if let Err(e) = hand_over(install, dir, &profile) {
                background!("Modrinth App örneğine kopyalanamadı: {e}");
            }
            return;
        }
        std::thread::sleep(std::time::Duration::from_secs(1));
    }
}

/// Hazırlık klasörünün içeriğini kurulu örneğe kopyalar (aynı adlıların üzerine yazar).
pub fn hand_over(install: &ModrinthInstall, dir: &str, profile: &Path) -> AppResult<()> {
    let src = install.staging.join(dir);
    let mut stack = vec![src.clone()];
    while let Some(d) = stack.pop() {
        for e in std::fs::read_dir(&d)?.flatten() {
            let p = e.path();
            let rel = p
                .strip_prefix(&src)
                .map_err(|e| AppError::msg(e.to_string()))?;
            let to = profile.join(rel);
            if p.is_dir() {
                std::fs::create_dir_all(&to)?;
                stack.push(p);
            } else {
                std::fs::copy(&p, &to)?;
            }
        }
    }
    Ok(())
}

/// Dünya silindi: hazırlık klasörü ve paket kaldırılır; Modrinth App'teki örnek oyuncunundur, kalır.
pub fn forget(install: &ModrinthInstall, dir: &str) {
    let _ = std::fs::remove_dir_all(install.staging.join(dir));
    let _ = std::fs::remove_file(install.staging.join(format!("{dir}.index.json")));
    let _ = std::fs::remove_file(install.staging.join(format!("{dir}.mrpack")));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    fn install() -> (ModrinthInstall, PathBuf) {
        let base = std::env::temp_dir().join(format!("cubby-mra-{}", uuid::Uuid::new_v4()));
        (
            ModrinthInstall {
                exe: None,
                data_dir: base.join("ModrinthApp"),
                staging: base.join("staging"),
            },
            base,
        )
    }

    fn spec() -> InstanceSpec<'static> {
        InstanceSpec {
            name: "Ada · Cubby",
            kind: LoaderKind::Fabric,
            mc_version: "26.3",
            loader_version: Some("0.19.5"),
            addr: None,
            icon_png: None,
        }
    }

    #[test]
    fn pack_has_index_and_overrides() {
        let (i, base) = install();
        let (game, id) = prepare(&i, "ada-1234", &spec()).unwrap();
        assert_eq!(id, "ada-1234");
        assert_eq!(game, i.staging.join("ada-1234"));
        std::fs::create_dir_all(game.join("mods")).unwrap();
        std::fs::write(game.join("mods").join("a.jar"), b"jar").unwrap();
        std::fs::write(game.join("servers.dat"), b"nbt").unwrap();

        let pack = build_pack(&i, "ada-1234").unwrap();
        let mut zip = zip::ZipArchive::new(std::fs::File::open(pack).unwrap()).unwrap();
        let mut text = String::new();
        zip.by_name("modrinth.index.json")
            .unwrap()
            .read_to_string(&mut text)
            .unwrap();
        let v: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(v["formatVersion"], 1);
        assert_eq!(v["dependencies"]["minecraft"], "26.3");
        assert_eq!(v["dependencies"]["fabric-loader"], "0.19.5");
        assert_eq!(v["name"], "Ada · Cubby");
        for f in ["overrides/servers.dat", "overrides/cubby-world.txt"] {
            assert!(zip.by_name(f).is_ok(), "{f} pakette olmalı");
        }
        // Modlar pakete girmez (Modrinth App "bilinmeyen dosya" uyarısı); kurulunca kopyalanır.
        assert!(zip.by_name("overrides/mods/a.jar").is_err());
        let profile = i.data_dir.join("profiles").join("ada-1234");
        std::fs::create_dir_all(&profile).unwrap();
        std::fs::write(profile.join(MARK), "ada-1234").unwrap();
        hand_over(&i, "ada-1234", &profile).unwrap();
        assert_eq!(
            std::fs::read(profile.join("mods").join("a.jar")).unwrap(),
            b"jar"
        );
        assert_eq!(installed(&i, "ada-1234"), Some(profile));
        let _ = std::fs::remove_dir_all(base);
    }

    /// Bu bilgisayardaki Modrinth App'e "deneme" dünyasını verir (Cubby'nin eşlikçi moduyla).
    #[test]
    #[ignore]
    fn live_hand_pack() {
        let staging = std::env::temp_dir().join("cubby-mra-live");
        let i = find(None, staging).expect("Modrinth App bulunmalı");
        let (game, id) = prepare(
            &i,
            "deneme2",
            &InstanceSpec {
                name: "Cubby deneme 2 · Cubby",
                kind: LoaderKind::Fabric,
                mc_version: "26.3",
                loader_version: Some("0.19.5"),
                addr: None,
                icon_png: None,
            },
        )
        .unwrap();
        std::fs::create_dir_all(game.join("mods")).unwrap();
        std::fs::copy(
            concat!(env!("CARGO_MANIFEST_DIR"), "/resources/companion/cubby.jar"),
            game.join("mods").join("cubby.jar"),
        )
        .unwrap();
        println!("{} kurulu={:?}", game.display(), installed(&i, &id));
        assert!(launch(&i, &id));
        // Oyuncu içe almayı onaylayınca modlar örneğe geçer (test bunu en çok 2 dk bekler).
        for _ in 0..120 {
            if let Some(p) = installed(&i, &id)
                && p.join("mods").join("cubby.jar").is_file()
            {
                println!("örneğe geçti: {}", p.display());
                return;
            }
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
        panic!("örnek kurulmadı ya da modlar geçmedi");
    }

    #[test]
    fn installed_profile_found_by_mark() {
        let (i, base) = install();
        assert_eq!(game_dir(&i, "ada-1234"), i.staging.join("ada-1234"));
        // Modrinth App paketi kendi adıyla kurdu (işaret dosyası overrides'tan geldi).
        let profile = i.data_dir.join("profiles").join("Ada · Cubby");
        std::fs::create_dir_all(&profile).unwrap();
        std::fs::write(profile.join(MARK), "ada-1234").unwrap();
        assert_eq!(game_dir(&i, "ada-1234"), profile);
        let (game, _) = prepare(&i, "ada-1234", &spec()).unwrap();
        assert_eq!(game, profile);
        assert_eq!(game_dir(&i, "baska-1"), i.staging.join("baska-1"));
        let _ = std::fs::remove_dir_all(base);
    }
}
