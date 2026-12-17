//! Cubby'nin kontrolcüsü: oyuncu çökme ya da teknik bir durumla uğraşmasın diye yarım kalan işleri
//! tamamlar, arkada açık kalan sunucuları kapatır, oyunun neden kapandığını bulup düzeltir.
//!
//! - Dosya taşıyan işler günlüklüdür ([`files`]); açılışta yarım kalan tamamlanır.
//! - Her düzeltme bir [`Fix`] olarak kaydedilir ve geri alınabilir (oyuncu bilerek yapmış olabilir).
//! - Düzeltmeler oyuncuya kısa bir bildirimle söylenir (`doctor://fixed`); Ayarlar › Hakkında'da
//!   "Sorunları gider" hepsini listeler.

pub mod crash;
pub mod files;
pub mod servers;

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::error::{AppError, AppResult};
use files::Move;

pub const EVENT: &str = "doctor://fixed";
/// Kaç düzeltme hatırlanır.
const KEEP: usize = 30;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Undo {
    /// Geri alınacak bir şey yok (ör. bozuk indirme silindi, yeniden iner).
    None,
    /// Yapılan taşımalar tersine çevrilir.
    Moves { moves: Vec<Move> },
    /// Kapatılan sunucu yeniden açılır.
    StartServer { id: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Fix {
    pub id: String,
    /// Unix zamanı (ms).
    pub at: i64,
    /// Oyuncuya söylenen cümle (yapıldığı andaki dilde).
    pub title: String,
    pub undo: Undo,
    #[serde(default)]
    pub undone: bool,
}

impl Fix {
    pub fn undoable(&self) -> bool {
        !self.undone && !matches!(self.undo, Undo::None)
    }
}

/// Arayüze giden bildirim: düzeltme ya da (düzeltilemeyen durumda) yalnız bir cümle.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Notice {
    pub text: String,
    pub fix: Option<Fix>,
}

static LOCK: Mutex<()> = Mutex::new(());

fn dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("doctor"))
}

fn fixes_path(app: &AppHandle) -> Option<PathBuf> {
    dir(app).map(|d| d.join("fixes.json"))
}

fn load(app: &AppHandle) -> Vec<Fix> {
    fixes_path(app)
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, fixes: &[Fix]) {
    if let Some(p) = fixes_path(app) {
        if let Some(d) = p.parent() {
            let _ = std::fs::create_dir_all(d);
        }
        if let Ok(b) = serde_json::to_vec_pretty(fixes) {
            let _ = std::fs::write(p, b);
        }
    }
}

/// Düzeltmeyi kaydeder ve günlüğe yazar; `notify` ise oyuncuya kısa bildirim gider.
pub fn record(app: &AppHandle, title: String, undo: Undo, notify: bool) -> Fix {
    let fix = Fix {
        id: uuid::Uuid::new_v4().to_string(),
        at: chrono::Utc::now().timestamp_millis(),
        title,
        undo,
        undone: false,
    };
    {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let mut all = load(app);
        all.insert(0, fix.clone());
        all.truncate(KEEP);
        save(app, &all);
    }
    crate::companion::log(app, &format!("kontrolcü: {}", fix.title));
    if notify {
        let _ = app.emit(
            EVENT,
            Notice {
                text: fix.title.clone(),
                fix: Some(fix.clone()),
            },
        );
    }
    fix
}

/// Düzeltilemeyen bir durumu oyuncuya sade bir cümleyle söyler.
pub fn tell(app: &AppHandle, text: String) {
    crate::companion::log(app, &format!("kontrolcü: {text}"));
    let _ = app.emit(EVENT, Notice { text, fix: None });
}

/// Bütün denetimler; dönen: bu turda yapılan düzeltmeler.
pub fn check_all(app: &AppHandle, notify: bool) -> Vec<Fix> {
    let done = files::finish_pending();
    if done > 0 {
        crate::companion::log(
            app,
            &format!("kontrolcü: yarım kalan {done} dosya işi tamamlandı"),
        );
    }
    let mut fixes = Vec::new();
    fixes.extend(crash::check_tlauncher(app, notify));
    fixes.extend(servers::stop_orphans(app, notify));
    fixes
}

/// Açılışta tam denetim; Cubby açıkken dakikada bir hafif denetim (TLauncher klasörü, arkada
/// kalan sunucular).
pub fn install(app: &AppHandle) {
    if let Some(d) = dir(app) {
        files::set_dir(d);
    }
    let app = app.clone();
    std::thread::spawn(move || {
        // Açılışın geri kalanı (sunucu kayıtları) hazır olsun.
        std::thread::sleep(Duration::from_secs(8));
        check_all(&app, true);
        loop {
            std::thread::sleep(Duration::from_secs(60));
            crash::check_tlauncher(&app, true);
            servers::stop_orphans(&app, true);
        }
    });
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckResult {
    pub fixed: Vec<Fix>,
    pub fixes: Vec<Fix>,
}

/// Ayarlar › Sorunları gider: bütün denetimler şimdi.
#[tauri::command]
pub async fn doctor_check(app: AppHandle) -> AppResult<CheckResult> {
    let a = app.clone();
    let fixed = tauri::async_runtime::spawn_blocking(move || check_all(&a, false))
        .await
        .map_err(|e| AppError::msg(e.to_string()))?;
    Ok(CheckResult {
        fixed,
        fixes: load(&app),
    })
}

#[tauri::command]
pub fn doctor_fixes(app: AppHandle) -> Vec<Fix> {
    load(&app)
}

/// Bir düzeltmeyi geri alır.
#[tauri::command]
pub async fn doctor_undo(app: AppHandle, id: String) -> AppResult<Vec<Fix>> {
    let fix = load(&app)
        .into_iter()
        .find(|f| f.id == id)
        .filter(Fix::undoable)
        .ok_or_else(|| {
            AppError::msg(tx!(
                "Bu düzeltme geri alınamıyor.",
                "This fix can't be undone."
            ))
        })?;
    match &fix.undo {
        Undo::None => {}
        Undo::Moves { moves } => files::apply(&files::reverse(moves))?,
        Undo::StartServer { id } => {
            crate::commands::start_server(app.clone(), app.state(), app.state(), id.clone(), None)
                .await?
        }
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut all = load(&app);
    if let Some(f) = all.iter_mut().find(|f| f.id == id) {
        f.undone = true;
    }
    save(&app, &all);
    crate::companion::log(&app, &format!("kontrolcü: geri alındı: {}", fix.title));
    Ok(all)
}
