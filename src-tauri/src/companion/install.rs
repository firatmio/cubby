//! Oyun içi Cubby: eşlikçi modu oyuncunun Minecraft'ına koymak.
//!
//! - Jar uygulamaya gömülüdür (`build.rs`, `bun run build:companion`); hangi Minecraft sürümü için
//!   derlendiyse yalnız o sürümün dünyalarına eklenir. Jar'sız derlenen Cubby'de özellik kapalıdır.
//! - Mod Fabric API ister: dünyanın listesinde yoksa Modrinth'ten indirilir (sha512 doğrulanır) ve
//!   önbellekte tutulur.
//! - Dosyalar mevcut senkronun (`client::sync`) istenen listesine eklenir; kayıt ve geri alma
//!   (dünya değişince kaldırma, TLauncher'da `_disabled`) bugünkü gibi çalışır.

use std::path::PathBuf;
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::client::Wanted;
use crate::commands::AppState;
use crate::error::{AppError, AppResult};
use crate::hash::{HashAlgo, hash_bytes};
use crate::loaders::LoaderKind;
use crate::settings::SettingsStore;

/// Fabric API'nin Modrinth kimliği.
pub const FABRIC_API: &str = "P7dR8mSH";
/// Fabric API sürümü bu kadar süre önbellekten kullanılır, sonra yenisine bakılır.
const FABRIC_API_TTL: Duration = Duration::from_secs(7 * 24 * 3600);

#[cfg(companion_jar)]
static JAR: Option<&[u8]> = Some(include_bytes!(env!("CUBBY_COMPANION_JAR")));
#[cfg(not(companion_jar))]
static JAR: Option<&[u8]> = None;

#[cfg(companion_jar)]
const JAR_MC: Option<&str> = Some(env!("CUBBY_COMPANION_MC"));
#[cfg(not(companion_jar))]
const JAR_MC: Option<&str> = None;

/// Modun istediği en düşük Fabric yükleyicisi; daha eskisiyle oyun hiç açılmaz.
#[cfg(companion_jar)]
const MIN_LOADER: &str = env!("CUBBY_COMPANION_LOADER");
#[cfg(not(companion_jar))]
const MIN_LOADER: &str = "";

/// Oyuna konacak bir dosya ve önbellekteki kaynağı.
#[derive(Debug, Clone)]
pub struct Extra {
    pub wanted: Wanted,
    pub src: PathBuf,
}

/// Eşlikçi mod bu dünya türüne ve sürüme eklenebilir mi (ayarı saymadan). Saf ve Paper dünyalar
/// için Fabric arka planda kurulur (en yenisi); Fabric dünyada dünyanın yükleyicisi yeterince yeni
/// olmalı. Öteki mod altyapılarında eklenmez.
pub fn supports(kind: LoaderKind, mc: &str, loader: Option<&str>) -> bool {
    let kind_ok = match kind {
        LoaderKind::Vanilla | LoaderKind::Paper => true,
        LoaderKind::Fabric => loader.is_some_and(|v| at_least(v, MIN_LOADER)),
        _ => false,
    };
    JAR.is_some() && JAR_MC == Some(mc) && kind_ok
}

/// Eşlikçi mod neden eklenmiyor.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Skip {
    /// Oyuncu ayardan kapattı (söylenmez, yalnız günlüğe).
    Off,
    /// Dünyanın sürümü ya da mod altyapısı desteklenmiyor.
    Unsupported,
}

/// Eklenebilir mi; değilse nedeni.
pub fn check(
    app: &AppHandle,
    kind: LoaderKind,
    mc: &str,
    loader: Option<&str>,
) -> Result<(), Skip> {
    if !app.state::<SettingsStore>().get().in_game {
        Err(Skip::Off)
    } else if !supports(kind, mc, loader) {
        Err(Skip::Unsupported)
    } else {
        Ok(())
    }
}

/// Oyuncuya söylenecek neden (ayar kapalıysa hiçbir şey).
pub fn skip_text(skip: Skip) -> Option<String> {
    match skip {
        Skip::Off => None,
        Skip::Unsupported => Some(match JAR_MC {
            Some(mc) => crate::tx!(
                "Oyun içi Cubby bu dünyada yok: şimdilik yalnız Minecraft {} dünyalarında (saf, Paper ya da Fabric) çalışıyor.",
                "In-game Cubby isn't in this world: for now it only works in Minecraft {} worlds (vanilla, Paper or Fabric).",
                mc
            ),
            None => crate::tx!(
                "Oyun içi Cubby bu sürümde yok.",
                "In-game Cubby isn't included in this build."
            ),
        }),
    }
}

/// Günlükteki kısa neden.
pub fn skip_reason(skip: Skip) -> &'static str {
    match skip {
        Skip::Off => "ayar kapalı",
        Skip::Unsupported => "dünya desteklenmiyor",
    }
}

/// Ayar açık ve dünya uygun.
pub fn wants(app: &AppHandle, kind: LoaderKind, mc: &str, loader: Option<&str>) -> bool {
    supports(kind, mc, loader) && app.state::<SettingsStore>().get().in_game
}

/// `0.20.1` ≥ `0.20.0` gibi; sayı olmayan ekler (`+build`, `-beta`) sayılmaz.
fn at_least(version: &str, min: &str) -> bool {
    let parts = |v: &str| -> Vec<u64> {
        v.split(['+', '-'])
            .next()
            .unwrap_or_default()
            .split('.')
            .map(|p| p.parse().unwrap_or(0))
            .collect()
    };
    let (a, b) = (parts(version), parts(min));
    for i in 0..a.len().max(b.len()) {
        let (x, y) = (
            a.get(i).copied().unwrap_or(0),
            b.get(i).copied().unwrap_or(0),
        );
        if x != y {
            return x > y;
        }
    }
    true
}

/// Dosya Fabric API mi (Modrinth kimliğiyle ya da adıyla).
pub fn is_fabric_api(file: &str, project_id: Option<&str>) -> bool {
    project_id == Some(FABRIC_API) || file.to_ascii_lowercase().starts_with("fabric-api")
}

fn jar_name(mc: &str) -> String {
    format!("cubby-companion-{mc}.jar")
}

fn cache_dir(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = app.path().app_data_dir()?.join("cache").join("companion");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// Saf/Paper dünyada kurulacak Fabric yükleyicisinin sürümü (önerilen, yoksa en yeni kararlı).
pub async fn fabric_loader(app: &AppHandle, mc: &str) -> AppResult<String> {
    let list = app
        .state::<AppState>()
        .loaders
        .list_loader_versions(LoaderKind::Fabric, mc)
        .await?;
    list.recommended
        .or_else(|| {
            list.versions
                .iter()
                .find(|v| v.stable)
                .map(|v| v.version.clone())
        })
        .ok_or_else(|| {
            AppError::msg(tx!(
                "Bu Minecraft sürümü için Fabric yok.",
                "There's no Fabric for this Minecraft version."
            ))
        })
}

/// Oyuna eklenecek dosyalar: eşlikçi mod ve (`has_fabric_api` değilse) Fabric API.
pub async fn files(app: &AppHandle, mc: &str, has_fabric_api: bool) -> AppResult<Vec<Extra>> {
    let jar = JAR.ok_or_else(|| AppError::msg("companion: jar yok"))?;
    let dir = cache_dir(app)?;
    let name = jar_name(mc);
    let path = dir.join(&name);
    let sha1 = hash_bytes(HashAlgo::Sha1, jar);
    let current = std::fs::read(&path)
        .ok()
        .map(|b| hash_bytes(HashAlgo::Sha1, &b));
    if current.as_deref() != Some(sha1.as_str()) {
        crate::client::write_atomic(&path, jar)?;
    }
    let mut out = vec![Extra {
        wanted: Wanted { file: name, sha1 },
        src: path,
    }];
    if !has_fabric_api {
        out.push(fabric_api(app, &dir, mc).await?);
    }
    Ok(out)
}

/// Önbellekteki Fabric API'nin kaydı.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Cached {
    file: String,
    sha1: String,
}

async fn fabric_api(app: &AppHandle, dir: &std::path::Path, mc: &str) -> AppResult<Extra> {
    let meta = dir.join(format!("fabric-api-{mc}.json"));
    let cached: Option<Cached> = std::fs::read(&meta)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .filter(|c: &Cached| {
            std::fs::read(dir.join(&c.file))
                .map(|b| hash_bytes(HashAlgo::Sha1, &b) == c.sha1)
                .unwrap_or(false)
        });
    let fresh = std::fs::metadata(&meta)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| SystemTime::now().duration_since(t).ok())
        .is_some_and(|age| age < FABRIC_API_TTL);
    let extra = |c: &Cached| Extra {
        wanted: Wanted {
            file: c.file.clone(),
            sha1: c.sha1.clone(),
        },
        src: dir.join(&c.file),
    };
    if let Some(c) = &cached
        && fresh
    {
        return Ok(extra(c));
    }
    match download_fabric_api(app, dir, mc).await {
        Ok(c) => {
            crate::client::write_atomic(&meta, &serde_json::to_vec_pretty(&c)?)?;
            Ok(extra(&c))
        }
        // İnternet yoksa eskisi de olur.
        Err(e) => cached.map(|c| extra(&c)).ok_or(e),
    }
}

async fn download_fabric_api(
    app: &AppHandle,
    dir: &std::path::Path,
    mc: &str,
) -> AppResult<Cached> {
    let http = app.state::<AppState>().http.clone();
    let api = crate::modrinth::Modrinth::new(&http);
    let versions = api
        .project_versions_for(FABRIC_API, &["fabric"], mc)
        .await?;
    let version = versions
        .iter()
        .min_by_key(|v| v.version_type)
        .ok_or_else(|| {
            AppError::msg(tx!(
                "Bu Minecraft sürümü için Fabric API yok.",
                "There's no Fabric API for this Minecraft version."
            ))
        })?;
    let file = version
        .files
        .iter()
        .find(|f| f.primary)
        .or_else(|| version.files.first())
        .ok_or_else(|| AppError::msg("Fabric API: dosya yok"))?;
    let name = crate::mods::sanitize_filename(&file.filename)
        .ok_or_else(|| AppError::msg("Fabric API: güvenli olmayan dosya adı"))?;
    let bytes = http
        .get(&file.url)
        .timeout(Duration::from_secs(120))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| {
            AppError::msg(tx!(
                "Fabric API indirilemedi: {e}",
                "Couldn't download Fabric API: {e}"
            ))
        })?
        .bytes()
        .await
        .map_err(|e| {
            AppError::msg(tx!(
                "Fabric API indirilemedi: {e}",
                "Couldn't download Fabric API: {e}"
            ))
        })?;
    if hash_bytes(HashAlgo::Sha512, &bytes) != file.hashes.sha512 {
        return Err(AppError::msg(tx!(
            "Fabric API doğrulanamadı (hash tutmadı).",
            "Couldn't verify Fabric API (hash mismatch)."
        )));
    }
    crate::client::write_atomic(&dir.join(&name), &bytes)?;
    Ok(Cached {
        file: name,
        sha1: hash_bytes(HashAlgo::Sha1, &bytes),
    })
}

/// İstenen listeye eşlikçi dosyalarını ekler (aynısı zaten varsa eklemez).
pub fn add(wanted: &mut Vec<Wanted>, extras: &[Extra]) {
    for e in extras {
        if !wanted.iter().any(|w| w.sha1 == e.wanted.sha1) {
            wanted.push(e.wanted.clone());
        }
    }
}

/// Senkronun kopyalayacağı yer: eşlikçi dosyalarından biriyse önbellekteki kaynağı.
pub fn source(extras: &[Extra], sha1: &str) -> Option<PathBuf> {
    extras
        .iter()
        .find(|e| e.wanted.sha1 == sha1)
        .map(|e| e.src.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_fabric_api() {
        assert!(is_fabric_api("fabric-api-0.169.3+26.4.jar", None));
        assert!(is_fabric_api("whatever.jar", Some(FABRIC_API)));
        assert!(!is_fabric_api("sodium-fabric.jar", Some("AANobbMI")));
    }

    #[test]
    fn only_vanilla_paper_and_new_enough_fabric() {
        let Some(mc) = JAR_MC else {
            // Jar'sız derlemede hiçbir dünyaya eklenmez.
            assert!(!supports(LoaderKind::Vanilla, "26.4", None));
            return;
        };
        assert!(supports(LoaderKind::Vanilla, mc, None));
        assert!(supports(LoaderKind::Paper, mc, None));
        assert!(supports(LoaderKind::Fabric, mc, Some(MIN_LOADER)));
        assert!(!supports(LoaderKind::Fabric, mc, Some("0.1.0")));
        assert!(!supports(LoaderKind::Fabric, mc, None));
        assert!(!supports(LoaderKind::NeoForge, mc, Some("1.0")));
        assert!(!supports(LoaderKind::Quilt, mc, Some("1.0")));
        assert!(!supports(LoaderKind::Vanilla, "1.0", None));
    }

    #[test]
    fn compares_loader_versions() {
        assert!(at_least("0.20.1", "0.20.1"));
        assert!(at_least("0.20.2", "0.20.1"));
        assert!(at_least("0.21", "0.20.1"));
        assert!(at_least("0.20.1+build.3", "0.20.1"));
        assert!(!at_least("0.19.9", "0.20.1"));
        assert!(!at_least("0.20.0", "0.20.1"));
    }

    #[test]
    fn adds_without_duplicates() {
        let e = Extra {
            wanted: Wanted {
                file: "a.jar".into(),
                sha1: "1".into(),
            },
            src: PathBuf::from("x/a.jar"),
        };
        let mut w = vec![Wanted {
            file: "a-other-name.jar".into(),
            sha1: "1".into(),
        }];
        add(&mut w, std::slice::from_ref(&e));
        assert_eq!(w.len(), 1);
        assert_eq!(source(&[e], "1"), Some(PathBuf::from("x/a.jar")));
    }
}
