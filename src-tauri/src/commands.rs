use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};
#[cfg(not(windows))]
use tauri_plugin_opener::OpenerExt;

use crate::consts::DEFAULT_PORT;
use crate::covers::{self, CoverSource, ShotList};
use crate::error::{AppError, AppResult};
use crate::instance::{self, Instance};
use crate::java::{JavaInfo, JavaManager, JavaStage};
use crate::loaders::{
    GameVersionList, InstallRequest, InstallStage, LoaderKind, LoaderVersionList, Loaders,
};
use crate::paths;
use crate::players;
use crate::properties::Properties;
use crate::registry::Registry;
use crate::server::{LaunchSpec, ServerManager, ServerSnapshot, stats};
use crate::sessions::{self, PlayStats};
use crate::settings::{AppSettings, SettingsStore};
use crate::util::now_ms;

pub const EVENT_INSTALL_PROGRESS: &str = "install://progress";
pub const EVENT_JAVA_PROGRESS: &str = "java://progress";

const MIN_RAM_MB: u32 = 512;
const MAX_NAME_LEN: usize = 48;

pub struct AppState {
    pub http: reqwest::Client,
    pub loaders: Loaders,
    pub servers: Arc<ServerManager>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    total_mem_mb: u64,
    java: Option<JavaInfo>,
}

/// `java`: bulunan en yeni Java (sihirbaz özeti için).
#[tauri::command]
pub async fn system_info(java: State<'_, JavaManager>) -> Result<SystemInfo, ()> {
    Ok(SystemInfo {
        total_mem_mb: stats::total_memory_mb(),
        java: java.list(false).await.into_iter().next(),
    })
}

#[tauri::command]
pub async fn list_game_versions(
    state: State<'_, AppState>,
    loader: LoaderKind,
    include_snapshots: bool,
) -> AppResult<GameVersionList> {
    state
        .loaders
        .list_game_versions(loader, include_snapshots)
        .await
}

#[tauri::command]
pub async fn list_loader_versions(
    state: State<'_, AppState>,
    loader: LoaderKind,
    game: String,
) -> AppResult<LoaderVersionList> {
    state.loaders.list_loader_versions(loader, &game).await
}

#[tauri::command]
pub fn list_instances(app: AppHandle) -> Vec<Instance> {
    // Arkadaşın ortak dünyasının buradaki kopyası ayrı bir dünya gibi görünmez; katılınan dünyadan yönetilir.
    instance::list(&app)
        .into_iter()
        .filter(|i| {
            !i.shared
                .as_ref()
                .is_some_and(|s| s.role == instance::SharedRole::Member)
        })
        .collect()
}

#[tauri::command]
pub fn get_instance(app: AppHandle, id: String) -> AppResult<Instance> {
    instance::get(&app, &id)
}

fn validate_name(name: &str) -> AppResult<String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > MAX_NAME_LEN {
        return Err(AppError::msg(tx!(
            "İsim 1–{MAX_NAME_LEN} karakter olmalı",
            "Name must be 1–{MAX_NAME_LEN} characters"
        )));
    }
    Ok(name.to_string())
}

fn validate_ram(min: u32, max: u32) -> AppResult<()> {
    if min < MIN_RAM_MB || max < min {
        return Err(AppError::msg(tx!(
            "RAM değerleri geçersiz",
            "Invalid memory values"
        )));
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateInstanceRequest {
    name: String,
    loader: LoaderKind,
    mc_version: String,
    loader_version: Option<String>,
    ram_min_mb: u32,
    ram_max_mb: u32,
    /// Kullanıcının seçtiği üst klasör; `None` ise uygulama veri dizini.
    parent_dir: Option<PathBuf>,
    /// Premium olmayan hesaplar (TLauncher) girebilsin mi? Açıksa beyaz liste zorunlu.
    #[serde(default)]
    offline_mode: bool,
    /// `Some` ise beyaz liste açık başlar ve bu isimler eklenir.
    #[serde(default)]
    whitelist: Option<Vec<String>>,
    /// Mod paketinden kurulum: altyapı ve sürümler paketten alınır.
    #[serde(default)]
    modpack: Option<ModpackRef>,
    /// "Yalnız ben": tek başına oynamak için kuruldu.
    #[serde(default)]
    solo: bool,
    /// Oyuncunun Minecraft'ındaki bir dünyadan: dünya (ve uyumlu modları) kopyalanır.
    #[serde(default)]
    import: Option<crate::import_world::ImportRef>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModpackRef {
    project_id: String,
    version_id: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct InstallProgress<'a> {
    id: &'a str,
    stage: &'static str,
    /// "server" | "fabric" | "paper" | "installer" | "java" | "modpack" (`download` / `extract` aşamasında)
    file: Option<&'static str>,
    downloaded: u64,
    total: Option<u64>,
    /// `installer` aşamasında installer çıktısının son satırı.
    line: Option<String>,
}

/// Klasörü oluşturur, sunucu dosyalarını kurar; başarılı olursa `instance.json` yazar ve kayda ekler.
/// Hata olursa yarım klasör silinir.
/// Kurulum ilerlemesi: aşama, dosya, inen, toplam.
pub(crate) type Emit<'a> =
    &'a (dyn Fn(&'static str, Option<&'static str>, u64, Option<u64>) + Send + Sync);

/// Altyapıyı sunucu klasörüne kurar; NeoForge/Forge/Quilt kurulumu Java ile çalıştığı için Java önce
/// hazırlanır. Yeni dünya ve ortak dünyanın arkadaştaki kopyası kullanır.
#[allow(clippy::too_many_arguments)]
pub(crate) async fn install_loader(
    state: &AppState,
    java: &JavaManager,
    loader: LoaderKind,
    mc_version: &str,
    loader_version: Option<&str>,
    server_dir: &std::path::Path,
    emit: Emit<'_>,
    emit_line: &(dyn Fn(String) + Send + Sync),
) -> AppResult<crate::loaders::Installed> {
    let java_stage = |stage: JavaStage| match stage {
        JavaStage::Download { downloaded, total } => {
            emit("download", Some("java"), downloaded, total)
        }
        JavaStage::Extract => emit("extract", Some("java"), 0, None),
    };
    let installer_java = if loader.uses_installer() {
        emit("meta", None, 0, None);
        let major = state.loaders.java_major(mc_version).await?;
        let found = match java.resolve(None, major).await? {
            Some(j) => j,
            None => java.install(major, java_stage).await?,
        };
        Some(PathBuf::from(found.path))
    } else {
        None
    };
    state
        .loaders
        .install(
            loader,
            &InstallRequest {
                mc_version,
                loader_version,
                java: installer_java.as_deref(),
            },
            server_dir,
            &mut |stage| match stage {
                InstallStage::Meta => emit("meta", None, 0, None),
                InstallStage::Download {
                    file,
                    downloaded,
                    total,
                } => emit("download", Some(file), downloaded, total),
                InstallStage::Installer { line } => emit_line(line),
            },
        )
        .await
}

#[tauri::command]
pub async fn create_instance(
    app: AppHandle,
    state: State<'_, AppState>,
    registry: State<'_, Registry>,
    java: State<'_, JavaManager>,
    settings: State<'_, SettingsStore>,
    req: CreateInstanceRequest,
) -> AppResult<Instance> {
    let name = validate_name(&req.name)?;
    validate_ram(req.ram_min_mb, req.ram_max_mb)?;
    if let Some(imp) = &req.import {
        crate::import_world::check(imp)?;
    }
    // İsimler indirmelerden önce çözülür: premium hesap yoksa kurulum hiç başlamasın.
    // Premium olmayan dünyada da beyaz liste isteğe bağlı: davetle gelenlerin adlarını Cubby korur.
    let whitelist_on = req.whitelist.is_some();
    let mut profiles = Vec::new();
    for n in req.whitelist.iter().flatten() {
        players::upsert(
            &mut profiles,
            players::resolve(&state.http, n, req.offline_mode).await?,
        );
    }

    // Mod paketi: önce okunur (önizlemede indirildiği için genelde önbellekte); altyapı, Minecraft
    // ve altyapı sürümü arayüzden değil paketten gelir.
    let pack = match &req.modpack {
        Some(m) => Some(
            crate::modpack_cmds::prepare(&app, &state.http, &m.project_id, &m.version_id).await?,
        ),
        None => None,
    };
    let (loader, mc_version, loader_version) = match &pack {
        Some(p) => (
            p.target.loader,
            p.target.mc.clone(),
            p.target.loader_version.clone(),
        ),
        None => (
            req.loader,
            req.mc_version.clone(),
            req.loader_version.clone(),
        ),
    };

    let id = uuid::Uuid::new_v4().to_string();
    let dir = registry.allocate(&id, &name, req.parent_dir.as_deref())?;
    let server_dir = dir.join("server");
    let emit =
        |stage: &'static str, file: Option<&'static str>, downloaded: u64, total: Option<u64>| {
            let _ = app.emit(
                EVENT_INSTALL_PROGRESS,
                InstallProgress {
                    id: &id,
                    stage,
                    file,
                    downloaded,
                    total,
                    line: None,
                },
            );
        };
    let emit_line = |line: String| {
        let _ = app.emit(
            EVENT_INSTALL_PROGRESS,
            InstallProgress {
                id: &id,
                stage: "installer",
                file: None,
                downloaded: 0,
                total: None,
                line: Some(line),
            },
        );
    };
    let java_stage = |stage: JavaStage| match stage {
        JavaStage::Download { downloaded, total } => {
            emit("download", Some("java"), downloaded, total)
        }
        JavaStage::Extract => emit("extract", Some("java"), 0, None),
    };

    let installed = install_loader(
        &state,
        &java,
        loader,
        &mc_version,
        loader_version.as_deref(),
        &server_dir,
        &emit,
        &emit_line,
    )
    .await;

    let result: AppResult<Instance> = async {
        let installed = installed?;
        if let Some(p) = &pack {
            let progress = |downloaded: u64, total: u64| {
                emit("download", Some("modpack"), downloaded, Some(total))
            };
            crate::modpack_cmds::install(
                &app,
                &state.http,
                p,
                &server_dir,
                &dir.join(crate::sessions::META_DIR),
                &progress,
            )
            .await?;
        }
        if let Some(imp) = &req.import {
            emit("import", None, 0, None);
            let (from, to) = (imp.path.clone(), server_dir.join("world"));
            tokio::task::spawn_blocking(move || crate::import_world::copy_world(&from, &to))
                .await
                .map_err(|e| AppError::msg(e.to_string()))??;
            crate::import_world::move_items(
                &app,
                &state.http,
                &server_dir.join("world"),
                req.offline_mode,
            )
            .await;
            if let Some(sub) = state
                .loaders
                .content_dir(loader)
                .filter(|_| loader.is_modded())
            {
                match crate::import_world::install_mods(
                    &state.http,
                    imp,
                    &mc_version,
                    loader,
                    &server_dir.join(sub),
                    &dir.join(crate::sessions::META_DIR),
                )
                .await
                {
                    Ok(n) if n > 0 => eprintln!("içeri aktarma: {n} mod kuruldu"),
                    Ok(_) => {}
                    Err(e) => background!("içeri aktarma: modlar kurulamadı: {e}"),
                }
            }
        }
        // Uygun Java yoksa indirilip sunucuya bağlanır. Başarısız olursa kurulum yine biter;
        // başlatırken arayüz Java'yı tekrar önerir.
        let java_path = match java.ensure(installed.java_major, java_stage).await {
            Ok(downloaded) => downloaded.map(|j| j.path),
            Err(e) => {
                background!("Java indirilemedi: {e}");
                None
            }
        };
        let inst = Instance {
            id: id.clone(),
            name,
            loader,
            mc_version: mc_version.clone(),
            loader_version: installed.loader_version,
            java_path,
            java_major: installed.java_major,
            ram_min_mb: req.ram_min_mb,
            ram_max_mb: req.ram_max_mb,
            port: DEFAULT_PORT,
            created_at: now_ms(),
            cover: None,
            internet: false,
            invite_token: None,
            short_invite: None,
            shared: None,
            show_on_profile: false,
            solo: req.solo,
        };
        let mut props = Properties::load(&server_dir)?;
        props.set("motd", inst.name.clone());
        props.set("online-mode", (!req.offline_mode).to_string());
        // Dengeli varsayılan (Minecraft'ınki 10/10): dağınık oyuncularda yük ve gönderilen veri azalır.
        props.set("view-distance", "8");
        props.set("simulation-distance", "6");
        crate::tuning::set_defaults(&mut props);
        props.set("white-list", whitelist_on.to_string());
        props.set("enforce-whitelist", whitelist_on.to_string());
        props.save(&server_dir)?;
        if whitelist_on {
            players::write_whitelist(&server_dir, &profiles)?;
        }
        if settings.get().eula_accepted {
            write_eula(&server_dir)?;
        }
        // Hızlandırıcı yeni dünyalarda açık; mod paketlerinin ayarına karışılmaz.
        crate::boost::init_new(&dir.join(crate::sessions::META_DIR), req.modpack.is_none());
        inst.save(&dir)?;
        registry.insert(&id, dir.clone())?;
        Ok(inst)
    }
    .await;

    match result {
        Ok(mut inst) => {
            if let Some(m) = &req.modpack
                && let Some(updated) = crate::modpack_cmds::cover_from_project(
                    &app,
                    &state.http,
                    &inst.id,
                    &m.project_id,
                )
                .await
            {
                inst = updated;
            }
            emit("done", None, 0, None);
            // Modlu dünya: Fabric ve dünyaya özel profil oyuncunun Minecraft'ına da hazırlansın.
            crate::client_cmds::spawn_sync(&app, &inst.id);
            Ok(inst)
        }
        Err(e) => {
            let _ = tokio::fs::remove_dir_all(&dir).await;
            Err(e)
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInstanceRequest {
    name: Option<String>,
    ram_min_mb: Option<u32>,
    ram_max_mb: Option<u32>,
}

/// RAM değişikliği sunucu bir sonraki açılışında geçerli olur.
#[tauri::command]
pub fn update_instance(
    app: AppHandle,
    id: String,
    changes: UpdateInstanceRequest,
) -> AppResult<Instance> {
    let dir = paths::instance_dir(&app, &id)?;
    instance::modify(&dir, |inst| {
        if let Some(name) = &changes.name {
            inst.name = validate_name(name)?;
        }
        let min = changes.ram_min_mb.unwrap_or(inst.ram_min_mb);
        let max = changes.ram_max_mb.unwrap_or(inst.ram_max_mb);
        validate_ram(min, max)?;
        inst.ram_min_mb = min;
        inst.ram_max_mb = max;
        Ok(())
    })
}

/// Klasörü Geri Dönüşüm Kutusu'na taşır ve kayıttan çıkarır.
#[tauri::command]
pub async fn delete_instance(
    app: AppHandle,
    state: State<'_, AppState>,
    registry: State<'_, Registry>,
    id: String,
) -> AppResult<()> {
    if state.servers.snapshot(&id).status.is_active() {
        return Err(AppError::msg(tx!(
            "Çalışan sunucu silinemez, önce durdur",
            "A running server can't be deleted; stop it first"
        )));
    }
    let dir = paths::instance_dir(&app, &id)?;
    if let Ok(inst) = instance::get(&app, &id) {
        crate::client_cmds::forget_world(&app, &inst);
        // Sahibin ortak dünyası: grup davet sunucusundan da kalkar (arkadaşların kopyaları açılamaz).
        if inst
            .shared
            .as_ref()
            .is_some_and(|s| s.role == instance::SharedRole::Owner)
            && let Some(short) = &inst.short_invite
            && let Err(e) = crate::shared::web::disable(&state.http, short).await
        {
            background!("Ortak dünya kapatılamadı: {e}");
        }
        // Başkası açıkken kendi dünyasına katılmak için tutulan gizli kayıt.
        let joins = tauri::Manager::state::<Arc<crate::join::JoinManager>>(&app)
            .inner()
            .clone();
        let me = tauri::Manager::state::<Arc<crate::p2p::P2p>>(&app).id();
        for w in joins.list().await {
            if w.host == me && w.world == id {
                let _ = joins.remove(&w.id).await;
            }
        }
    }
    if dir.exists() {
        let target = dir.clone();
        tokio::task::spawn_blocking(move || trash::delete(target))
            .await
            .map_err(|e| AppError::msg(e.to_string()))?
            .map_err(|e| {
                AppError::msg(tx!(
                    "Geri Dönüşüm Kutusu'na taşınamadı: {e}",
                    "Couldn't move to the Recycle Bin: {e}"
                ))
            })?;
    }
    registry.remove(&id)
}

fn eula_accepted(server_dir: &Path) -> bool {
    std::fs::read_to_string(server_dir.join("eula.txt"))
        .map(|t| {
            t.lines()
                .any(|l| l.trim().eq_ignore_ascii_case("eula=true"))
        })
        .unwrap_or(false)
}

fn write_eula(server_dir: &Path) -> AppResult<()> {
    std::fs::create_dir_all(server_dir)?;
    std::fs::write(
        server_dir.join("eula.txt"),
        "# Minecraft EULA arayüzden onaylandı: https://aka.ms/MinecraftEULA\neula=true\n",
    )?;
    Ok(())
}

/// EULA bir kez kabul edildiyse (uygulama ayarı) bu dünyaya da kendiliğinden yazılır.
#[tauri::command]
pub fn eula_status(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
    id: String,
) -> AppResult<bool> {
    let dir = paths::server_dir(&app, &id)?;
    if eula_accepted(&dir) {
        return Ok(true);
    }
    if settings.get().eula_accepted {
        write_eula(&dir)?;
        return Ok(true);
    }
    Ok(false)
}

/// Kabul tüm dünyalar için hatırlanır.
#[tauri::command]
pub fn accept_eula(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
    id: String,
) -> AppResult<()> {
    write_eula(&paths::server_dir(&app, &id)?)?;
    let mut s = settings.get();
    if !s.eula_accepted {
        s.eula_accepted = true;
        settings.set(s)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn start_server(
    app: AppHandle,
    state: State<'_, AppState>,
    java: State<'_, JavaManager>,
    id: String,
    join: Option<bool>,
) -> AppResult<()> {
    if join == Some(true) {
        crate::start_times::begin(&id);
    }
    let inst = instance::get(&app, &id)?;
    let server_dir = paths::server_dir(&app, &id)?;
    if !eula_accepted(&server_dir) {
        return Err(AppError::msg(tx!(
            "EULA onaylanmadan sunucu başlatılamaz",
            "The server can't start until the EULA is accepted"
        )));
    }

    let java = java
        .resolve(inst.java_path.as_deref(), inst.java_major)
        .await?
        .ok_or_else(|| {
            AppError::msg(tx!(
                "Minecraft {} için Java {}+ bulunamadı. Ayarlar > Java'dan indirebilirsin.",
                "Java {1}+ for Minecraft {0} wasn't found. You can download it in Settings > Java.",
                inst.mc_version,
                inst.java_major
            ))
        })?;

    let mut args = vec![
        format!("-Xms{}M", inst.ram_min_mb),
        format!("-Xmx{}M", inst.ram_max_mb),
        // Konsol çıktısı yerel kod sayfasıyla (ör. Cp1254) değil UTF-8 gelsin.
        "-Dstdout.encoding=UTF-8".into(),
        "-Dstderr.encoding=UTF-8".into(),
    ];
    args.extend(crate::boost::jvm_flags(inst.ram_max_mb, java.major));
    let meta = paths::instance_dir(&app, &id)?.join(crate::sessions::META_DIR);
    // Dünya şu an tek oyunculu açıksa sunucu aynı dosyaları açamaz.
    if crate::solo::world_in_use(&crate::content::level_dir(&server_dir)) {
        return Err(AppError::msg(tx!(
            "Dünya şu an tek oyunculu açık; önce oyundan çık.",
            "The world is open in single-player right now; leave the game first."
        )));
    }
    // En son tek başına oynandıysa eşyalar sunucuya geri yazılır.
    crate::solo::before_server_start(&meta, &server_dir);
    // Var olan dünyalar yeni varsayılanları (ör. kayıt takılmasız) ilk açılışta bir kez alır.
    if let Err(e) = crate::tuning::apply_once(&meta, &server_dir) {
        background!("Sunucu ayarları uygulanamadı ({id}): {e}");
    }
    if let Err(e) = crate::tuning::apply_paper_once(&meta, &server_dir) {
        background!("Paper ayarları uygulanamadı ({id}): {e}");
    }
    let shared = inst.shared.as_ref().map(|s| s.code.clone());
    let handle = app.clone();
    let started = state
        .servers
        .start_with(&app, &id, |log| async move {
            // Ortak dünya: kira alınır, son hâl gerekirse arkadaştan çekilip yerleştirilir.
            crate::shared::host::prepare(&handle, &inst, &log).await?;
            // Hızlandırıcı: modlar (saf dünyada arka planda Fabric) burada hazırlanır.
            args.extend(crate::boost::prepare(&handle, &inst, &log).await?);
            crate::start_cache::apply(&handle, &inst.id, &java, &mut args, &server_dir);
            crate::start_times::mark(&handle, &inst.id, "sunucu hazırlığı");
            Ok(LaunchSpec {
                java: java.path,
                args,
                cwd: server_dir,
            })
        })
        .await;
    // Ortak dünya: açıkken kira tazelenir, kapanınca (ya da açılamadıysa) son hâl yayınlanır ve
    // kira bırakılır.
    if let Some(code) = shared {
        crate::shared::host::watch(&app, &id, &code);
    }
    started?;
    // "Başlat ve katıl": Launcher sunucuyu beklemeden açılır.
    if join == Some(true) {
        crate::client_cmds::join_after_start(&app, &id);
    }
    Ok(())
}

#[tauri::command]
pub async fn stop_server(app: AppHandle, state: State<'_, AppState>, id: String) -> AppResult<()> {
    state.servers.stop(&app, &id).await
}

#[tauri::command]
pub async fn send_command(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    command: String,
) -> AppResult<()> {
    state.servers.send_command(&app, &id, &command).await
}

#[tauri::command]
pub fn server_snapshot(state: State<'_, AppState>, id: String) -> ServerSnapshot {
    state.servers.snapshot(&id)
}

/// Gezgin yalnız ters eğik çizgili ve `\\?\` öneksiz yolları anlar.
#[cfg(windows)]
fn dunce_path(dir: &Path) -> String {
    let s = dir.to_string_lossy();
    s.strip_prefix(r"\\?\").unwrap_or(&s).replace('/', "\\")
}

fn open_dir(app: &AppHandle, dir: &Path) -> AppResult<()> {
    std::fs::create_dir_all(dir)?;
    // Windows'ta klasörü doğrudan Gezgin'e ver: genel "aç" (ShellExecute) yolu bazen var olan
    // klasöre "Konum kullanılamıyor" diyebiliyor. explorer.exe başarıda da 1 döndürür; sonucu önemsiz.
    #[cfg(windows)]
    {
        let _ = app;
        let path = dunce_path(dir);
        std::process::Command::new("explorer.exe")
            .arg(&path)
            .spawn()
            .map_err(|e| {
                AppError::msg(tx!(
                    "Klasör açılamadı: {e}",
                    "Couldn't open the folder: {e}"
                ))
            })?;
        Ok(())
    }
    #[cfg(not(windows))]
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|e| {
            AppError::msg(tx!(
                "Klasör açılamadı: {e}",
                "Couldn't open the folder: {e}"
            ))
        })
}

#[tauri::command]
pub fn open_instance_dir(app: AppHandle, id: String) -> AppResult<()> {
    open_dir(&app, &paths::server_dir(&app, &id)?)
}

/// `mods/` (Fabric) veya `plugins/` (Paper).
#[tauri::command]
pub fn open_content_dir(app: AppHandle, state: State<'_, AppState>, id: String) -> AppResult<()> {
    let inst = instance::get(&app, &id)?;
    let sub = state.loaders.content_dir(inst.loader).ok_or_else(|| {
        AppError::msg(tx!(
            "Bu sunucu türünde mod/plugin klasörü yok",
            "This server type has no mods/plugins folder"
        ))
    })?;
    open_dir(&app, &paths::server_dir(&app, &id)?.join(sub))
}

#[tauri::command]
pub async fn list_java(java: State<'_, JavaManager>, refresh: bool) -> Result<Vec<JavaInfo>, ()> {
    Ok(java.list(refresh).await)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceJava {
    required: u32,
    /// Kullanıcının sabitlediği yol; `None` = otomatik.
    pinned: Option<String>,
    /// Başlatınca kullanılacak Java; yoksa indirilmesi gerekir.
    selected: Option<JavaInfo>,
    /// Sabitlenmiş Java bozuksa/eskiyse açıklama.
    error: Option<String>,
}

#[tauri::command]
pub async fn instance_java(
    app: AppHandle,
    java: State<'_, JavaManager>,
    id: String,
) -> AppResult<InstanceJava> {
    let inst = instance::get(&app, &id)?;
    let (selected, error) = match java
        .resolve(inst.java_path.as_deref(), inst.java_major)
        .await
    {
        Ok(sel) => (sel, None),
        Err(e) => (None, Some(e.to_string())),
    };
    Ok(InstanceJava {
        required: inst.java_major,
        pinned: inst.java_path,
        selected,
        error,
    })
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct JavaProgress {
    major: u32,
    stage: &'static str,
    downloaded: u64,
    total: Option<u64>,
}

/// Adoptium'dan `major` (veya uygun üstü) JRE indirir.
#[tauri::command]
pub async fn install_java(
    app: AppHandle,
    java: State<'_, JavaManager>,
    major: u32,
) -> AppResult<JavaInfo> {
    let emit = |stage: &'static str, downloaded: u64, total: Option<u64>| {
        let _ = app.emit(
            EVENT_JAVA_PROGRESS,
            JavaProgress {
                major,
                stage,
                downloaded,
                total,
            },
        );
    };
    java.install(major, |stage| match stage {
        JavaStage::Download { downloaded, total } => emit("download", downloaded, total),
        JavaStage::Extract => emit("extract", 0, None),
    })
    .await
}

/// `path`: sabitlenecek java; `None` otomatik seçime döner.
#[tauri::command]
pub async fn set_instance_java(
    app: AppHandle,
    java: State<'_, JavaManager>,
    id: String,
    path: Option<String>,
) -> AppResult<Instance> {
    let dir = paths::instance_dir(&app, &id)?;
    if let Some(p) = &path {
        let required = Instance::load(&dir)?.java_major;
        java.resolve(Some(p), required).await?;
    }
    instance::modify(&dir, |inst| {
        inst.java_path = path;
        Ok(())
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsView {
    settings: AppSettings,
    /// Etkin dil (ayar `None` ise bilgisayarın dili).
    language: crate::i18n::Lang,
    /// Ayarda klasör yoksa kullanılan varsayılan.
    minecraft_dir: Option<String>,
    screenshots_found: bool,
    /// Launcher'dan bulunan oyuncu adı (ayar boşsa bu kullanılır).
    detected_player_name: Option<String>,
    /// `.minecraft`'tan algılanan launcher (resmi ya da TLauncher).
    mc_launcher: Option<crate::client::Launcher>,
    /// Bulunan Prism Launcher: exe'si (yoksa veri klasörü).
    prism_found: Option<String>,
    /// Bulunan TLauncher: exe'si ya da kısayolu.
    tlauncher_found: Option<String>,
    /// Bulunan CurseForge: exe'si (yoksa Minecraft klasörü).
    curseforge_found: Option<String>,
    /// Bulunan Modrinth App: exe'si (yoksa veri klasörü).
    modrinth_found: Option<String>,
    /// TLauncher için kenara alınmış kendi mod sayısı.
    own_mods_stashed: usize,
    /// Oyunu şu an açacak launcher (ayar + algılama).
    active_launcher: Option<crate::client::Launcher>,
}

#[tauri::command]
pub fn get_settings(app: AppHandle, store: State<'_, SettingsStore>) -> SettingsView {
    let shots = store.screenshots_dir();
    let prism = crate::client_cmds::prism_install(&app);
    SettingsView {
        mc_launcher: store
            .minecraft_dir()
            .as_deref()
            .and_then(crate::client::detect_launcher),
        prism_found: prism.map(|p| p.exe.unwrap_or(p.data_dir).to_string_lossy().into_owned()),
        own_mods_stashed: store
            .minecraft_dir()
            .map(|d| crate::client::stashed_count(&d.join("mods")))
            .unwrap_or(0),
        tlauncher_found: crate::client_cmds::tlauncher_path(&app)
            .map(|p| p.to_string_lossy().into_owned()),
        curseforge_found: crate::client_cmds::curseforge_install(&app).map(|c| {
            crate::client::bridge::Bridge::CurseForge(c)
                .found_at()
                .to_string_lossy()
                .into_owned()
        }),
        modrinth_found: crate::client_cmds::modrinth_install(&app).map(|m| {
            crate::client::bridge::Bridge::Modrinth(m)
                .found_at()
                .to_string_lossy()
                .into_owned()
        }),
        active_launcher: crate::client_cmds::auto_target(&app)
            .ok()
            .map(|t| t.launcher()),
        language: store.lang(),
        settings: store.get(),
        minecraft_dir: store
            .minecraft_dir()
            .map(|d| d.to_string_lossy().into_owned()),
        screenshots_found: shots.is_some_and(|d| d.is_dir()),
        detected_player_name: store
            .minecraft_dir()
            .and_then(|d| crate::invite_live::detect_player_name(&d)),
    }
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    store: State<'_, SettingsStore>,
    settings: AppSettings,
) -> AppResult<SettingsView> {
    let turned_on = settings.client_sync && !store.get().client_sync;
    let lang_changed = settings.language != store.get().language;
    let channel_changed = settings.beta_updates != store.get().beta_updates;
    let name_changed = settings.player_name != store.get().player_name;
    let reports_changed = settings.error_reports != store.get().error_reports;
    let invisible_changed = settings.invisible != store.get().invisible;
    let launcher_changed = settings.launcher != store.get().launcher
        || settings.prism_exe != store.get().prism_exe
        || settings.tlauncher_exe != store.get().tlauncher_exe
        || settings.curseforge_exe != store.get().curseforge_exe
        || settings.modrinth_exe != store.get().modrinth_exe;
    store.set(settings)?;
    if reports_changed {
        crate::reports::consent_changed(store.get().error_reports);
    }
    // Davet sayfalarındaki "… seni çağırıyor".
    if name_changed {
        crate::invite_live::spawn_meta_all(&app);
    }
    if lang_changed {
        crate::refresh_tray(&app);
    }
    // "Görünmez" değişti: arkadaşlara hemen yansısın.
    if invisible_changed {
        tauri::Manager::state::<crate::friends::Friends>(&app).nudge();
    }
    // Deneme kanalı açılıp kapandı: hangi sürümün geleceği değişti.
    if channel_changed {
        crate::updates::recheck(&app);
    }
    // "Modları kendi Minecraft'ıma da kur" yeni açıldıysa ya da launcher değiştiyse modlu dünyalar
    // hemen (yeni launcher'da) eşitlensin.
    if turned_on || launcher_changed {
        for inst in instance::list(&app) {
            crate::client_cmds::spawn_sync(&app, &inst.id);
        }
    }
    Ok(get_settings(app, store))
}

#[tauri::command]
pub fn list_screenshots(app: AppHandle, id: String) -> AppResult<ShotList> {
    covers::list_for(&app, &id)
}

#[tauri::command]
pub async fn set_cover(app: AppHandle, id: String, source: CoverSource) -> AppResult<Instance> {
    covers::set_cover(&app, &id, source).await
}

#[tauri::command]
pub fn play_stats(app: AppHandle, id: String) -> AppResult<PlayStats> {
    Ok(sessions::stats(&sessions::load(&paths::instance_dir(
        &app, &id,
    )?)))
}

/// Gerçek port `server.properties`'ten; dosya yoksa (ilk açılıştan önce) kayıtlı port.
pub(crate) fn server_port(server_dir: &Path, fallback: u16) -> u16 {
    std::fs::read_to_string(server_dir.join("server.properties"))
        .ok()
        .and_then(|t| {
            t.lines()
                .find_map(|l| l.trim().strip_prefix("server-port=").map(str::to_string))
        })
        .and_then(|p| p.trim().parse().ok())
        .unwrap_or(fallback)
}

/// Aynı ağdaki oyuncuların bağlanacağı adres (ör. `192.168.1.20:25565`).
#[tauri::command]
pub fn lan_address(app: AppHandle, id: String) -> AppResult<String> {
    let inst = instance::get(&app, &id)?;
    let port = server_port(&paths::server_dir(&app, &id)?, inst.port);
    let ip = local_ip_address::local_ip().map_err(|_| {
        AppError::msg(tx!(
            "Yerel ağ adresi bulunamadı",
            "Local network address not found"
        ))
    })?;
    Ok(format!("{ip}:{port}"))
}
