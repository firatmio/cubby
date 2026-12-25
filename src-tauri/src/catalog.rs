//! Mağaza kataloğu ağdan: site `/catalog.json`'da kozmetikleri ve etkinlikleri yayınlar
//! (`web/lib/catalog.ts`). Burada indirilir, uygulama verisine yazılır ve arayüze verilir; yeni
//! eşyanın görselleri de indirilip `media://cosmetic/...` ile sunulur. Böylece yeni kozmetik ya da
//! etkinlik için uygulama sürümü gerekmez.
//!
//! Alanların asıl denetimi arayüzde (`parseCatalog`); burada boyut sınırları, görsel yolları ve
//! görsellerin kendisi denetlenir: PNG gerçekten PNG ve doğru boyutta olmalı.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::Value;
use tauri::http::Response;
use tauri::{AppHandle, Emitter, Manager};

use crate::commands::AppState;
use crate::consts::JOIN_WEB;
use crate::error::{AppError, AppResult};

pub const EVENT_CHANGED: &str = "catalog://changed";
const FIRST_CHECK: Duration = Duration::from_secs(8);
const INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);
const RETRY: Duration = Duration::from_secs(15 * 60);
const MAX_CATALOG: usize = 512 * 1024;
const MAX_ART: usize = 256 * 1024;
const MAX_ARTS: usize = 400;
const DIR: &str = "catalog";
const CATALOG_FILE: &str = "catalog.json";
const ETAGS_FILE: &str = "etags.json";

/// Katalog adresinin kökü. Yalnız hata ayıklama derlemesinde `CUBBY_CATALOG_URL` ile (ör. önizleme
/// dağıtımı) değiştirilebilir.
fn base() -> String {
    #[cfg(debug_assertions)]
    if let Ok(url) = std::env::var("CUBBY_CATALOG_URL") {
        return url.trim_end_matches('/').to_string();
    }
    JOIN_WEB.to_string()
}

fn root(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join(DIR))
}

/// Görsel türü: klasör, uzantı ve beklenen boyut (SVG'de boyut yok).
type Kind = (&'static str, &'static str, Option<(u32, u32)>);

fn kind(dir: &str) -> Option<Kind> {
    match dir {
        "skins" => Some(("skins", "png", Some((64, 64)))),
        "capes" => Some(("capes", "png", Some((64, 32)))),
        "frames" => Some(("frames", "svg", None)),
        _ => None,
    }
}

/// `skins/ad.png` biçimindeki göreli yol (baştaki `/` olsun olmasın): klasör ve dosya adı.
/// Yalnız `[a-z0-9-]` adlar ve klasörün kendi uzantısı; `..`, `/`, `%` geçemez.
pub fn art_rel(path: &str) -> Option<(&'static str, String)> {
    let (dir, file) = path.trim_start_matches('/').split_once('/')?;
    let (dir, ext, _) = kind(dir)?;
    let stem = file.strip_suffix(ext)?.strip_suffix('.')?;
    let ok = !stem.is_empty()
        && stem.len() <= 40
        && stem
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    ok.then(|| (dir, file.to_string()))
}

/// İndirilen görsel kabul edilir mi: PNG gerçekten PNG ve doğru boyutta; SVG metin ve `<svg` içerir.
fn valid_art(dir: &str, bytes: &[u8]) -> bool {
    if bytes.is_empty() || bytes.len() > MAX_ART {
        return false;
    }
    match kind(dir) {
        Some((_, "png", Some((w, h)))) => {
            image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
                .map(|img| img.width() == w && img.height() == h)
                .unwrap_or(false)
        }
        Some((_, "svg", _)) => std::str::from_utf8(bytes)
            .map(|s| s.contains("<svg"))
            .unwrap_or(false),
        _ => false,
    }
}

/// Katalogdaki görsel yolları (geçersizler atlanır, tekrarsız, en çok `MAX_ARTS`).
fn art_paths(catalog: &Value) -> Vec<(&'static str, String)> {
    let mut out: Vec<(&'static str, String)> = catalog
        .get("items")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|it| it.get("art").and_then(Value::as_str))
        .filter_map(art_rel)
        .collect();
    out.sort();
    out.dedup();
    out.truncate(MAX_ARTS);
    out
}

/// Sitenin verdiği katalog kabul edilir mi: boyut sınırı içinde, `v: 1` ve `items` dizisi.
fn parse_catalog(bytes: &[u8]) -> Option<Value> {
    if bytes.len() > MAX_CATALOG {
        return None;
    }
    let v: Value = serde_json::from_slice(bytes).ok()?;
    (v.get("v").and_then(Value::as_u64) == Some(1) && v.get("items").is_some_and(Value::is_array))
        .then_some(v)
}

fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path)
}

/// Gövdeyi en çok `max` bayt okur; fazlası hata.
async fn body(res: reqwest::Response, max: usize) -> AppResult<Vec<u8>> {
    if res.content_length().is_some_and(|n| n as usize > max) {
        return Err(AppError::msg("çok büyük"));
    }
    let bytes = res.bytes().await?;
    if bytes.len() > max {
        return Err(AppError::msg("çok büyük"));
    }
    Ok(bytes.to_vec())
}

/// Kataloğu ve görselleri günceller; bir şey değiştiyse true.
async fn refresh(app: &AppHandle) -> AppResult<bool> {
    let root = root(app).ok_or_else(|| AppError::msg("uygulama klasörü yok"))?;
    let http = app.state::<AppState>().http.clone();
    let base = base();

    let res = http
        .get(format!("{base}/catalog.json"))
        .timeout(Duration::from_secs(20))
        .send()
        .await?
        .error_for_status()?;
    let bytes = body(res, MAX_CATALOG).await?;
    let catalog = parse_catalog(&bytes).ok_or_else(|| AppError::msg("katalog geçersiz"))?;
    let file = root.join(CATALOG_FILE);
    let mut changed = std::fs::read(&file).ok().as_deref() != Some(bytes.as_slice());
    if changed {
        write_atomic(&file, &bytes)?;
    }

    // Görseller: aynı adla yenilenen çizim de gelsin diye ETag ile sorulur (değişmediyse 304).
    let etags_file = root.join(ETAGS_FILE);
    let mut etags: BTreeMap<String, String> = std::fs::read(&etags_file)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    for (dir, name) in art_paths(&catalog) {
        let rel = format!("{dir}/{name}");
        let path = root.join("art").join(dir).join(&name);
        let mut req = http
            .get(format!("{base}/{rel}"))
            .timeout(Duration::from_secs(20));
        if let (Some(tag), true) = (etags.get(&rel), path.exists()) {
            req = req.header("If-None-Match", tag);
        }
        let Ok(res) = req.send().await else { continue };
        if res.status() == reqwest::StatusCode::NOT_MODIFIED || !res.status().is_success() {
            continue;
        }
        let tag = res
            .headers()
            .get("etag")
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        let Ok(bytes) = body(res, MAX_ART).await else {
            continue;
        };
        if !valid_art(dir, &bytes) {
            background!("katalog görseli reddedildi: {rel}");
            continue;
        }
        if std::fs::read(&path).ok().as_deref() != Some(bytes.as_slice()) {
            write_atomic(&path, &bytes)?;
            changed = true;
        }
        match tag {
            Some(t) => etags.insert(rel, t),
            None => etags.remove(&rel),
        };
    }
    write_atomic(&etags_file, &serde_json::to_vec(&etags)?)?;
    Ok(changed)
}

/// Açılıştan kısa süre sonra ve 6 saatte bir (başarısızsa 15 dakikada bir) katalog güncellenir.
pub fn install(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_CHECK).await;
        loop {
            let wait = match refresh(&app).await {
                Ok(changed) => {
                    if changed {
                        let _ = app.emit(EVENT_CHANGED, ());
                    }
                    INTERVAL
                }
                Err(e) => {
                    background!("katalog güncellenemedi: {e}");
                    RETRY
                }
            };
            tokio::time::sleep(wait).await;
        }
    });
}

/// Son indirilen katalog (yoksa null): arayüz denetleyip gömülü kataloğun üstüne koyar.
#[tauri::command]
pub fn catalog_get(app: AppHandle) -> Option<Value> {
    let bytes = std::fs::read(root(&app)?.join(CATALOG_FILE)).ok()?;
    parse_catalog(&bytes)
}

/// `media://…/cosmetic/<skins|capes|frames>/<ad>`: indirilmiş görsel. Tuval okuyabilsin diye CORS
/// açık; aynı adla yenilenebildiği için önbellek her seferinde sorar.
pub fn respond(app: &AppHandle, rel: &str) -> Option<Response<Vec<u8>>> {
    let (dir, name) = art_rel(rel)?;
    let bytes = std::fs::read(root(app)?.join("art").join(dir).join(&name)).ok()?;
    let mime = if name.ends_with(".svg") {
        "image/svg+xml"
    } else {
        "image/png"
    };
    Response::builder()
        .header("Content-Type", mime)
        .header("Access-Control-Allow-Origin", "*")
        .header("Cache-Control", "no-cache")
        // SVG doğrudan açılsa bile betik çalışmasın.
        .header(
            "Content-Security-Policy",
            "default-src 'none'; style-src 'unsafe-inline'",
        )
        .body(bytes)
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn art_paths_are_strict() {
        assert_eq!(
            art_rel("/capes/forest.png"),
            Some(("capes", "forest.png".into()))
        );
        assert_eq!(
            art_rel("frames/x-1.svg"),
            Some(("frames", "x-1.svg".into()))
        );
        for bad in [
            "/capes/../x.png",
            "/capes/a/b.png",
            "/capes/Forest.png",
            "/capes/x.svg",
            "/frames/x.png",
            "/skins/.png",
            "/skins/a%2e.png",
            "/etc/passwd",
            "/capes/x.png.exe",
        ] {
            assert_eq!(art_rel(bad), None, "{bad}");
        }
    }

    fn png(w: u32, h: u32) -> Vec<u8> {
        let mut out = std::io::Cursor::new(Vec::new());
        image::RgbaImage::new(w, h)
            .write_to(&mut out, image::ImageFormat::Png)
            .unwrap();
        out.into_inner()
    }

    #[test]
    fn art_must_be_real_and_sized() {
        assert!(valid_art("capes", &png(64, 32)));
        assert!(!valid_art("capes", &png(64, 64)));
        assert!(valid_art("skins", &png(64, 64)));
        assert!(!valid_art("skins", b"<svg></svg>"));
        assert!(valid_art("frames", b"<svg viewBox='0 0 1 1'></svg>"));
        assert!(!valid_art("frames", &png(64, 64)));
        assert!(!valid_art("capes", &vec![0; MAX_ART + 1]));
    }

    #[test]
    fn catalog_needs_version_and_items() {
        assert!(parse_catalog(br#"{"v":1,"items":[],"events":[]}"#).is_some());
        assert!(parse_catalog(br#"{"v":2,"items":[]}"#).is_none());
        assert!(parse_catalog(br#"{"v":1}"#).is_none());
        assert!(parse_catalog(b"not json").is_none());
        let big = format!(
            r#"{{"v":1,"items":[],"pad":"{}"}}"#,
            "x".repeat(MAX_CATALOG)
        );
        assert!(parse_catalog(big.as_bytes()).is_none());
    }

    #[test]
    fn collects_unique_valid_art() {
        let v: Value = serde_json::from_str(
            r#"{"v":1,"items":[{"art":"/capes/a.png"},{"art":"/capes/a.png"},{"art":"/capes/../b.png"},{"slot":"title"}]}"#,
        )
        .unwrap();
        assert_eq!(art_paths(&v), vec![("capes", "a.png".to_string())]);
    }
}
