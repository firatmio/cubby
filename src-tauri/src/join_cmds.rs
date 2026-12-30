//! Davet oluşturma (host) ve davetle katılma (katılımcı) komutları.

use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Listener, Manager, State};

use crate::client::manifest::{self, ClientMod, Need};
use crate::commands::{AppState, server_port};
use crate::error::{AppError, AppResult};
use crate::invite::{INVITE_VERSION, Invite, new_token};
use crate::join::{JoinManager, JoinStatus, JoinedWorld, client, servers_dat};
use crate::loaders::LoaderKind;
use crate::mods;
use crate::p2p::protocol::{Reply, StreamHeader, StreamKind};
use crate::p2p::{Decide, Decision, Guard, P2p};
use crate::players_guard::{self, Check};
use crate::server::ServerStatus;
use crate::sessions::META_DIR;
use crate::settings::SettingsStore;
use crate::short_invite::{self, ShortInvite};
use crate::{instance, paths};

type Joins<'a> = State<'a, Arc<JoinManager>>;

/// Uygulama açılırken link ile gelen, arayüz hazır olunca alınacak davet.
#[derive(Default)]
pub struct PendingInvite(pub Mutex<Option<String>>);

/// Davetle gelen oyuncunun girişi: cihaz yasaklıysa ya da (premium olmayan dünyada) ad başka bir
/// cihaza ya da dünyanın sahibine aitse oyuncu bir mesajla geri çevrilir (`players_guard`).
fn login_guard(
    app: &AppHandle,
    server_dir: &std::path::Path,
    meta: &std::path::Path,
    peer: &str,
) -> Guard {
    let offline = crate::properties::Properties::load(server_dir)
        .ok()
        .and_then(|p| p.get_bool("online-mode"))
        == Some(false);
    let host = crate::invite_live::player_name(app);
    let (meta, device) = (meta.to_path_buf(), peer.to_string());
    Arc::new(move |name: &str| {
        let check = players_guard::update(&meta, |ids| {
            ids.check(
                name,
                &device,
                offline,
                host.as_deref(),
                crate::util::now_ms(),
            )
        })
        .unwrap_or_else(|e| {
            // Kayıt yazılamazsa arkadaşlar dışarıda kalmasın; yasak yine okunur.
            background!("Kimlik kaydı yazılamadı: {e}");
            if players_guard::load(&meta)
                .banned
                .iter()
                .any(|b| b.device == device)
            {
                Check::Banned
            } else {
                Check::Pass
            }
        });
        match check {
            Check::Pass => None,
            Check::NameTaken => Some(
                tx!(
                    "Bu ad başka bir arkadaşının cihazına bağlı. Dünyanın sahibinden bağı kaldırmasını iste ya da başka bir adla gir.",
                    "This name belongs to another friend's device. Ask the world's owner to remove the link, or join with a different name."
                )
                .to_string(),
            ),
            Check::Banned => Some(
                tx!(
                    "Bu dünyaya girmen engellendi.",
                    "You've been banned from this world."
                )
                .to_string(),
            ),
        }
    })
}

/// Host: gelen bir akışı kabul eder mi; neye (Minecraft portu, mod listesi, mod dosyası) yönlendirilir?
pub fn host_decider(app: AppHandle) -> Decide {
    Arc::new(move |h: &StreamHeader, peer: &str| {
        // Ortak dünyayı bir üye açtıysa arkadaşlar sahibin davetiyle gelir: dünya kimliği sahibinki,
        // burada karşılığı o dünyanın yerel kopyası.
        let Some(inst) = instance::get(&app, &h.world).ok().or_else(|| {
            instance::list(&app)
                .into_iter()
                .find(|i| i.shared.as_ref().is_some_and(|s| s.origin_world == h.world))
        }) else {
            return Decision::Reply(Reply::Denied);
        };
        if inst.invite_token.as_deref() != Some(h.token.as_str()) {
            return Decision::Reply(Reply::Denied);
        }
        let (Ok(server_dir), Ok(inst_dir)) = (
            paths::server_dir(&app, &inst.id),
            paths::instance_dir(&app, &inst.id),
        ) else {
            return Decision::Reply(Reply::Denied);
        };
        let running =
            app.state::<AppState>().servers.snapshot(&inst.id).status == ServerStatus::Running;
        let modded = inst.loader.is_modded();
        let server_mods = server_dir.join("mods");
        let meta = inst_dir.join(META_DIR);
        // Mod paketinin yalnız oyuncuda çalışan modları sunucuda yok; ekstralardan gider.
        let extras = meta.join(crate::content::EXTRAS_DIR);
        // Paketin ve Keşfet'ten kurulan yalnız oyuncuda çalışan modlar: arkadaşa "önerilen".
        let pack_client = || {
            let r = crate::content::Record::load(&meta);
            r.pack_client
                .into_iter()
                .chain(r.own_mods)
                .collect::<Vec<_>>()
        };
        let list = |full: bool| {
            if !modded {
                return Vec::new();
            }
            let mut list =
                manifest::build_with(&server_mods, &mods::load_records(&meta), inst.loader, full);
            for m in manifest::pack_client(&extras, &pack_client(), full) {
                if !list.iter().any(|x| x.sha1 == m.sha1 || x.file == m.file) {
                    list.push(m);
                }
            }
            list
        };
        let light = || list(false);
        // Arkadaşta da aynı arka plan ve güncel davet kodu görünsün.
        let cover_file = meta.join(crate::covers::COVER_FILE);
        let cover = inst
            .cover
            .as_ref()
            .filter(|_| cover_file.is_file())
            .map(|c| c.version);
        let code = inst
            .short_invite
            .as_ref()
            .filter(|s| Some(&s.token) == inst.invite_token.as_ref())
            .map(|s| short_invite::format(&s.code));
        let ok = |mods_rev| Reply::Ok {
            running,
            name: inst.name.clone(),
            mods_rev,
            cover,
            code: code.clone(),
        };
        match h.kind {
            StreamKind::Ping => Decision::Reply(ok(modded.then(|| manifest::rev(&light())))),
            StreamKind::Tcp if running => Decision::Tcp(
                ok(None),
                server_port(&server_dir, inst.port),
                Some(login_guard(&app, &server_dir, &meta, peer)),
            ),
            StreamKind::Tcp => Decision::Reply(Reply::Offline),
            StreamKind::Manifest => Decision::Body(
                ok(None),
                serde_json::to_vec(&list(true)).unwrap_or_default(),
            ),
            StreamKind::Cover if cover.is_some() => Decision::File(ok(None), cover_file.clone()),
            StreamKind::Cover => Decision::Reply(Reply::Denied),
            // Ortak dünyanın kendisi: yalnız gruptaki cihazlara, son neslin tutarlı kopyasından.
            StreamKind::WorldManifest | StreamKind::WorldBlocks | StreamKind::WorldRead => {
                let member = inst.shared.as_ref().is_some_and(|s| {
                    app.state::<crate::shared::host::Groups>()
                        .is_member(&s.code, peer)
                });
                match member {
                    true => crate::shared::Store::for_instance(&inst_dir).serve(h, ok(None)),
                    false => Decision::Reply(Reply::Denied),
                }
            }
            StreamKind::File => {
                // Yalnız oyuncuya giden listedeki, güvenli adlı bir dosya.
                let allowed = h
                    .file
                    .as_deref()
                    .and_then(mods::sanitize_filename)
                    .filter(|f| light().iter().any(|m| &m.file == f));
                match allowed {
                    Some(f) if server_mods.join(&f).is_file() => {
                        Decision::File(ok(None), server_mods.join(f))
                    }
                    Some(f) => Decision::File(ok(None), extras.join(f)),
                    None => Decision::Reply(Reply::Denied),
                }
            }
        }
    })
}

/// Paylaşılan tek şey kısa kod (`K7M-2QX`) ya da onun web linki; alınamadıysa ikisi de `None`.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct InviteLinks {
    short: Option<String>,
    web: Option<String>,
}

/// Kısa kod kendiliğinden yenilendi (süresi dolmuştu): açık panel güncellensin.
pub const EVENT_SHORT: &str = "invite://short";

#[derive(Serialize, Clone)]
struct ShortPayload {
    id: String,
    links: InviteLinks,
}

pub(crate) fn invite_of(app: &AppHandle, inst: &instance::Instance) -> Invite {
    Invite {
        v: INVITE_VERSION,
        name: inst.name.chars().take(64).collect(),
        host: app.state::<Arc<P2p>>().id(),
        world: inst.id.clone(),
        token: inst.invite_token.clone().unwrap_or_default(),
        loader: inst.loader,
        mc_version: inst.mc_version.clone(),
        loader_version: inst.loader_version.clone(),
        lan: app.state::<Arc<P2p>>().lan_addrs(),
    }
}

fn links(short: Option<&str>) -> InviteLinks {
    InviteLinks {
        short: short.map(short_invite::format),
        web: short.map(short_invite::web_link),
    }
}

/// Davet sunucusundan yeni kısa kod alır ve dünyaya kaydeder.
async fn new_short(app: &AppHandle, id: &str, invite: &Invite) -> AppResult<String> {
    let http = app.state::<AppState>().http.clone();
    let (code, owner) = short_invite::create(&http, &invite.encode()).await?;
    let dir = paths::instance_dir(app, id)?;
    let token = invite.token.clone();
    let saved = code.clone();
    instance::modify(&dir, move |i| {
        i.short_invite = Some(ShortInvite {
            code: saved,
            owner,
            token,
            cover_sent: None,
            meta_sent: None,
            status_sent: None,
        });
        Ok(())
    })?;
    // Davet sayfasının adı, kapağı ve mod sayısı.
    crate::invite_live::spawn_meta(app, id);
    Ok(code)
}

/// Kayıtlı kısa kodun süresini (ve içindeki dünya adını) tazeler; sunucuda yoksa yenisini alır.
/// Dönen: değiştiyse yeni kod.
async fn refresh_short(app: &AppHandle, id: &str) -> AppResult<Option<String>> {
    let inst = instance::get(app, id)?;
    let Some(s) = inst
        .short_invite
        .clone()
        .filter(|s| Some(&s.token) == inst.invite_token.as_ref())
    else {
        return Ok(None);
    };
    let invite = invite_of(app, &inst);
    let http = app.state::<AppState>().http.clone();
    if short_invite::refresh(&http, &s, &invite.encode()).await? {
        crate::invite_live::spawn_meta(app, id);
        return Ok(None);
    }
    Ok(Some(new_short(app, id, &invite).await?))
}

/// Arka planda tazeler; kod değiştiyse açık panele bildirir. Hatalar yalnız günlüğe.
pub fn spawn_refresh(app: &AppHandle, id: &str) {
    let (app, id) = (app.clone(), id.to_string());
    tauri::async_runtime::spawn(async move {
        match refresh_short(&app, &id).await {
            Ok(Some(code)) => {
                let links = links(Some(&code));
                let _ = app.emit(EVENT_SHORT, ShortPayload { id, links });
            }
            Ok(None) => {}
            Err(e) => background!("Kısa davet kodu tazelenemedi: {e}"),
        }
    });
}

/// Dünya açılınca kısa kodu tazeler: kullanılan dünyaların kodu 60 günde düşmez.
pub fn install_refresh(app: &AppHandle) {
    #[derive(serde::Deserialize)]
    struct StatusPayload {
        id: String,
        status: String,
    }
    let handle = app.clone();
    app.listen_any(crate::server::EVENT_STATUS, move |event| {
        if let Ok(p) = serde_json::from_str::<StatusPayload>(event.payload())
            && p.status == "running"
        {
            spawn_refresh(&handle, &p.id);
        }
    });
}

pub(crate) async fn invite_for(app: &AppHandle, id: &str, reset: bool) -> AppResult<InviteLinks> {
    let dir = paths::instance_dir(app, id)?;
    let old = instance::get(app, id)?.short_invite;
    let inst = instance::modify(&dir, |i| {
        if reset || i.invite_token.is_none() {
            i.invite_token = Some(new_token());
        }
        Ok(())
    })?;
    let invite = invite_of(app, &inst);
    // Yenilemede eski kısa kod sunucudan silinir (olmazsa 60 günde kendiliğinden düşer).
    if reset && let Some(old) = old {
        let http = app.state::<AppState>().http.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(e) = short_invite::delete(&http, &old).await {
                background!("Eski kısa davet kodu silinemedi: {e}");
            }
        });
    }
    let current = inst
        .short_invite
        .as_ref()
        .filter(|s| !reset && Some(&s.token) == inst.invite_token.as_ref())
        .map(|s| s.code.clone());
    let short = match current {
        Some(code) => {
            spawn_refresh(app, id);
            Some(code)
        }
        None => match new_short(app, id, &invite).await {
            Ok(code) => Some(code),
            // Davet sunucusuna ulaşılamadı: panel söyler, "Tekrar dene" yeniden ister.
            Err(e) => {
                background!("Kısa davet kodu alınamadı: {e}");
                None
            }
        },
    };
    Ok(links(short.as_deref()))
}

#[tauri::command]
pub async fn create_invite(app: AppHandle, id: String) -> AppResult<InviteLinks> {
    invite_for(&app, &id, false).await
}

/// Yeni anahtar üretir; eski linkler ve kodlar geçersiz olur.
#[tauri::command]
pub async fn reset_invite(app: AppHandle, id: String) -> AppResult<InviteLinks> {
    if instance::get(&app, &id)?.shared.is_some() {
        return Err(AppError::msg(tx!(
            "Ortak dünyanın kodu yenilenemez: arkadaşların bu kodla dünyayı açıyor. Önce ortak dünyayı kapat.",
            "A shared world's code can't be renewed: your friends open the world with it. Turn off sharing first."
        )));
    }
    invite_for(&app, &id, true).await
}

/// "Profilimde göster": dünya sahibin Cubby profilinde (`/u/ad`) listelensin mi. Davet sayfası
/// bilgileriyle birlikte sunucuya gider (`invite.attach`).
#[tauri::command]
pub fn instance_set_profile_listed(
    app: AppHandle,
    id: String,
    listed: bool,
) -> AppResult<instance::Instance> {
    let inst = instance::modify(&paths::instance_dir(&app, &id)?, |i| {
        i.show_on_profile = listed;
        Ok(())
    })?;
    crate::invite_live::spawn_meta(&app, &id);
    Ok(inst)
}

/// Katıl penceresi açılınca: panoda davet kodu ya da linki varsa yalnız kodu döner (panonun geri
/// kalanı arayüze gitmez).
#[tauri::command]
pub fn clipboard_invite_code() -> Option<String> {
    let text = arboard::Clipboard::new().ok()?.get_text().ok()?;
    short_invite::find_in_text(&text)
}

/// Sağ tık menüsündeki Yapıştır: panodaki yazı. Yalnız oyuncu o düğmeye basınca çağrılır.
#[tauri::command]
pub fn clipboard_text() -> Option<String> {
    arboard::Clipboard::new().ok()?.get_text().ok()
}

/// Kısa kod, web linki, uzun kod ya da `cubby://` linki → davet.
async fn invite_from(app: &AppHandle, input: &str) -> AppResult<Invite> {
    let invite = match short_invite::normalize(input) {
        Some(code) => {
            let http = app.state::<AppState>().http.clone();
            Invite::parse(&short_invite::resolve(&http, &code).await?)?
        }
        None => Invite::parse(input)?,
    };
    // Katılmadan önceki yoklama da yerel adresi denesin.
    app.state::<Arc<P2p>>().set_lan(&invite.host, &invite.lan);
    Ok(invite)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InvitePreview {
    name: String,
    loader: LoaderKind,
    mc_version: String,
    loader_version: Option<String>,
    /// Host'a ulaşıldı mı, dünyası açık mı.
    status: JoinStatus,
    /// Bu bilgisayarın kendi dünyası.
    own: bool,
    /// Kendi dünyasıysa kimliği ("Dünyana git").
    own_world: Option<String>,
    /// Daha önce katılınmış (güncellenecek).
    already_joined: bool,
    /// Oyunu açacak launcher (Prism'de sürümü Prism indirir).
    launcher: Option<crate::client::Launcher>,
    minecraft_dir: Option<String>,
    minecraft_running: bool,
    required_version: String,
    version_installed: bool,
    /// Modlu dünyada oyuncuda eksik modlar (arkadaşına ulaşılabildiyse).
    mods: Option<ModCheck>,
    mods_error: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ModItem {
    title: String,
    size: u64,
}

/// Modrinth'te olmayan, ev sahibinin bilgisayarından gelecek bir mod (oyuncu onaylamalı).
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HostMod {
    title: String,
    size: u64,
    sha1: String,
    /// Yalnız önerilen modlar kurulursa gelir.
    recommended: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ModCheck {
    launcher: Option<crate::client::Launcher>,
    /// Olmadan girilemeyecek, eksik olanlar.
    required: Vec<ModItem>,
    /// Önerilen, eksik olanlar.
    recommended: Vec<ModItem>,
    /// Eksiklerden Modrinth'te olmayan ve henüz onaylanmamış olanlar.
    from_host: Vec<HostMod>,
}

/// Modrinth'te birebir aynı dosyası (sha1 ve sha512) olan modların indirme adresi (sha1 → url).
/// Ev sahibinin yazdığı `version_id`'ye güvenilmez; dosya özetiyle aranır. Modrinth'e
/// ulaşılamazsa boş döner: hepsi ev sahibinden sayılır (güvenli taraf).
async fn modrinth_urls(
    http: &reqwest::Client,
    list: &[ClientMod],
) -> std::collections::HashMap<String, String> {
    let sha1s: Vec<String> = list.iter().map(|m| m.sha1.clone()).collect();
    let found = crate::modrinth::Modrinth::new(http)
        .version_files(&sha1s)
        .await
        .unwrap_or_default();
    modrinth_matches(list, &found)
}

fn modrinth_matches(
    list: &[ClientMod],
    found: &std::collections::HashMap<String, crate::modrinth::Version>,
) -> std::collections::HashMap<String, String> {
    list.iter()
        .filter_map(|m| {
            let f = found.get(&m.sha1)?.files.iter().find(|f| {
                f.hashes.sha1.eq_ignore_ascii_case(&m.sha1)
                    && f.hashes.sha512.eq_ignore_ascii_case(&m.sha512)
            })?;
            Some((m.sha1.clone(), f.url.clone()))
        })
        .collect()
}

/// Bir modun nereden ineceği.
#[derive(Debug, PartialEq)]
enum ModSource {
    Modrinth(String),
    Host,
    /// Modrinth'te yok ve oyuncu onaylamadı: indirilmez.
    Refused,
}

fn mod_source(
    sha1: &str,
    urls: &std::collections::HashMap<String, String>,
    trusted: &[String],
) -> ModSource {
    if let Some(url) = urls.get(sha1) {
        ModSource::Modrinth(url.clone())
    } else if trusted.iter().any(|t| t.eq_ignore_ascii_case(sha1)) {
        ModSource::Host
    } else {
        ModSource::Refused
    }
}

/// Onay isteyen hata: arayüz bu kodla onay penceresini gösterir.
fn unconfirmed_error() -> AppError {
    AppError::msg(format!(
        "[HOST_MODS] {}",
        tx!(
            "Bazı modlar Modrinth'ten değil, arkadaşının bilgisayarından geliyor. Kurmadan önce onaylaman gerekiyor.",
            "Some mods come from your friend's computer, not Modrinth. You need to confirm them before they're installed."
        )
    ))
}

/// Kurulacak modlardan Modrinth'te olmayan ve onaylanmamış olanlar `trust`'ta yoksa hata.
/// Onaylananlar (yalnız gerçekten gereken ve listede gösterilenler) döner.
fn confirm_host_mods(pending: &[HostMod], trust: &[String]) -> AppResult<Vec<String>> {
    if pending
        .iter()
        .any(|m| !trust.iter().any(|t| t.eq_ignore_ascii_case(&m.sha1)))
    {
        return Err(unconfirmed_error());
    }
    Ok(pending.iter().map(|m| m.sha1.clone()).collect())
}

/// Katılınan dünyanın profil anahtarı/klasörü: host + dünyadan türetilir (önizlemede de aynı çıkar).
pub(crate) fn join_key(host: &str, world: &str) -> String {
    crate::hash::hash_bytes(
        crate::hash::HashAlgo::Sha1,
        format!("{host}:{world}").as_bytes(),
    )[..12]
        .to_string()
}

/// Oyuncunun hedef mods klasöründe (profil ya da TLauncher ortak klasörü) olmayanlar.
fn missing_mods(
    app: &AppHandle,
    name: &str,
    host: &str,
    world: &str,
    list: &[ClientMod],
    urls: &std::collections::HashMap<String, String>,
    trusted: &[String],
) -> ModCheck {
    let target = crate::client_cmds::target(app).ok();
    let launcher = target.as_ref().map(crate::client_cmds::Target::launcher);
    let have: std::collections::HashSet<String> = match &target {
        Some(t) => {
            let dir = crate::client_cmds::dir_name(name, &join_key(host, world));
            let (_, mods_dir) = t.dirs(&dir, true);
            let mut have: std::collections::HashSet<String> =
                mods::scan(&mods_dir).into_iter().map(|(_, s)| s).collect();
            have.extend(
                mods::scan(&mods_dir.join("_disabled"))
                    .into_iter()
                    .map(|(_, s)| s),
            );
            have
        }
        None => Default::default(),
    };
    let item = |m: &ClientMod| ModItem {
        title: m.title.clone(),
        size: m.size,
    };
    let from_host = list
        .iter()
        .filter(|m| !have.contains(&m.sha1))
        .filter(|m| mod_source(&m.sha1, urls, trusted) == ModSource::Refused)
        .map(|m| HostMod {
            title: m.title.clone(),
            size: m.size,
            sha1: m.sha1.clone(),
            recommended: m.need == Need::Recommended,
        })
        .collect();
    ModCheck {
        launcher,
        from_host,
        required: list
            .iter()
            .filter(|m| m.need == Need::Required && !have.contains(&m.sha1))
            .map(item)
            .collect(),
        recommended: list
            .iter()
            .filter(|m| m.need == Need::Recommended && !have.contains(&m.sha1))
            .map(item)
            .collect(),
    }
}

fn minecraft_dir(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.state::<SettingsStore>()
        .minecraft_dir()
        .filter(|d| d.is_dir())
}

#[tauri::command]
pub async fn preview_invite(
    app: AppHandle,
    joins: Joins<'_>,
    code: String,
) -> AppResult<InvitePreview> {
    let invite = invite_from(&app, &code).await?;
    let p2p = app.state::<Arc<P2p>>().inner().clone();
    let own = invite.host == p2p.id();
    let status = if own {
        JoinStatus::default()
    } else {
        let host = invite
            .host
            .parse()
            .map_err(|_| AppError::msg(tx!("Davet bozuk.", "Broken invite.")))?;
        crate::join::status_from(p2p.ping(host, &invite.world, &invite.token).await)
    };
    let (mods, mods_error) = if !own && invite.loader.is_modded() && status.reachable == Some(true)
    {
        let host = invite
            .host
            .parse()
            .map_err(|_| AppError::msg(tx!("Davet bozuk.", "Broken invite.")))?;
        match p2p.manifest(host, &invite.world, &invite.token).await {
            Ok(list) => {
                let urls = modrinth_urls(&app.state::<AppState>().http, &list).await;
                let trusted = joins
                    .find(&invite.host, &invite.world)
                    .await
                    .map(|w| w.trusted)
                    .unwrap_or_default();
                (
                    Some(missing_mods(
                        &app,
                        &invite.name,
                        &invite.host,
                        &invite.world,
                        &list,
                        &urls,
                        &trusted,
                    )),
                    None,
                )
            }
            Err(e) => (None, Some(e.to_string())),
        }
    } else {
        (None, None)
    };
    let bridge = match crate::client_cmds::target(&app) {
        Ok(crate::client_cmds::Target::Instance(b)) => Some(b),
        _ => None,
    };
    let mc = match &bridge {
        Some(b) => Some(b.instances_root()),
        None => minecraft_dir(&app),
    };
    let required = client::required_version(
        invite.loader,
        &invite.mc_version,
        invite.loader_version.as_deref(),
    );
    Ok(InvitePreview {
        already_joined: joins.find(&invite.host, &invite.world).await.is_some(),
        launcher: crate::client_cmds::target(&app).ok().map(|t| t.launcher()),
        version_installed: bridge.is_some()
            || mc
                .as_deref()
                .is_some_and(|d| client::version_installed(d, &required)),
        minecraft_dir: mc.map(|d| d.display().to_string()),
        minecraft_running: client::minecraft_running(),
        required_version: required,
        name: invite.name,
        loader: invite.loader,
        mc_version: invite.mc_version,
        loader_version: invite.loader_version,
        status,
        own_world: own.then(|| invite.world.clone()),
        own,
        mods,
        mods_error,
    })
}

/// Sunucu listesinin yazılacağı klasör: modlar kurulduysa profilin oyun klasörü, değilse ana klasör.
fn entry_dir(app: &AppHandle, w: &JoinedWorld) -> Option<std::path::PathBuf> {
    w.game_dir
        .as_ref()
        .map(std::path::PathBuf::from)
        .filter(|d| d.is_dir())
        .or_else(|| minecraft_dir(app))
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ProgressPayload<'a> {
    id: &'a str,
    title: &'a str,
    index: usize,
    count: usize,
}

pub const EVENT_PROGRESS: &str = "join://progress";

/// Arkadaşın dünyasının modlarını oyuncunun Minecraft'ına kurar: mod altyapısı + profil + modlar.
/// Önce Modrinth'ten (sha512 listeyle eşleşmeli), yoksa arkadaşın bilgisayarından indirilir.
async fn install_client_mods(
    app: &AppHandle,
    w: &JoinedWorld,
    list: Vec<ClientMod>,
    with_recommended: bool,
) -> AppResult<JoinedWorld> {
    let wanted_mods: Vec<ClientMod> = list
        .iter()
        .filter(|m| m.need == Need::Required || with_recommended)
        .cloned()
        .collect();
    let lv = w.loader_version.clone().ok_or_else(|| {
        AppError::msg(tx!(
            "Arkadaşının {} sürümü bilinmiyor.",
            "Your friend's {} version is unknown.",
            w.loader.label()
        ))
    })?;
    let key = join_key(&w.host, &w.world);
    let count = wanted_mods.len();
    let mut announced = false;
    let (launcher, mods_dir, shared, pick) = crate::client_cmds::prepare_client(
        app,
        w.loader,
        &format!("mcsm-join-{key}"),
        &w.name,
        &crate::client_cmds::dir_name(&w.name, &key),
        &w.mc_version,
        &lv,
        "Furnace".into(),
        Some((&w.address(), &w.name)),
        // NeoForge/Forge installer'ı çalışırken (birkaç dakika) pencere boş kalmasın.
        &mut |_| {
            if !announced {
                announced = true;
                let _ = app.emit(
                    EVENT_PROGRESS,
                    ProgressPayload {
                        id: &w.id,
                        title: w.loader.label(),
                        index: 0,
                        count,
                    },
                );
            }
        },
    )
    .await?;
    let game_dir = match launcher {
        crate::client::Launcher::TLauncher => None,
        _ => mods_dir.parent().map(|p| p.display().to_string()),
    };

    let mut wanted: Vec<crate::client::Wanted> = wanted_mods
        .iter()
        .map(|m| crate::client::Wanted {
            file: m.file.clone(),
            sha1: m.sha1.clone(),
        })
        .collect();
    // Bu dünya için kurduğun shader modları (Iris, Sodium…) arkadaşının listesinde yok; kendi
    // klasörlerinden kopyalanır, eşitleme onları silmez.
    let (extras, extras_dir) = crate::content_cmds::joined_dir(app, &w.id)
        .map(|d| crate::content_cmds::extras_for(&d))
        .unwrap_or_default();
    for e in &extras {
        if !wanted.iter().any(|x| x.sha1 == e.sha1) {
            wanted.push(e.clone());
        }
    }
    // Oyun içi Cubby: eşlikçi mod (ve listede yoksa Fabric API).
    let has_api = wanted_mods
        .iter()
        .any(|m| crate::companion::install::is_fabric_api(&m.file, m.project_id.as_deref()));
    let cubby = Arc::new(
        crate::client_cmds::cubby_files(app, &w.name, w.loader, &w.mc_version, Some(&lv), has_api)
            .await,
    );
    crate::companion::install::add(&mut wanted, &cubby);
    let extras = Arc::new(extras);
    let http = app.state::<AppState>().http.clone();
    let p2p = app.state::<Arc<P2p>>().inner().clone();
    let host: iroh::EndpointId = w
        .host
        .parse()
        .map_err(|_| AppError::msg(tx!("Davet bozuk.", "Broken invite.")))?;
    let (world, token, id) = (w.world.clone(), w.token.clone(), w.id.clone());
    let urls = Arc::new(modrinth_urls(&http, &wanted_mods).await);
    let trusted = Arc::new(w.trusted.clone());
    let all = Arc::new(wanted_mods);
    let mut index = 0usize;
    let app2 = app.clone();
    crate::client::sync(&mods_dir, &key, &wanted, shared, move |want, dest| {
        let (urls, trusted) = (urls.clone(), trusted.clone());
        let (http, p2p, all, world, token, id, app) = (
            http.clone(),
            p2p.clone(),
            all.clone(),
            world.clone(),
            token.clone(),
            id.clone(),
            app2.clone(),
        );
        let extra = crate::companion::install::source(&cubby, &want.sha1).or_else(|| {
            extras
                .iter()
                .any(|e| e.sha1 == want.sha1)
                .then(|| extras_dir.join(&want.file))
        });
        index += 1;
        let i = index;
        async move {
            if let Some(from) = extra {
                std::fs::copy(from, &dest)?;
                return Ok(());
            }
            let m = all
                .iter()
                .find(|m| m.sha1 == want.sha1)
                .cloned()
                .ok_or_else(|| {
                    AppError::msg(tx!("Mod listede yok.", "That mod isn't in the list."))
                })?;
            let _ = app.emit(
                EVENT_PROGRESS,
                ProgressPayload {
                    id: &id,
                    title: &m.title,
                    index: i,
                    count,
                },
            );
            // Modrinth'te aynı dosya varsa oradan (doğrulanmış, arkadaşının bağlantısını yormaz).
            // Yoksa yalnız oyuncunun onayladığı jar arkadaşının bilgisayarından gelir.
            match mod_source(&m.sha1, &urls, &trusted) {
                ModSource::Modrinth(url) => {
                    return crate::download::download_file(
                        &http,
                        &url,
                        &dest,
                        Some((crate::hash::HashAlgo::Sha512, &m.sha512)),
                        |_, _| {},
                    )
                    .await
                    .map(|_| ());
                }
                ModSource::Refused => return Err(unconfirmed_error()),
                ModSource::Host => {}
            }
            p2p.fetch_file(host, &world, &token, &m.file, &dest, m.size)
                .await?;
            let got =
                crate::hash::hash_bytes(crate::hash::HashAlgo::Sha512, &std::fs::read(&dest)?);
            if got != m.sha512 {
                let _ = std::fs::remove_file(&dest);
                return Err(AppError::msg(tx!(
                    "{} doğrulanamadı (hash tutmadı).",
                    "Couldn't verify {} (hash mismatch).",
                    m.title
                )));
            }
            Ok(())
        }
    })
    .await
    .inspect(|r| crate::client_cmds::log_stash(app, r))?;

    let rev = manifest::rev(&list);
    app.state::<Arc<JoinManager>>()
        .update(&w.id, |x| {
            x.profile = Some(pick);
            x.game_dir = game_dir;
            x.mods_rev = Some(rev);
            x.with_recommended = with_recommended;
        })
        .await
}

/// Modlu dünyaya oyun içi Cubby eklenecek mi (eklenemiyorsa nedeni günlüğe ve oyuncuya gider).
fn wants_cubby(app: &AppHandle, w: &JoinedWorld) -> bool {
    w.loader.is_modded()
        && crate::companion::install::wants(
            app,
            w.loader,
            &w.mc_version,
            w.loader_version.as_deref(),
        )
}

fn add_server_entry(app: &AppHandle, w: &JoinedWorld, force: bool) -> AppResult<()> {
    if !force && client::minecraft_running() {
        return Err(AppError::msg(tx!(
            "Minecraft açık. Kapatmazsan sunucu listesine eklediğimiz kayıt silinebilir; önce oyunu kapat.",
            "Minecraft is running. If you don't close it, the server-list entry we added may be lost; close the game first."
        )));
    }
    let dir = entry_dir(app, w).ok_or_else(|| {
        AppError::msg(tx!(
            "Minecraft klasörü bulunamadı. Ayarlar'dan Minecraft klasörünü seç.",
            "Minecraft folder not found. Choose your Minecraft folder in Settings."
        ))
    })?;
    let mut root = servers_dat::read(&dir)?;
    servers_dat::upsert(&mut root, &w.address(), &w.name);
    servers_dat::write(&dir, &root)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinedView {
    world: JoinedWorld,
    status: JoinStatus,
    address: String,
}

async fn view(joins: &JoinManager, w: JoinedWorld) -> JoinedView {
    JoinedView {
        status: joins.status(&w.id).await,
        address: w.address(),
        world: w,
    }
}

/// Onaydan sonra: kaydet, dinlemeye başla, Minecraft sunucu listesine ekle.
#[tauri::command]
pub async fn join_world(
    app: AppHandle,
    joins: Joins<'_>,
    code: String,
    force: bool,
    install_recommended: bool,
    trust: Vec<String>,
) -> AppResult<JoinedView> {
    let invite = invite_from(&app, &code).await?;
    if invite.host == app.state::<Arc<P2p>>().id() {
        return Err(AppError::msg(tx!(
            "Bu kod senin kendi dünyanın. Arkadaşlarına gönder; sen dünyana Oyna'dan girebilirsin.",
            "This code is for your own world. Send it to your friends; you can jump in from Play."
        )));
    }
    if !force && client::minecraft_running() {
        return Err(AppError::msg(tx!(
            "Minecraft açık. Kapatmazsan sunucu listesine eklediğimiz kayıt silinebilir; önce oyunu kapat.",
            "Minecraft is running. If you don't close it, the server-list entry we added may be lost; close the game first."
        )));
    }
    // Modlu dünya: kurulacak modların listesi. Modrinth'te olmayanlar (arkadaşının bilgisayarından
    // gelecekler) oyuncu onaylamadan kurulmaz; kayıt da açılmaz.
    let manifest = if invite.loader.is_modded() {
        let p2p = app.state::<Arc<P2p>>().inner().clone();
        let host = invite
            .host
            .parse()
            .map_err(|_| AppError::msg(tx!("Davet bozuk.", "Broken invite.")))?;
        p2p.manifest(host, &invite.world, &invite.token).await.ok()
    } else {
        None
    };
    let mut approved = Vec::new();
    if let Some(list) = &manifest {
        let urls = modrinth_urls(&app.state::<AppState>().http, list).await;
        let trusted = joins
            .find(&invite.host, &invite.world)
            .await
            .map(|w| w.trusted)
            .unwrap_or_default();
        let check = missing_mods(
            &app,
            &invite.name,
            &invite.host,
            &invite.world,
            list,
            &urls,
            &trusted,
        );
        let pending: Vec<HostMod> = check
            .from_host
            .into_iter()
            .filter(|m| !m.recommended || install_recommended)
            .collect();
        approved = confirm_host_mods(&pending, &trust)?;
    }
    // Katılırken yazılan kod hemen görünsün (ping sonra güncel tutar).
    let typed = short_invite::normalize(&code).map(|c| short_invite::format(&c));
    let mut joined = joins.inner().join(&app, &invite, typed).await?;
    if !approved.is_empty() {
        joined = joins
            .update(&joined.id, |x| add_trusted(x, approved))
            .await?;
    }
    // Oyuncuda gereken modlar varsa profile kur (yoksa sunucu listesi ana klasöre).
    if let Some(list) = manifest {
        let wants_any = list
            .iter()
            .any(|m| m.need == Need::Required || install_recommended);
        // Oyuncuya kurulacak modu olmayan Fabric dünyası: oyun içi Cubby için yine profil kurulur
        // (yoksa oyun düz Minecraft açılır ve eşlikçi mod hiç eklenmez).
        if wants_any || wants_cubby(&app, &joined) {
            joined = install_client_mods(&app, &joined, list, install_recommended).await?;
        }
    }
    if joined.profile.is_none() {
        add_server_entry(&app, &joined, true)?;
    }
    Ok(view(&joins, joined).await)
}

#[tauri::command]
pub async fn list_joined(app: AppHandle, joins: Joins<'_>) -> AppResult<Vec<JoinedView>> {
    let me = app.state::<Arc<P2p>>().id();
    let mut out = Vec::new();
    // Sahibin kendi ortak dünyasına katılım kaydı (başkası açıkken) listede görünmez.
    for w in joins.list().await.into_iter().filter(|w| w.host != me) {
        out.push(view(&joins, w).await);
    }
    Ok(out)
}

/// Listeden ve Minecraft'ın sunucu listesinden kaldırır.
#[tauri::command]
pub async fn remove_joined(app: AppHandle, joins: Joins<'_>, id: String) -> AppResult<()> {
    // Ortak dünyanın bu bilgisayardaki kopyası da gider (açıksa önce kapatılmalı).
    if let Some(local) = crate::shared::member::local_copy(&app, &joins.get(&id).await?) {
        crate::commands::delete_instance(
            app.clone(),
            app.state::<AppState>(),
            app.state::<crate::registry::Registry>(),
            local.id,
        )
        .await?;
    }
    let removed = joins.remove(&id).await?;
    if let Some(dir) = entry_dir(&app, &removed) {
        let mut root = servers_dat::read(&dir)?;
        if servers_dat::remove(&mut root, &removed.address()) {
            servers_dat::write(&dir, &root)?;
        }
    }
    // Profil ve doğrudan bağlanan sürüm (resmi Launcher) ya da ortak klasördeki bu dünyanın
    // modları (TLauncher) kaldırılır; Prism'in örneği kalır ama sunucuya bağlanmaz.
    let key = join_key(&removed.host, &removed.world);
    for b in crate::client_cmds::bridges(&app) {
        b.forget(&crate::client_cmds::dir_name(&removed.name, &key));
    }
    if let Some(mc) = minecraft_dir(&app) {
        crate::client::remove_version(
            &mc,
            &crate::client::quickplay_id(&crate::client_cmds::dir_name(&removed.name, &key)),
        );
        match crate::client::detect_launcher(&mc) {
            Some(crate::client::Launcher::Official) => {
                crate::client::edit_profiles(&mc, |root| {
                    crate::client::remove_profile(root, &format!("mcsm-join-{key}"));
                })?;
            }
            // Modsuz dünyada da oyun içi Cubby'nin dosyaları olabilir.
            Some(crate::client::Launcher::TLauncher) => {
                crate::client::sync(&mc.join("mods"), &key, &[], true, |_, _| async { Ok(()) })
                    .await?;
            }
            _ => {}
        }
    }
    Ok(())
}

/// "Oyna": sunucu listesi kaydı, dünyanın profili (doğrudan bağlanan sürümle) ve Launcher'ı açma.
#[tauri::command]
pub async fn play_joined(
    app: AppHandle,
    joins: Joins<'_>,
    id: String,
) -> AppResult<crate::client_cmds::LaunchResult> {
    use crate::client_cmds::{
        dir_name, play_version, prepare_direct, prepare_plain, start_or_fallback, write_profile,
    };
    let w = joins.get(&id).await?;
    if let Some(dir) = entry_dir(&app, &w) {
        let mut root = servers_dat::read(&dir)?;
        if !servers_dat::contains(&mut root, &w.address()) {
            add_server_entry(&app, &w, false)?;
        }
    }
    let key = join_key(&w.host, &w.world);
    let profile_key = format!("mcsm-join-{key}");
    let dir = dir_name(&w.name, &key);
    if let crate::client_cmds::Target::Instance(b) = crate::client_cmds::target(&app)? {
        open_joined_session(&app, &w, &b.game_dir(&dir));
        return play_in_instance(&app, w, &b, &dir, &profile_key, &key).await;
    }
    // Daha önce modsuz katılınan Fabric dünyası: oyun içi Cubby için profil şimdi kurulur.
    let w = if w.profile.is_none() && wants_cubby(&app, &w) {
        let host = w
            .host
            .parse()
            .map_err(|_| AppError::msg(tx!("Davet bozuk.", "Broken invite.")))?;
        let list = app
            .state::<Arc<P2p>>()
            .manifest(host, &w.world, &w.token)
            .await?;
        let with = w.with_recommended;
        install_client_mods(&app, &w, list, with).await?
    } else {
        if w.profile.is_none()
            && w.loader.is_modded()
            && let Err(skip) = crate::companion::install::check(
                &app,
                w.loader,
                &w.mc_version,
                w.loader_version.as_deref(),
            )
        {
            crate::companion::skipped(
                &app,
                &w.name,
                crate::companion::install::skip_reason(skip),
                crate::companion::install::skip_text(skip),
            );
        }
        w
    };
    // Modsuz dünya, oyun içi Cubby açıksa: Fabric'le, dünyanın kendi klasöründe.
    let cubby = if w.loader.is_modded() {
        None
    } else {
        crate::client_cmds::prepare_plain_cubby(
            &app,
            w.loader,
            &profile_key,
            &key,
            &w.name,
            &dir,
            &w.mc_version,
            "Furnace",
            &w.address(),
        )
        .await
    };
    let own_dir = cubby.as_ref().map(|(_, _, g)| g.clone());
    let (launcher, pick) = match (&w.profile, &w.loader_version, cubby) {
        (_, _, Some((launcher, pick, _))) => (launcher, pick),
        // Modlar kuruldu: profil ve mod altyapısının sürümü zaten var.
        (Some(_), Some(lv), None) if w.loader.is_modded() => {
            let mc = crate::client_cmds::minecraft_dir(&app)?;
            let launcher = crate::client::detect_launcher(&mc).ok_or_else(|| {
                AppError::msg(tx!(
                    "Minecraft Launcher bulunamadı.",
                    "Minecraft Launcher not found."
                ))
            })?;
            let base = crate::client::version_id(w.loader, &w.mc_version, lv).ok_or_else(|| {
                AppError::msg(tx!(
                    "Dünyanın sürümü bilinmiyor.",
                    "The world's version is unknown."
                ))
            })?;
            let version = play_version(&mc, &dir, &w.mc_version, &base, Some(&w.address()))?;
            let game_dir = w.game_dir.as_deref().map(std::path::Path::new);
            let pick = write_profile(
                &mc,
                launcher,
                &profile_key,
                &w.name,
                &version,
                game_dir,
                "Furnace",
            )?;
            (launcher, pick)
        }
        _ => prepare_plain(
            &app,
            &profile_key,
            &w.name,
            &dir,
            &w.mc_version,
            "Furnace",
            &w.address(),
        )?,
    };
    // Oyun içi Cubby: oyun klasörüne oturum dosyası (mod oradan bağlanır).
    if let Some(gd) = own_dir.clone().or_else(|| entry_dir(&app, &w)) {
        open_joined_session(&app, &w, &gd);
    }
    // Giriş varsa oyun Launcher'sız, doğrudan dünyaya bağlanarak açılır.
    let direct = if crate::game_cmds::direct_available(&app, &w.mc_version) {
        let game_dir = own_dir.or_else(|| w.game_dir.as_ref().map(std::path::PathBuf::from));
        Some(prepare_direct(&app, &dir, game_dir).await)
    } else {
        None
    };
    Ok(start_or_fallback(
        &app,
        direct,
        launcher,
        pick,
        &w.mc_version,
    ))
}

/// Oyun içi Cubby: arkadaşın dünyası için oturum dosyası.
fn open_joined_session(app: &AppHandle, w: &JoinedWorld, game_dir: &std::path::Path) {
    let world = crate::companion::WorldRef {
        kind: "joined".into(),
        id: w.id.clone(),
        name: w.name.clone(),
    };
    if let Err(e) = crate::companion::open_session(app, game_dir, world, &w.address()) {
        background!("companion: oturum yazılamadı: {e}");
    }
}

/// Örnekli launcher (Prism, CurseForge, Modrinth App): dünyanın örneği hazırlanır (modlu dünyada
/// modlar örnekte değilse, ör. başka launcher'la katılmıştı, yeniden kurulur) ve oyun açılır.
async fn play_in_instance(
    app: &AppHandle,
    mut w: JoinedWorld,
    p: &crate::client::bridge::Bridge,
    dir: &str,
    profile_key: &str,
    key: &str,
) -> AppResult<crate::client_cmds::LaunchResult> {
    // Modsuz dünya, oyun içi Cubby açıksa: örnek Fabric'li kurulur.
    if let Some((launcher, pick, _)) = crate::client_cmds::prepare_plain_cubby(
        app,
        w.loader,
        profile_key,
        key,
        &w.name,
        dir,
        &w.mc_version,
        "Furnace",
        &w.address(),
    )
    .await
    {
        return Ok(crate::client_cmds::launch_now(
            app,
            launcher,
            pick,
            &w.mc_version,
        ));
    }
    let game = p.game_dir(dir);
    let in_prism = w.game_dir.as_deref().map(std::path::Path::new) == Some(game.as_path());
    if w.loader.is_modded() && w.profile.is_some() && !in_prism {
        let host = w
            .host
            .parse()
            .map_err(|_| AppError::msg(tx!("Davet bozuk.", "Broken invite.")))?;
        let list = app
            .state::<Arc<P2p>>()
            .manifest(host, &w.world, &w.token)
            .await?;
        let with = w.with_recommended;
        w = install_client_mods(app, &w, list, with).await?;
    }
    let name = crate::client_cmds::profile_name(&w.name);
    let addr = w.address();
    let (game, id) = p.prepare(
        dir,
        &crate::client::bridge::InstanceSpec {
            name: &name,
            kind: w.loader,
            mc_version: &w.mc_version,
            loader_version: w.loader_version.as_deref(),
            addr: Some(&addr),
            icon_png: None,
        },
    )?;
    let mut root = servers_dat::read(&game)?;
    if !servers_dat::contains(&mut root, &addr) {
        servers_dat::upsert(&mut root, &addr, &w.name);
        servers_dat::write(&game, &root)?;
    }
    Ok(crate::client_cmds::launch_now(
        app,
        p.launcher(),
        id,
        &w.mc_version,
    ))
}

#[tauri::command]
pub async fn readd_server_entry(
    app: AppHandle,
    joins: Joins<'_>,
    id: String,
    force: bool,
) -> AppResult<()> {
    let w = joins.get(&id).await?;
    add_server_entry(&app, &w, force)
}

/// Sunucu listesinde bu dünyanın kaydı var mı?
#[tauri::command]
pub async fn server_entry_exists(app: AppHandle, joins: Joins<'_>, id: String) -> AppResult<bool> {
    let w = joins.get(&id).await?;
    let Some(dir) = entry_dir(&app, &w) else {
        return Ok(false);
    };
    let mut root = servers_dat::read(&dir)?;
    Ok(servers_dat::contains(&mut root, &w.address()))
}

#[tauri::command]
pub async fn refresh_joined(app: AppHandle, joins: Joins<'_>, id: String) -> AppResult<JoinedView> {
    let w = joins.get(&id).await?;
    joins.retry_lan(&id);
    joins.poll(&app, &w).await;
    Ok(view(&joins, w).await)
}

/// Arkadaşın modları değiştirdiyse (yeni mod, güncelleme) oyuncunun profilini yeniden eşitler.
#[tauri::command]
pub async fn update_joined_mods(
    app: AppHandle,
    joins: Joins<'_>,
    id: String,
    trust: Vec<String>,
) -> AppResult<JoinedView> {
    let w = joins.get(&id).await?;
    let p2p = app.state::<Arc<P2p>>().inner().clone();
    let host = w
        .host
        .parse()
        .map_err(|_| AppError::msg(tx!("Davet bozuk.", "Broken invite.")))?;
    let list = p2p.manifest(host, &w.world, &w.token).await?;
    let with_recommended = w.with_recommended || w.profile.is_none();
    let pending = host_mods_of(&app, &w, &list, with_recommended).await;
    let approved = confirm_host_mods(&pending, &trust)?;
    let w = if approved.is_empty() {
        w
    } else {
        joins.update(&w.id, |x| add_trusted(x, approved)).await?
    };
    let updated = install_client_mods(&app, &w, list, with_recommended).await?;
    Ok(view(&joins, updated).await)
}

/// Güncellemeden önce: yeni gelen, Modrinth'te olmayan ve onaylanmamış modlar (arayüz onay ister).
#[tauri::command]
pub async fn joined_host_mods(
    app: AppHandle,
    joins: Joins<'_>,
    id: String,
) -> AppResult<Vec<HostMod>> {
    let w = joins.get(&id).await?;
    let p2p = app.state::<Arc<P2p>>().inner().clone();
    let host = w
        .host
        .parse()
        .map_err(|_| AppError::msg(tx!("Davet bozuk.", "Broken invite.")))?;
    let list = p2p.manifest(host, &w.world, &w.token).await?;
    let with_recommended = w.with_recommended || w.profile.is_none();
    Ok(host_mods_of(&app, &w, &list, with_recommended).await)
}

async fn host_mods_of(
    app: &AppHandle,
    w: &JoinedWorld,
    list: &[ClientMod],
    with_recommended: bool,
) -> Vec<HostMod> {
    let urls = modrinth_urls(&app.state::<AppState>().http, list).await;
    missing_mods(app, &w.name, &w.host, &w.world, list, &urls, &w.trusted)
        .from_host
        .into_iter()
        .filter(|m| !m.recommended || with_recommended)
        .collect()
}

fn add_trusted(w: &mut JoinedWorld, sha1s: Vec<String>) {
    for s in sha1s {
        if !w.trusted.iter().any(|t| t.eq_ignore_ascii_case(&s)) {
            w.trusted.push(s.to_ascii_lowercase());
        }
    }
}

#[tauri::command]
pub fn take_pending_invite(pending: State<'_, PendingInvite>) -> Option<String> {
    pending.0.lock().unwrap_or_else(|e| e.into_inner()).take()
}

#[cfg(test)]
mod host_mod_tests {
    use super::*;
    use std::collections::HashMap;

    fn m(sha1: &str, sha512: &str, need: Need) -> ClientMod {
        ClientMod {
            file: format!("{sha1}.jar"),
            title: sha1.to_uppercase(),
            sha1: sha1.into(),
            sha512: sha512.into(),
            size: 10,
            // Ev sahibinin yazdığı sürüm kimliği; kaynağı belirlemez.
            project_id: Some("P".into()),
            version_id: Some("V".into()),
            need,
        }
    }

    fn version(sha1: &str, sha512: &str) -> crate::modrinth::Version {
        serde_json::from_value(serde_json::json!({
            "id": "v", "project_id": "p", "version_number": "1", "version_type": "release",
            "date_published": "2026-01-01T00:00:00Z",
            "files": [{ "url": format!("https://cdn.modrinth.com/{sha1}.jar"), "filename": "a.jar",
                        "primary": true, "hashes": { "sha1": sha1, "sha512": sha512 } }]
        }))
        .unwrap()
    }

    #[test]
    fn modrinth_is_trusted_only_when_both_hashes_match() {
        let list = [
            m("aa", "a512", Need::Required),
            // Aynı sha1, başka içerik (sha512 tutmuyor): Modrinth'ten sayılmaz.
            m("bb", "evil", Need::Required),
            m("cc", "c512", Need::Required),
        ];
        let found = HashMap::from([
            ("aa".to_string(), version("aa", "a512")),
            ("bb".to_string(), version("bb", "b512")),
        ]);
        let urls = modrinth_matches(&list, &found);
        assert_eq!(urls.len(), 1);
        assert_eq!(
            mod_source("aa", &urls, &[]),
            ModSource::Modrinth("https://cdn.modrinth.com/aa.jar".into())
        );
        assert_eq!(mod_source("bb", &urls, &[]), ModSource::Refused);
        assert_eq!(mod_source("cc", &urls, &[]), ModSource::Refused);
        assert_eq!(mod_source("cc", &urls, &["CC".into()]), ModSource::Host);
    }

    #[test]
    fn host_mods_need_explicit_confirmation() {
        let pending = vec![HostMod {
            title: "X".into(),
            size: 1,
            sha1: "cc".into(),
            recommended: false,
        }];
        let e = confirm_host_mods(&pending, &[]).unwrap_err().to_string();
        assert!(e.starts_with("[HOST_MODS]"), "{e}");
        // Başka bir jar'ı onaylamak bu jar'ı onaylamaz.
        assert!(confirm_host_mods(&pending, &["dd".into()]).is_err());
        assert_eq!(
            confirm_host_mods(&pending, &["cc".into()]).unwrap(),
            vec!["cc".to_string()]
        );
        assert!(confirm_host_mods(&[], &[]).unwrap().is_empty());
    }
}
