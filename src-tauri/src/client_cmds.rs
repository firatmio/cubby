//! Host: kendi dünyasının oyuncuda gereken modları kendi Minecraft'ına (dünyaya özel profile) kurulur.
//! "Başlat ve katıl": profil hazırlanır, sunucu açılınca Launcher açılır; oyun doğrudan dünyaya bağlanır.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Listener, Manager, State};

use crate::client::bridge::{Bridge, InstanceSpec};
use crate::client::{
    self, Launcher, ProfileSpec, Wanted, curseforge, launch, manifest, modrinth_app, prism,
    tlauncher,
};
use crate::commands::{AppState, server_port};
use crate::companion;
use crate::covers::SERVER_ICON;
use crate::error::{AppError, AppResult};
use crate::instance::{self, Instance};
use crate::java::JavaManager;
use crate::join::servers_dat;
use crate::loaders::LoaderKind;
use crate::mods;
use crate::paths;
use crate::server::{EVENT_STATUS, ServerStatus};
use crate::sessions::META_DIR;
use crate::settings::SettingsStore;
use crate::util::{iso_utc, now_ms};

pub const EVENT_STATUS_CLIENT: &str = "client://status";
pub const EVENT_LAUNCH: &str = "client://launch";

/// "Başlat ve katıl" sunucunun açılmasını en fazla bu kadar bekler (büyük mod paketleri yavaş açılır).
const JOIN_WAIT: std::time::Duration = std::time::Duration::from_secs(15 * 60);

/// Aynı anda tek eşitleme (Launcher dosyası ve ortak mods klasörü yarışmasın).
static SYNC: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientStatus {
    /// off: kapalı/uygulanamaz, working, ok, error
    pub state: &'static str,
    pub launcher: Option<Launcher>,
    /// Launcher'da seçilecek profil (resmi Launcher) ya da sürüm (TLauncher).
    pub pick: Option<String>,
    pub mods: usize,
    pub blocked: Vec<String>,
    pub message: Option<String>,
}

#[derive(Default)]
pub struct ClientStates(pub Mutex<HashMap<String, ClientStatus>>);

/// Launcher'ı açma sonucu; arayüz buna göre ipucu gösterir.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub opened: bool,
    pub launcher: Option<Launcher>,
    /// Launcher'da seçilecek profil (resmi Launcher) ya da sürüm (TLauncher).
    pub pick: Option<String>,
    /// Launcher zaten açıktı: profil seçimini yeni dosyadan okumamış olabilir.
    pub was_running: bool,
    /// Oyun menüye uğramadan dünyaya bağlanacak mı (Minecraft 1.20+).
    pub direct: bool,
    /// Oyun Launcher'sız, doğrudan açıldı (Microsoft girişiyle).
    pub game: bool,
    /// Doğrudan açılamadı, Launcher'a düşüldü: nedeni.
    pub note: Option<String>,
    /// TLauncher'ın ortak `mods` klasöründe oyuncunun kendi modları (modlu dünyayla çakışabilir).
    pub own_mods: Vec<String>,
    /// Modlu dünya açılmadan kendiliğinden kenara alınan kendi mod sayısı.
    pub stashed: usize,
    pub error: Option<String>,
    /// Oyun içi Cubby bu dünyaya eklenmedi: nedeni (oyuncuya söylenir).
    pub companion: Option<String>,
}

#[derive(Serialize, Clone)]
struct Payload<'a> {
    id: &'a str,
    status: &'a ClientStatus,
}

fn set(app: &AppHandle, id: &str, status: ClientStatus) {
    app.state::<ClientStates>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(id.to_string(), status.clone());
    let _ = app.emit(
        EVENT_STATUS_CLIENT,
        Payload {
            id,
            status: &status,
        },
    );
}

pub fn profile_key(id: &str) -> String {
    format!("mcsm-{id}")
}

pub fn profile_name(world: &str) -> String {
    format!("{world} · Cubby")
}

/// Klasör adı: okunur ad + kimliğin başı (aynı adlı iki dünya karışmasın).
pub fn dir_name(world: &str, id: &str) -> String {
    format!("{}-{}", client::slug(world), &id[..id.len().min(8)])
}

/// Launcher'da görünecek ikon: sunucu simgesi (kapaktan, 64×64 PNG) ya da hazır bir blok.
fn profile_icon(server_dir: &Path) -> String {
    std::fs::read(server_dir.join(SERVER_ICON))
        .ok()
        .filter(|b| b.starts_with(&[0x89, b'P', b'N', b'G']) && b.len() < 64 * 1024)
        .map(|b| format!("data:image/png;base64,{}", STANDARD.encode(b)))
        .unwrap_or_else(|| "Furnace".into())
}

/// Oyunu açacak launcher ve onun klasörü: ayar ya da algılama.
#[derive(Debug, Clone)]
pub enum Target {
    /// Resmi Launcher ya da TLauncher: `.minecraft`.
    Mc { mc: PathBuf, launcher: Launcher },
    /// Prism, CurseForge, Modrinth App: her dünyanın kendi örneği.
    Instance(Bridge),
}

impl Target {
    pub fn launcher(&self) -> Launcher {
        match self {
            Target::Mc { launcher, .. } => *launcher,
            Target::Instance(b) => b.launcher(),
        }
    }

    /// Dünyanın oyun klasörü ve `mods`'u. Modsuz dünyada resmi Launcher ve TLauncher ana klasörü
    /// kullanır; örnekli launcher'larda her dünyanın kendi örneği vardır.
    pub fn dirs(&self, dir: &str, modded: bool) -> (PathBuf, PathBuf) {
        match self {
            Target::Mc { mc, launcher } if modded => client::targets(mc, *launcher, dir),
            Target::Mc { mc, .. } => (mc.clone(), mc.join("mods")),
            Target::Instance(b) => {
                let game = b.game_dir(dir);
                let mods = game.join("mods");
                (game, mods)
            }
        }
    }

    /// TLauncher'da modlar ortak klasörde (dünyaya göre etkin/pasif edilir).
    pub fn shared(&self) -> bool {
        self.launcher() == Launcher::TLauncher
    }
}

/// Seçili launcher. "Otomatik": Prism bulunursa Prism (oyun ona uğramadan açılır), yoksa
/// `.minecraft`'tan algılanan.
pub fn target(app: &AppHandle) -> AppResult<Target> {
    let s = app.state::<SettingsStore>().get();
    let find_prism = || prism::find(s.prism_exe.as_deref());
    let mc_with = |launcher: Launcher| -> AppResult<Target> {
        Ok(Target::Mc {
            mc: minecraft_dir(app)?,
            launcher,
        })
    };
    match s.launcher.as_deref() {
        Some("prism") => find_prism()
            .map(|p| Target::Instance(Bridge::Prism(p)))
            .ok_or_else(|| {
                AppError::msg(tx!(
                    "Prism Launcher bulunamadı. Ayarlar'dan Prism Launcher'ı seç.",
                    "Prism Launcher not found. Choose Prism Launcher in Settings."
                ))
            }),
        Some("curseForge") => curseforge_install(app)
            .map(|c| Target::Instance(Bridge::CurseForge(c)))
            .ok_or_else(|| {
                AppError::msg(tx!(
                    "CurseForge bulunamadı. CurseForge'da Minecraft'ı bir kez açtıktan sonra tekrar dene ya da Ayarlar'dan CurseForge'u seç.",
                    "CurseForge not found. Open Minecraft in CurseForge once and try again, or choose CurseForge in Settings."
                ))
            }),
        Some("modrinthApp") => modrinth_install(app)
            .filter(|m| m.exe.is_some())
            .map(|m| Target::Instance(Bridge::Modrinth(m)))
            .ok_or_else(|| {
                AppError::msg(tx!(
                    "Modrinth App bulunamadı. Ayarlar'dan Modrinth App'i seç.",
                    "Modrinth App not found. Choose Modrinth App in Settings."
                ))
            }),
        Some("official") => mc_with(Launcher::Official),
        Some("tLauncher") => mc_with(Launcher::TLauncher),
        _ => auto_target(app),
    }
}

/// "Otomatik"te seçilecek launcher: Prism varsa o, yoksa Minecraft klasöründen anlaşılan.
pub fn auto_target(app: &AppHandle) -> AppResult<Target> {
    let s = app.state::<SettingsStore>().get();
    if let Some(p) = prism::find(s.prism_exe.as_deref()).filter(|p| p.exe.is_some()) {
        return Ok(Target::Instance(Bridge::Prism(p)));
    }
    let mc = minecraft_dir(app)?;
    let launcher = client::detect_launcher(&mc).ok_or_else(|| AppError::msg(tx!("Minecraft Launcher ya da TLauncher bulunamadı. Minecraft'ı en az bir kez açtıktan sonra tekrar dene.", "Minecraft Launcher or TLauncher not found. Open Minecraft at least once, then try again.")))?;
    Ok(Target::Mc { mc, launcher })
}

/// Prism'in kurulu yeri (seçili olmasa da: silinen dünyanın örneğini kapatmak için).
pub fn prism_install(app: &AppHandle) -> Option<prism::PrismInstall> {
    prism::find(app.state::<SettingsStore>().get().prism_exe.as_deref())
}

pub fn curseforge_install(app: &AppHandle) -> Option<curseforge::CurseForgeInstall> {
    curseforge::find(app.state::<SettingsStore>().get().curseforge_exe.as_deref())
}

pub fn modrinth_install(app: &AppHandle) -> Option<modrinth_app::ModrinthInstall> {
    let staging = app.path().app_data_dir().ok()?.join("modrinth-app");
    modrinth_app::find(
        app.state::<SettingsStore>().get().modrinth_exe.as_deref(),
        staging,
    )
}

/// Bu bilgisayarda bulunan bütün örnekli launcher'lar (silinen dünyanın örneğini kapatmak için).
pub fn bridges(app: &AppHandle) -> Vec<Bridge> {
    let mut list = Vec::new();
    list.extend(prism_install(app).map(Bridge::Prism));
    list.extend(curseforge_install(app).map(Bridge::CurseForge));
    list.extend(modrinth_install(app).map(Bridge::Modrinth));
    list
}

/// Seçili örnekli launcher.
pub fn bridge_for(app: &AppHandle, launcher: Launcher) -> Option<Bridge> {
    bridges(app).into_iter().find(|b| b.launcher() == launcher)
}

/// `profile_icon`'un PNG'si (örnekli launcher'lara dosya olarak).
fn icon_png(icon: &str) -> Option<Vec<u8>> {
    icon.strip_prefix("data:image/png;base64,")
        .and_then(|b| STANDARD.decode(b).ok())
}

/// Örnekli launcher'da dünyanın örneği + sunucu listesi. Dönen: (oyun klasörü, örnek kimliği).
#[allow(clippy::too_many_arguments)]
fn prepare_instance(
    b: &Bridge,
    kind: LoaderKind,
    world_name: &str,
    dir: &str,
    mc_version: &str,
    loader_version: Option<&str>,
    icon: &str,
    server: Option<(&str, &str)>,
) -> AppResult<(PathBuf, String)> {
    let name = profile_name(world_name);
    let (game, id) = b.prepare(
        dir,
        &InstanceSpec {
            name: &name,
            kind,
            mc_version,
            loader_version,
            addr: server.map(|(ip, _)| ip),
            icon_png: icon_png(icon),
        },
    )?;
    if let Some((ip, name)) = server.filter(|(ip, _)| client::solo_world(ip).is_none()) {
        let mut root = servers_dat::read(&game)?;
        servers_dat::upsert(&mut root, ip, name);
        servers_dat::write(&game, &root)?;
    }
    Ok((game, id))
}

pub fn minecraft_dir(app: &AppHandle) -> AppResult<PathBuf> {
    app.state::<SettingsStore>()
        .minecraft_dir()
        .filter(|d| d.is_dir())
        .ok_or_else(|| {
            AppError::msg(tx!(
                "Minecraft klasörü bulunamadı. Ayarlar'dan Minecraft klasörünü seç.",
                "Minecraft folder not found. Choose your Minecraft folder in Settings."
            ))
        })
}

/// Mod altyapısının istemci sürümü: Fabric/Quilt meta'dan, NeoForge/Forge resmi installer'la
/// (Java gerekirse bulunur ya da indirilir).
async fn ensure_client_version(
    app: &AppHandle,
    mc: &Path,
    kind: LoaderKind,
    mc_version: &str,
    loader_version: &str,
    on_line: &mut (impl FnMut(String) + Send),
) -> AppResult<String> {
    let state = app.state::<AppState>();
    let http = state.http.clone();
    if matches!(kind, LoaderKind::Fabric | LoaderKind::Quilt) {
        return client::ensure_meta_version(&http, mc, kind, mc_version, loader_version).await;
    }
    if let Some(id) = client::version_id(kind, mc_version, loader_version)
        .filter(|id| client::version_exists(mc, id))
    {
        return Ok(id);
    }
    let major = state.loaders.java_major(mc_version).await?;
    let java = app.state::<JavaManager>();
    let found = match java.resolve(None, major).await? {
        Some(j) => j,
        None => java.install(major, |_| {}).await?,
    };
    let work = app
        .path()
        .app_data_dir()?
        .join("cache")
        .join(format!("installer-{}", uuid::Uuid::new_v4().simple()));
    client::install_forge_client(
        &http,
        mc,
        kind,
        mc_version,
        loader_version,
        Path::new(&found.path),
        &work,
        on_line,
    )
    .await
}

/// Mod altyapısının istemci sürümü + (resmi Launcher'da) profil + `servers.dat`.
/// Dönen: (Launcher, mods klasörü, ortak mı, seçilecek ad).
#[allow(clippy::too_many_arguments)]
pub async fn prepare_client(
    app: &AppHandle,
    kind: LoaderKind,
    key: &str,
    world_name: &str,
    dir: &str,
    mc_version: &str,
    loader_version: &str,
    icon: String,
    server_entry: Option<(&str, &str)>,
    on_line: &mut (impl FnMut(String) + Send),
) -> AppResult<(Launcher, PathBuf, bool, String)> {
    let (mc, launcher) = match target(app)? {
        // Örnekli launcher mod altyapısını ve Minecraft'ı kendisi indirir: yalnız örnek, modlar ve
        // sunucu listesi.
        Target::Instance(b) => {
            let (game, id) = prepare_instance(
                &b,
                kind,
                world_name,
                dir,
                mc_version,
                Some(loader_version),
                &icon,
                server_entry,
            )?;
            crate::doctor::crash::prepared(&game.join("mods"));
            return Ok((b.launcher(), game.join("mods"), false, id));
        }
        Target::Mc { mc, launcher } => (mc, launcher),
    };
    let version_id =
        ensure_client_version(app, &mc, kind, mc_version, loader_version, on_line).await?;
    let version = play_version(
        &mc,
        dir,
        mc_version,
        &version_id,
        server_entry.map(|(ip, _)| ip),
    )?;
    let (game_dir, mods_dir) = client::targets(&mc, launcher, dir);
    crate::doctor::crash::prepared(&mods_dir);
    if launcher == Launcher::Official {
        client::prepare_game_dir(&mc, &game_dir)?;
    }
    let pick = write_profile(
        &mc,
        launcher,
        key,
        world_name,
        &version,
        Some(&game_dir),
        &icon,
    )?;
    if let Some((ip, name)) = server_entry.filter(|(ip, _)| client::solo_world(ip).is_none()) {
        let mut root = servers_dat::read(&game_dir)?;
        servers_dat::upsert(&mut root, ip, name);
        servers_dat::write(&game_dir, &root)?;
    }
    Ok((launcher, mods_dir, launcher == Launcher::TLauncher, pick))
}

/// Oyunu doğrudan dünyaya bağlayan sürüm (1.20+), yoksa asıl sürüm.
pub fn play_version(
    mc: &Path,
    dir: &str,
    mc_version: &str,
    base: &str,
    addr: Option<&str>,
) -> AppResult<String> {
    match addr {
        Some(addr) if client::quickplay_supported(mc_version) => {
            client::ensure_quickplay_version(mc, &client::quickplay_id(dir), base, addr)
        }
        _ => Ok(base.to_string()),
    }
}

/// Resmi Launcher'da dünyanın profilini yazar (seçili açılsın); TLauncher'da seçilecek sürümü döner.
pub fn write_profile(
    mc: &Path,
    launcher: Launcher,
    key: &str,
    world_name: &str,
    version: &str,
    game_dir: Option<&Path>,
    icon: &str,
) -> AppResult<String> {
    match launcher {
        Launcher::Official => {
            let now = iso_utc(now_ms());
            let name = profile_name(world_name);
            client::edit_profiles(mc, |root| {
                client::upsert_profile(
                    root,
                    &ProfileSpec {
                        key,
                        name: &name,
                        version_id: version,
                        game_dir,
                        icon,
                        now: &now,
                    },
                )
            })?;
            Ok(name)
        }
        _ => Ok(version.to_string()),
    }
}

/// Modsuz dünya: oyuncunun normal `.minecraft`'ıyla açılan, doğrudan `addr`'e bağlanan profil.
pub fn prepare_plain(
    app: &AppHandle,
    key: &str,
    world_name: &str,
    dir: &str,
    mc_version: &str,
    icon: &str,
    addr: &str,
) -> AppResult<(Launcher, String)> {
    let (mc, launcher) = match target(app)? {
        Target::Instance(b) => {
            let (_, id) = prepare_instance(
                &b,
                LoaderKind::Vanilla,
                world_name,
                dir,
                mc_version,
                None,
                icon,
                Some((addr, world_name)),
            )?;
            return Ok((b.launcher(), id));
        }
        Target::Mc { mc, launcher } => (mc, launcher),
    };
    let version = play_version(&mc, dir, mc_version, mc_version, Some(addr))?;
    let pick = write_profile(&mc, launcher, key, world_name, &version, None, icon)?;
    Ok((launcher, pick))
}

/// Oyun içi Cubby'nin bu dünyaya ekleyeceği dosyalar (ayar kapalıysa, dünya uygun değilse ya da
/// hazırlanamazsa boş: dünya yine açılır). `has_fabric_api`: dünyanın listesinde Fabric API var.
pub async fn cubby_files(
    app: &AppHandle,
    world: &str,
    kind: LoaderKind,
    mc_version: &str,
    loader_version: Option<&str>,
    has_fabric_api: bool,
) -> Vec<companion::install::Extra> {
    if let Err(skip) = companion::install::check(app, kind, mc_version, loader_version) {
        let why = format!(
            "{}; {} {mc_version}",
            companion::install::skip_reason(skip),
            kind.label()
        );
        companion::skipped(app, world, &why, companion::install::skip_text(skip));
        return Vec::new();
    }
    match companion::install::files(app, mc_version, has_fabric_api).await {
        Ok(f) => {
            companion::added(app, world);
            f
        }
        Err(e) => {
            companion::skipped(app, world, &format!("hata: {e}"), Some(failed_text(&e)));
            Vec::new()
        }
    }
}

/// Eşlikçi mod hazırlanamadı: oyuncuya söylenecek cümle.
fn failed_text(e: &AppError) -> String {
    tx!(
        "Oyun içi Cubby eklenemedi, dünya onsuz açılıyor: {}",
        "In-game Cubby couldn't be added; the world opens without it: {}",
        e
    )
}

/// Modsuz dünya, oyun içi Cubby ile: Fabric sessizce kurulur, oyun dünyanın kendi klasörüyle açılır
/// ve eşlikçi mod ile Fabric API eklenir. Dönen: (launcher, seçilecek ad, oyun klasörü). Ayar
/// kapalıysa ya da bir adım olmazsa `None`: dünya bugünkü gibi modsuz açılır.
#[allow(clippy::too_many_arguments)]
pub async fn prepare_plain_cubby(
    app: &AppHandle,
    kind: LoaderKind,
    key: &str,
    world_key: &str,
    world_name: &str,
    dir: &str,
    mc_version: &str,
    icon: &str,
    addr: &str,
) -> Option<(Launcher, String, PathBuf)> {
    if kind.is_modded() {
        return None;
    }
    if let Err(skip) = companion::install::check(app, kind, mc_version, None) {
        let why = format!(
            "{}; {} {mc_version}",
            companion::install::skip_reason(skip),
            kind.label()
        );
        companion::skipped(app, world_name, &why, companion::install::skip_text(skip));
        return None;
    }
    // TLauncher'ın ortak klasöründeki kendi modları sorun değil: oyun açılmadan kenara alınır,
    // bitince geri konur (`launch_tlauncher`, `doctor::crash::watch_game`).
    let r = async {
        let files = companion::install::files(app, mc_version, false).await?;
        let lv = companion::install::fabric_loader(app, mc_version).await?;
        let (launcher, mods_dir, shared, pick) = prepare_client(
            app,
            LoaderKind::Fabric,
            key,
            world_name,
            dir,
            mc_version,
            &lv,
            icon.to_string(),
            Some((addr, world_name)),
            &mut |_| {},
        )
        .await?;
        let mut wanted = Vec::new();
        companion::install::add(&mut wanted, &files);
        client::sync(&mods_dir, world_key, &wanted, shared, move |w, dest| {
            let from = companion::install::source(&files, &w.sha1);
            async move {
                let from = from.ok_or_else(|| AppError::msg("companion: kaynak yok"))?;
                std::fs::copy(from, dest)?;
                Ok(())
            }
        })
        .await
        .inspect(|r| crate::client_cmds::log_stash(app, r))?;
        let game = mods_dir
            .parent()
            .map(Path::to_path_buf)
            .ok_or_else(|| AppError::msg("companion: oyun klasörü yok"))?;
        AppResult::Ok((launcher, pick, game))
    }
    .await;
    match r {
        Ok(v) => {
            companion::added(app, world_name);
            Some(v)
        }
        Err(e) => {
            companion::skipped(
                app,
                world_name,
                &format!("Fabric hazırlanamadı: {e}"),
                Some(failed_text(&e)),
            );
            None
        }
    }
}

/// TLauncher'ı açmanın yolu (ayar ya da algılama).
pub fn tlauncher_path(app: &AppHandle) -> Option<PathBuf> {
    tlauncher::find(app.state::<SettingsStore>().get().tlauncher_exe.as_deref())
}

/// TLauncher'ı dünyanın sürümü seçili açar (açıksa seçim değiştirilemez; oyuncuya söylenir).
fn launch_tlauncher(app: &AppHandle, pick: String, mc_version: &str) -> LaunchResult {
    // TLauncher açıksa seçilen sürüm kaybolur (kapanırken kendi ayarını yazar): oyun açık değilse
    // kapanmaya çağrılır, sonra doğru sürümle açılır. Oyuncuya sürüm adı seçtirilmez.
    let mut was_running = tlauncher::running();
    if was_running
        && !crate::join::client::minecraft_running()
        && tlauncher::close_gracefully(std::time::Duration::from_secs(8))
    {
        crate::companion::log(app, "TLauncher: doğru sürümle açılmak için kapatıldı");
        was_running = false;
    }
    if !was_running && let Some(props) = tlauncher::props_path() {
        tlauncher::select_version(&props, &pick);
    }
    // Modlu dünyada oyuncunun ortak `mods`'taki kendi modları (başka sürümler için) oyunu çökertir:
    // TLauncher açılmadan kenara alınır, oyun bitince geri konur. Alınamazsa uyarı kalır.
    let (own_mods, stashed) = match minecraft_dir(app)
        .ok()
        .filter(|mc| client::version_is_modded(mc, &pick))
    {
        Some(mc) => {
            let mods = mc.join("mods");
            if crate::join::client::minecraft_running() {
                (client::own_mods(&mods), 0)
            } else {
                match client::stash_own_auto(&mods) {
                    Ok(moves) => {
                        // Eşitleme çoğunlukla önceden kenara almıştır; oyuncuya kenarda duranlar söylenir.
                        let n = client::auto_stashed(&mods);
                        if !moves.is_empty() {
                            crate::companion::log(
                                app,
                                &format!("TLauncher: kendi {} mod kenara alındı", moves.len()),
                            );
                        }
                        (Vec::new(), n)
                    }
                    Err(e) => {
                        crate::companion::log(
                            app,
                            &format!("TLauncher: kendi modlar kenara alınamadı: {e}"),
                        );
                        (client::own_mods(&mods), 0)
                    }
                }
            }
        }
        None => (Vec::new(), 0),
    };
    LaunchResult {
        own_mods,
        stashed,
        opened: tlauncher_path(app).is_some_and(|p| tlauncher::open(&p)),
        launcher: Some(Launcher::TLauncher),
        pick: Some(pick),
        was_running,
        direct: client::quickplay_supported(mc_version),
        ..Default::default()
    }
}

/// Eşitleme TLauncher'ın ortak klasöründe oyuncunun kendi modlarını kenara aldıysa günlüğe yazar.
pub fn log_stash(app: &AppHandle, r: &client::SyncResult) {
    if r.stashed > 0 {
        companion::log(
            app,
            &format!("TLauncher: kendi {} mod kenara alındı", r.stashed),
        );
    }
}

/// Launcher'ı açar ve sonucu döner. Prism'de oyun Prism'in komutuyla doğrudan dünyada açılır.
pub fn launch_now(
    app: &AppHandle,
    launcher: Launcher,
    pick: String,
    mc_version: &str,
) -> LaunchResult {
    let result = LaunchResult {
        companion: companion::take_skip(app),
        ..open_game(app, launcher, pick, mc_version)
    };
    // Oyun kapanınca kontrolcü nedenine bakar (TLauncher'da klasörü de geri verir).
    if result.opened {
        crate::doctor::crash::watch_game(app, launcher);
    }
    result
}

fn open_game(app: &AppHandle, launcher: Launcher, pick: String, mc_version: &str) -> LaunchResult {
    if launcher.instance_based() {
        let bridge = bridge_for(app, launcher);
        let opened = bridge.as_ref().is_some_and(|b| b.launch(&pick));
        return LaunchResult {
            opened,
            launcher: Some(launcher),
            pick: Some(pick),
            direct: bridge.is_some_and(|b| b.joins_itself()),
            ..Default::default()
        };
    }
    if launcher == Launcher::TLauncher {
        return launch_tlauncher(app, pick, mc_version);
    }
    let was_running = launch::launcher_running();
    LaunchResult {
        opened: launch::open_launcher(launcher),
        launcher: Some(launcher),
        pick: Some(pick),
        was_running,
        direct: client::quickplay_supported(mc_version),
        ..Default::default()
    }
}

/// Oyunu Launcher'sız açar; olmazsa Launcher'ı açıp nedenini not düşer.
pub fn start_or_fallback(
    app: &AppHandle,
    direct: Option<AppResult<crate::game_cmds::Prepared>>,
    launcher: Launcher,
    pick: String,
    mc_version: &str,
) -> LaunchResult {
    let failed = match direct {
        None => None,
        Some(Ok(p)) => match crate::game_cmds::start(app, p) {
            Ok(()) => {
                // Launcher'sız açılan oyunda da: bitince çöküşe bakılır, TLauncher klasörü geri verilir.
                crate::doctor::crash::watch_game(app, launcher);
                let stashed = match (launcher, minecraft_dir(app)) {
                    (Launcher::TLauncher, Ok(mc)) => client::auto_stashed(&mc.join("mods")),
                    _ => 0,
                };
                return LaunchResult {
                    stashed,
                    launcher: Some(launcher),
                    pick: Some(pick),
                    direct: true,
                    game: true,
                    companion: companion::take_skip(app),
                    ..Default::default()
                };
            }
            Err(e) => Some(e.to_string()),
        },
        Some(Err(e)) => Some(e.to_string()),
    };
    LaunchResult {
        note: failed,
        ..launch_now(app, launcher, pick, mc_version)
    }
}

/// Doğrudan açılacak oyunun sürümü (`mcsm-<ad>`) ve oyun klasörü hazırlanır (dosyalar, Java).
/// `game_dir` yoksa oyuncunun normal `.minecraft`'ı.
pub async fn prepare_direct(
    app: &AppHandle,
    dir: &str,
    game_dir: Option<PathBuf>,
) -> AppResult<crate::game_cmds::Prepared> {
    let mc = minecraft_dir(app)?;
    let game_dir = game_dir.unwrap_or_else(|| mc.clone());
    crate::game_cmds::prepare(app, &mc, &client::quickplay_id(dir), &game_dir).await
}

async fn sync_host_inner(app: &AppHandle, inst: &Instance, solo: bool) -> AppResult<ClientStatus> {
    let server_dir = paths::server_dir(app, &inst.id)?;
    let meta = paths::instance_dir(app, &inst.id)?.join(META_DIR);
    let lv = inst.loader_version.clone().ok_or_else(|| {
        AppError::msg(tx!(
            "{} sürümü bilinmiyor.",
            "The {} version is unknown.",
            inst.loader.label()
        ))
    })?;
    let port = server_port(&server_dir, inst.port);
    let ip = if solo {
        client::solo_addr(&crate::solo::folder(&inst.id))
    } else {
        format!("localhost:{port}")
    };
    let (launcher, mods_dir, shared, pick) = prepare_client(
        app,
        inst.loader,
        &profile_key(&inst.id),
        &inst.name,
        &dir_name(&inst.name, &inst.id),
        &inst.mc_version,
        &lv,
        profile_icon(&server_dir),
        Some((&ip, &inst.name)),
        &mut |_| {},
    )
    .await?;

    // Mod paketinden kurulan dünya: paketin oyuncu dosyaları (ayarlar, kaynak paketleri) bir kez.
    if let Some(game_dir) = mods_dir.parent()
        && let Err(e) = crate::modpack_cmds::apply_client_files(&meta, game_dir, shared)
    {
        background!("Paketin oyuncu dosyaları kopyalanamadı: {e}");
    }

    let server_mods = server_dir.join("mods");
    let list = manifest::build(&server_mods, &mods::load_records(&meta), inst.loader);
    let mut wanted: Vec<Wanted> = if solo {
        // Tek başına: oyunun kendi (tümleşik) sunucusu da çalıştırır; sunucunun bütün modları.
        // Fabric/Forge yalnız sunucuda çalışacağını bildiren modları istemcide yüklemez.
        mods::scan(&server_mods)
            .into_iter()
            .map(|(file, sha1)| Wanted { file, sha1 })
            .collect()
    } else {
        list.iter()
            .map(|m| Wanted {
                file: m.file.clone(),
                sha1: m.sha1.clone(),
            })
            .collect()
    };
    // Shader için kurulan istemci modları (Iris, Sodium…) sunucuda yok; kendi klasörlerinden gelir.
    let (extras, extras_dir) = crate::content_cmds::extras_for(&meta);
    for e in extras {
        if !wanted.iter().any(|w| w.sha1 == e.sha1) {
            wanted.push(e);
        }
    }
    // Oyun içi Cubby: eşlikçi mod (ve listede yoksa Fabric API).
    let has_api = list
        .iter()
        .any(|m| companion::install::is_fabric_api(&m.file, m.project_id.as_deref()));
    let cubby = cubby_files(
        app,
        &inst.name,
        inst.loader,
        &inst.mc_version,
        Some(&lv),
        has_api,
    )
    .await;
    companion::install::add(&mut wanted, &cubby);
    let src = server_mods.clone();
    let result = client::sync(&mods_dir, &inst.id, &wanted, shared, move |w, dest| {
        let from = if let Some(p) = companion::install::source(&cubby, &w.sha1) {
            p
        } else if src.join(&w.file).is_file() {
            src.join(&w.file)
        } else {
            extras_dir.join(&w.file)
        };
        async move {
            std::fs::copy(from, dest)?;
            Ok(())
        }
    })
    .await
    .inspect(|r| crate::client_cmds::log_stash(app, r))?;
    Ok(ClientStatus {
        state: "ok",
        launcher: Some(launcher),
        pick: Some(pick),
        mods: list.len(),
        blocked: result.blocked,
        message: None,
    })
}

/// Ayar açıksa ve dünya modluysa eşitler; hata dünya işlemlerini bozmaz, durum olarak bildirilir.
pub async fn sync_host(app: &AppHandle, id: &str) {
    sync_host_with(app, id, false).await;
}

/// `force`: ayar kapalı olsa da (oyuncu "Başlat ve katıl" dedi). Son durumu döner.
async fn sync_host_with(app: &AppHandle, id: &str, force: bool) -> ClientStatus {
    sync_host_mode(app, id, force, false).await
}

async fn sync_host_mode(app: &AppHandle, id: &str, force: bool, solo: bool) -> ClientStatus {
    let Ok(inst) = instance::get(app, id) else {
        return ClientStatus::default();
    };
    if !inst.loader.is_modded() || !(force || app.state::<SettingsStore>().get().client_sync) {
        let off = ClientStatus {
            state: "off",
            ..Default::default()
        };
        set(app, id, off.clone());
        return off;
    }
    let _guard = SYNC.lock().await;
    set(
        app,
        id,
        ClientStatus {
            state: "working",
            ..Default::default()
        },
    );
    let status = match sync_host_inner(app, &inst, solo).await {
        Ok(s) => s,
        Err(e) => ClientStatus {
            state: "error",
            message: Some(e.to_string()),
            ..Default::default()
        },
    };
    set(app, id, status.clone());
    status
}

/// Host'un kendi dünyasına girmesi için profil: modluda eşitleme, modsuzda düz profil (oyun içi
/// Cubby açıksa Fabric'li). Üçüncü değer: oyun dünyanın kendi klasörüyle mi açılıyor.
async fn prepare_play(app: &AppHandle, inst: &Instance) -> AppResult<(Launcher, String, bool)> {
    let r = prepare_play_inner(app, inst, false).await;
    if let Ok((_, _, own)) = &r {
        open_companion(app, inst, *own, false);
    }
    r
}

/// Oyun içi Cubby: dünyanın oyun klasörüne oturum dosyası (mod oradan bağlanır).
/// `solo`: dünya tek oyunculu açılıyor (mod `solo:<klasör>` ile tanıtır).
pub(crate) fn open_companion(app: &AppHandle, inst: &Instance, own_dir: bool, solo: bool) {
    let (Ok(t), Ok(server_dir)) = (target(app), paths::server_dir(app, &inst.id)) else {
        return;
    };
    let (game_dir, _) = t.dirs(&dir_name(&inst.name, &inst.id), own_dir);
    let port = server_port(&server_dir, inst.port);
    let world = crate::companion::WorldRef {
        kind: "own".into(),
        id: inst.id.clone(),
        name: inst.name.clone(),
    };
    let address = if solo {
        client::solo_addr(&crate::solo::folder(&inst.id))
    } else {
        format!("localhost:{port}")
    };
    if let Err(e) = crate::companion::open_session(app, &game_dir, world, &address) {
        background!("companion: oturum yazılamadı: {e}");
    }
}

pub(crate) async fn prepare_play_inner(
    app: &AppHandle,
    inst: &Instance,
    solo: bool,
) -> AppResult<(Launcher, String, bool)> {
    if inst.loader.is_modded() {
        let s = sync_host_mode(app, &inst.id, true, solo).await;
        return match (s.state, s.launcher, s.pick) {
            ("ok", Some(l), Some(p)) => Ok((l, p, true)),
            _ => Err(AppError::msg(s.message.unwrap_or_else(|| {
                tx!(
                    "Minecraft'ın hazırlanamadı.",
                    "Couldn't prepare your Minecraft."
                )
            }))),
        };
    }
    let server_dir = paths::server_dir(app, &inst.id)?;
    let port = server_port(&server_dir, inst.port);
    let (key, dir, icon, addr) = (
        profile_key(&inst.id),
        dir_name(&inst.name, &inst.id),
        profile_icon(&server_dir),
        if solo {
            client::solo_addr(&crate::solo::folder(&inst.id))
        } else {
            format!("localhost:{port}")
        },
    );
    if let Some((launcher, pick, _)) = prepare_plain_cubby(
        app,
        inst.loader,
        &key,
        &inst.id,
        &inst.name,
        &dir,
        &inst.mc_version,
        &icon,
        &addr,
    )
    .await
    {
        return Ok((launcher, pick, true));
    }
    let (launcher, pick) =
        prepare_plain(app, &key, &inst.name, &dir, &inst.mc_version, &icon, &addr)?;
    Ok((launcher, pick, false))
}

#[derive(Serialize, Clone)]
pub(crate) struct LaunchPayload<'a> {
    pub(crate) id: &'a str,
    pub(crate) result: &'a LaunchResult,
}

/// "Başlat ve katıl": profil sunucu açılırken hazırlanır; sunucu hazır olunca (Done) Launcher açılır.
/// Sunucu durur ya da çökerse vazgeçilir.
pub fn join_after_start(app: &AppHandle, id: &str) {
    let (app, id) = (app.clone(), id.to_string());
    tauri::async_runtime::spawn(async move {
        let Ok(inst) = instance::get(&app, &id) else {
            return;
        };
        let prepared = prepare_play(&app, &inst).await;
        // Oyun Launcher'sız açılabiliyorsa dosyaları sunucu açılırken hazırlanır.
        let direct = match &prepared {
            Ok((launcher, _, own_dir))
                if !launcher.instance_based()
                    && crate::game_cmds::direct_available(&app, &inst.mc_version) =>
            {
                let dir = dir_name(&inst.name, &inst.id);
                let game_dir = match (*own_dir, minecraft_dir(&app)) {
                    (true, Ok(mc)) => Some(client::targets(&mc, *launcher, &dir).0),
                    _ => None,
                };
                Some(prepare_direct(&app, &dir, game_dir).await)
            }
            _ => None,
        };
        let started = std::time::Instant::now();
        loop {
            match app.state::<AppState>().servers.snapshot(&id).status {
                ServerStatus::Running => break,
                ServerStatus::Stopped | ServerStatus::Crashed => return,
                _ if started.elapsed() > JOIN_WAIT => return,
                _ => tokio::time::sleep(std::time::Duration::from_millis(500)).await,
            }
        }
        let result = match prepared {
            Ok((launcher, pick, _)) => {
                start_or_fallback(&app, direct, launcher, pick, &inst.mc_version)
            }
            Err(e) => LaunchResult {
                error: Some(e.to_string()),
                ..Default::default()
            },
        };
        let _ = app.emit(
            EVENT_LAUNCH,
            LaunchPayload {
                id: &id,
                result: &result,
            },
        );
    });
}

/// TLauncher: oyuncunun ortak `mods`'taki kendi modlarını kenara alır (modlu dünyayla çakışmasın).
#[tauri::command]
pub fn stash_own_mods(app: AppHandle) -> AppResult<usize> {
    if crate::join::client::minecraft_running() {
        return Err(AppError::msg(tx!(
            "Minecraft açık; önce oyunu kapat.",
            "Minecraft is running; close the game first."
        )));
    }
    client::stash_own(&minecraft_dir(&app)?.join("mods"))
}

/// Kenara alınan kendi modlarını geri koyar.
#[tauri::command]
pub fn restore_own_mods(app: AppHandle) -> AppResult<usize> {
    if crate::join::client::minecraft_running() {
        return Err(AppError::msg(tx!(
            "Minecraft açık; önce oyunu kapat.",
            "Minecraft is running; close the game first."
        )));
    }
    client::restore_own(&minecraft_dir(&app)?.join("mods"))
}

/// Dünya silinince profili ve doğrudan bağlanan sürümü kaldırır (oyun klasörüne dokunulmaz).
pub fn forget_world(app: &AppHandle, inst: &Instance) {
    let dir = dir_name(&inst.name, &inst.id);
    // Tek başına oynamanın kayıt bağlantısı (dünyanın kendi klasörü de oyunun ortak klasörü de).
    if let Ok(t) = target(app) {
        crate::solo::unlink(&t.dirs(&dir, true).0.join("saves"), &inst.id);
        crate::solo::unlink(&t.dirs(&dir, false).0.join("saves"), &inst.id);
    }
    for b in bridges(app) {
        b.forget(&dir);
    }
    let Ok(mc) = minecraft_dir(app) else {
        return;
    };
    client::remove_version(&mc, &client::quickplay_id(&dir));
    if client::detect_launcher(&mc) == Some(Launcher::Official) {
        let _ = client::edit_profiles(&mc, |root| {
            client::remove_profile(root, &profile_key(&inst.id));
        });
    }
}

pub fn spawn_sync(app: &AppHandle, id: &str) {
    let (app, id) = (app.clone(), id.to_string());
    tauri::async_runtime::spawn(async move { sync_host(&app, &id).await });
}

#[derive(serde::Deserialize)]
struct StatusPayload {
    id: String,
    status: String,
}

/// Dünya açılınca da eşitle: TLauncher'ın ortak klasöründe o dünyanın modları etkin olsun.
pub fn install(app: &AppHandle) {
    let handle = app.clone();
    app.listen_any(EVENT_STATUS, move |event| {
        if let Ok(p) = serde_json::from_str::<StatusPayload>(event.payload())
            && p.status == "starting"
        {
            spawn_sync(&handle, &p.id);
        }
    });
}

#[tauri::command]
pub fn client_status(states: State<'_, ClientStates>, id: String) -> ClientStatus {
    states
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&id)
        .cloned()
        .unwrap_or_default()
}

#[tauri::command]
pub async fn client_resync(app: AppHandle, id: String) -> AppResult<()> {
    paths::validate_id(&id)?;
    sync_host(&app, &id).await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        assert_eq!(profile_key("abc"), "mcsm-abc");
        assert_eq!(profile_name("Test"), "Test · Cubby");
        assert_eq!(
            dir_name("Kardeşlerle survival", "3a08f417-66fc"),
            "kardeslerle-survival-3a08f417"
        );
    }
}
