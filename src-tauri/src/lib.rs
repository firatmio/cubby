// `tx!` (iki dilli metin) bütün modüllerde görünsün diye ilk sırada.
#[macro_use]
mod i18n;
// `background!` (arka plan hatası) bütün modüllerde görünsün diye.
#[macro_use]
mod reports;

mod achievements;
mod auth;
mod boost;
mod catalog;
mod client;
mod client_cmds;
mod commands;
mod companion;
mod consts;
mod content;
mod content_cmds;
mod covers;
mod credits;
mod doctor;
mod download;
mod error;
mod friends;
mod friends_cmds;
mod game;
mod game_cmds;
mod gate;
mod hash;
mod identity;
mod identity_cmds;
mod import_world;
mod instance;
mod invite;
mod invite_live;
mod java;
mod join;
mod join_cmds;
mod loaders;
mod media;
mod migrate;
mod modpack;
mod modpack_cmds;
mod modrinth;
mod mods;
mod mods_cmds;
mod net;
mod net_cmds;
mod p2p;
mod paths;
mod perf;
mod players;
mod players_guard;
mod properties;
mod registry;
mod server;
mod sessions;
mod settings;
mod shared;
mod shared_cmds;
mod short_invite;
mod signed;
mod solo;
mod start_cache;
mod start_times;
mod tuning;
mod updates;
mod util;
mod world_cmds;

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_deep_link::DeepLinkExt;

use commands::AppState;
use java::JavaManager;
use join::JoinManager;
use join_cmds::PendingInvite;
use loaders::Loaders;
use net::NetManager;
use p2p::P2p;
use registry::Registry;
use server::ServerManager;
use settings::SettingsStore;

pub const EVENT_SHUTTING_DOWN: &str = "app://shutting-down";
/// Davet linki geldi; arayüz `take_pending_invite` ile alır.
pub const EVENT_INVITE: &str = "join://invite";

/// Kapanış başladıysa ikinci kez tetiklenmesin.
static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);

pub(crate) fn focus_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Çalışan sunucuları düzgünce durdurur, sonra uygulamayı kapatır.
fn begin_shutdown(app: &AppHandle) {
    shutdown(app, false);
}

/// Düzgün kapanış. İnmiş bir güncelleme varsa kapanırken kurulur: `restart_for_update` ise
/// ("Yeniden başlat") kurulumdan sonra yeni sürüm açılır, değilse (kullanıcı kapattı) açılmaz.
pub(crate) fn shutdown(app: &AppHandle, restart_for_update: bool) {
    if SHUTTING_DOWN.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = app.emit(EVENT_SHUTTING_DOWN, ());
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // Oyundaki eşlikçi mod Cubby kapalıyken bir şey yapmasın.
        companion::shutdown(&app);
        let servers = app.state::<AppState>().servers.clone();
        servers.stop_all(&app).await;
        // Modemde açılan portlar kapansın, doğrudan bağlantılar düzgünce kapansın.
        app.state::<Arc<NetManager>>().shutdown().await;
        app.state::<Arc<P2p>>().close().await;
        // Windows'ta kurulum başlayınca süreç kapanır; dönerse kurulum olmadı.
        if let Err(e) = updates::install_ready(&app, restart_for_update) {
            background!("{e}");
            if restart_for_update {
                // Kullanıcı güncellemek istedi ama olmadı: uygulama açık kalsın, hata gösterilsin.
                SHUTTING_DOWN.store(false, Ordering::SeqCst);
                return;
            }
        }
        app.exit(0);
    });
}

/// Kapanmadan önce iş var mı: çalışan sunucu ya da kurulmayı bekleyen güncelleme.
fn needs_graceful_shutdown(app: &AppHandle) -> bool {
    !SHUTTING_DOWN.load(Ordering::SeqCst)
        && (app.state::<AppState>().servers.any_active() || updates::is_ready(app))
}

/// Pencere kapatılınca arka planda (tray) kalmalı mı: çalışan sunucu ya da katılınan dünya varsa.
fn keep_in_background(app: &AppHandle) -> bool {
    app.state::<AppState>().servers.any_active() || app.state::<Arc<JoinManager>>().any_now()
}

/// `cubby://join?d=...` linki: sakla, pencereyi öne getir, arayüze haber ver.
fn handle_invite_urls(app: &AppHandle, urls: impl IntoIterator<Item = String>) {
    let Some(url) = urls
        .into_iter()
        .find(|u| u.starts_with(&format!("{}://", consts::URL_SCHEME)))
    else {
        return;
    };
    *app.state::<PendingInvite>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(url);
    focus_main(app);
    let _ = app.emit(EVENT_INVITE, ());
}

fn tray_menu<R: tauri::Runtime, M: Manager<R>>(app: &M) -> tauri::Result<Menu<R>> {
    let open = MenuItem::with_id(app, "open", tx!("Aç", "Open"), true, None::<&str>)?;
    let quit = MenuItem::with_id(
        app,
        "quit",
        tx!("Tamamen kapat", "Quit"),
        true,
        None::<&str>,
    )?;
    Menu::with_items(app, &[&open, &quit])
}

/// Dil değişince tepsi menüsü yeni dille kurulur.
pub(crate) fn refresh_tray(app: &AppHandle) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id("main"), tray_menu(app)) {
        let _ = tray.set_menu(Some(menu));
    }
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let menu = tray_menu(app)?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Cubby")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "open" => focus_main(app),
            "quit" => begin_shutdown(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = e
            {
                focus_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    reports::hook_panics();
    let http = reqwest::Client::builder()
        .user_agent(consts::USER_AGENT)
        .build()
        .expect("HTTP istemcisi oluşturulamadı");

    let app = tauri::Builder::default()
        // İkinci kopya açılırsa mevcut pencere öne gelir; `deep-link` özelliği linki buraya iletir.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_main(app);
            // Windows bildirimine tıklanınca uygulama yeniden çağrılır: Arkadaşlar açılsın.
            friends::on_focus(app);
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .setup({
            let http = http.clone();
            move |app| {
                let data = app.path().app_data_dir()?;
                // Ad değişti: eski veri klasörü (com.firatmio.mc-server-launcher) taşınır.
                migrate::app_data(&data);
                app.manage(Registry::load(&data));
                app.manage(SettingsStore::load(&data));
                app.manage(identity::AccountCache::load(&data));
                reports::install(app.handle(), &data);
                app.manage(JavaManager::new(data.join("java"), http.clone()));
                app.manage(auth::AuthManager::new(http.clone(), data.clone()));
                app.manage(game_cmds::GameState::default());
                let net = Arc::new(NetManager::new(http));
                net::install(app.handle(), net.clone());
                app.manage(perf::Perf::default());
                perf::install(app.handle());
                boost::install(app.handle());
                invite_live::install(app.handle());
                join_cmds::install_refresh(app.handle());
                app.manage(net);
                sessions::install(app.handle());
                app.manage(updates::Updates::default());
                updates::spawn(app.handle());
                doctor::install(app.handle());

                // Uygulamalar arası doğrudan bağlantı: host olarak dinle, katılınan dünyaları aç.
                let p2p = tauri::async_runtime::block_on(P2p::bind(&data))?;
                // Bağlantı kararı ortak dünya gruplarının önbelleğine bakar: dinlemeden önce hazır olsun.
                app.manage(shared::host::Groups::default());
                p2p.serve(join_cmds::host_decider(app.handle().clone()));
                let joins = JoinManager::load(&data, p2p.clone());
                joins.start(app.handle());
                app.manage(p2p);
                app.manage(joins);
                shared::host::install(app.handle());
                // Arkadaşlar: durum ve liste döngüsü (hesap, sunucular ve katılınan dünyalar hazır).
                friends::install(app.handle(), &data);
                achievements::install(app.handle(), &data);
                credits::install(app.handle(), &data);
                // Mağaza kataloğu: yeni kozmetik ve etkinlikler sitenin yayınıyla gelir.
                catalog::install(app.handle());

                app.manage(PendingInvite::default());
                app.manage(mods_cmds::ModIcons::default());
                app.manage(mods_cmds::ModImages::default());
                app.manage(client_cmds::ClientStates::default());
                client_cmds::install(app.handle());
                gate::install(app.handle(), &data);
                start_times::install(app.handle());
                start_cache::install(app.handle(), &data);
                companion::install(app.handle());
                // Kurulumda NSIS kaydeder; geliştirirken ve taşınabilir kullanımda burada kaydedilir.
                #[cfg(any(windows, target_os = "linux"))]
                if let Err(e) = app.deep_link().register_all() {
                    background!("Davet linki şeması kaydedilemedi: {e}");
                }
                // Pencere gizli açılır, arayüz açılış ekranı boyanınca gösterir; gösteremezse burada gösterilir.
                let main = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    if let Some(w) = main.get_webview_window("main")
                        && !w.is_visible().unwrap_or(true)
                    {
                        let _ = w.show();
                    }
                });
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    handle_invite_urls(&handle, event.urls().into_iter().map(|u| u.to_string()));
                });
                if let Ok(Some(urls)) = app.deep_link().get_current() {
                    handle_invite_urls(app.handle(), urls.into_iter().map(|u| u.to_string()));
                }

                build_tray(app)?;
                Ok(())
            }
        })
        // Kapak ve ekran görüntüsü önizlemeleri (dosya okuma + küçültme, blocking).
        .register_asynchronous_uri_scheme_protocol(media::SCHEME, |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let path = request.uri().path().to_string();
            // Mod ikonları ağdan gelebilir (async); diğerleri dosya okuma + küçültme (blocking).
            if let Some(project) = mods_cmds::is_image_path(&path) {
                tauri::async_runtime::spawn(async move {
                    responder.respond(mods_cmds::gallery_response(&app, &project).await);
                });
                return;
            }
            if let Some(project) = mods_cmds::is_icon_path(&path) {
                tauri::async_runtime::spawn(async move {
                    responder.respond(mods_cmds::icon_response(&app, &project).await);
                });
                return;
            }
            tauri::async_runtime::spawn_blocking(move || {
                responder.respond(media::respond(&app, &path));
            });
        })
        .manage(AppState {
            loaders: Loaders::new(http.clone()),
            http,
            servers: Arc::new(ServerManager::default()),
        })
        .on_window_event(|window, event| {
            // Pencere öne gelince güncellemeye (eskiyse) hemen bakılır.
            if let WindowEvent::Focused(true) = event {
                updates::nudge(window.app_handle());
                friends::on_focus(window.app_handle());
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                if SHUTTING_DOWN.load(Ordering::SeqCst) {
                    api.prevent_close();
                } else if keep_in_background(app) {
                    // Sunucu ya da arkadaşın dünyasına bağlantı sürsün; tray'den açılır/kapatılır.
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            achievements::emblems_get,
            achievements::emblems_bird,
            achievements::emblems_set_shelf,
            credits::credits_get,
            catalog::catalog_get,
            credits::cosmetics_buy,
            credits::cosmetics_equip,
            companion::companion_state,
            companion::companion_publish,
            companion::companion_asset,
            companion::companion_asset_cover,
            companion::companion_asset_skin,
            companion::companion_event,
            identity_cmds::profile_view,
            identity_cmds::profile_prompt_seen,
            identity_cmds::tour_seen,
            identity_cmds::handle_check,
            identity_cmds::profile_create,
            identity_cmds::profile_update,
            identity_cmds::profile_skin_file,
            identity_cmds::profile_skin_premium,
            identity_cmds::skin_preview,
            identity_cmds::pair_start,
            identity_cmds::pair_status,
            identity_cmds::pair_approve,
            identity_cmds::link_start,
            identity_cmds::link_status,
            identity_cmds::weblogin_peek,
            identity_cmds::weblogin_approve,
            identity_cmds::device_rename,
            identity_cmds::device_remove,
            identity_cmds::profile_delete,
            identity_cmds::profile_restore,
            friends_cmds::friends_view,
            friends_cmds::friend_request,
            friends_cmds::friend_accept,
            friends_cmds::friend_decline,
            friends_cmds::friend_cancel,
            friends_cmds::friend_remove,
            friends_cmds::friend_invite,
            friends_cmds::friend_dismiss,
            friends_cmds::friend_suggestions,
            friends_cmds::friends_link,
            commands::system_info,
            commands::list_game_versions,
            commands::list_loader_versions,
            commands::list_instances,
            commands::get_instance,
            commands::create_instance,
            commands::update_instance,
            commands::delete_instance,
            commands::eula_status,
            commands::accept_eula,
            commands::start_server,
            commands::stop_server,
            commands::send_command,
            commands::server_snapshot,
            commands::open_instance_dir,
            commands::open_content_dir,
            commands::list_java,
            commands::instance_java,
            commands::install_java,
            commands::set_instance_java,
            commands::get_settings,
            commands::update_settings,
            commands::list_screenshots,
            commands::set_cover,
            commands::play_stats,
            commands::lan_address,
            world_cmds::get_properties,
            world_cmds::update_properties,
            world_cmds::world_access,
            world_cmds::lookup_player,
            world_cmds::whitelist_add,
            world_cmds::whitelist_remove,
            world_cmds::set_whitelist_enabled,
            world_cmds::set_offline_mode,
            world_cmds::ban_player,
            client_cmds::stash_own_mods,
            doctor::doctor_check,
            doctor::doctor_fixes,
            doctor::doctor_undo,
            client_cmds::restore_own_mods,
            world_cmds::unban_player,
            world_cmds::unbind_name,
            world_cmds::set_op,
            world_cmds::kick_player,
            net_cmds::connection_status,
            net_cmds::set_internet,
            net_cmds::net_allow_firewall,
            solo::solo_play,
            import_world::import_list,
            import_world::import_inspect,
            join_cmds::create_invite,
            join_cmds::reset_invite,
            join_cmds::instance_set_profile_listed,
            shared_cmds::shared_view,
            shared_cmds::set_shared,
            shared_cmds::disable_shared,
            shared_cmds::force_shared,
            shared_cmds::accept_shared,
            shared_cmds::open_shared,
            shared_cmds::join_own_shared,
            join_cmds::preview_invite,
            join_cmds::join_world,
            join_cmds::list_joined,
            join_cmds::remove_joined,
            join_cmds::readd_server_entry,
            join_cmds::server_entry_exists,
            join_cmds::refresh_joined,
            join_cmds::take_pending_invite,
            join_cmds::clipboard_text,
            join_cmds::clipboard_invite_code,
            perf::perf_status,
            perf::pregen_start,
            perf::pregen_pause,
            perf::pregen_resume,
            perf::pregen_cancel,
            boost::boost_status,
            boost::boost_set,
            updates::update_status,
            updates::update_check,
            updates::update_download,
            updates::update_install,
            updates::update_whats_new,
            join_cmds::update_joined_mods,
            join_cmds::joined_host_mods,
            join_cmds::play_joined,
            game_cmds::account_status,
            game_cmds::account_login,
            game_cmds::account_logout,
            game_cmds::open_game_log,
            game_cmds::game_running,
            mods_cmds::mods_search,
            mods_cmds::mods_project,
            mods_cmds::mods_plan,
            content_cmds::content_search,
            content_cmds::content_project,
            content_cmds::content_plan,
            content_cmds::content_installed,
            content_cmds::content_install,
            content_cmds::content_remove,
            content_cmds::content_update,
            content_cmds::content_activate_shader,
            content_cmds::content_force_pack,
            modpack_cmds::modpack_plan,
            mods_cmds::mods_install,
            mods_cmds::mods_installed,
            mods_cmds::mods_remove,
            mods_cmds::mods_update,
            mods_cmds::mods_update_all,
            client_cmds::client_status,
            client_cmds::client_resync,
            reports::report_ui,
            reports::report_code,
        ])
        .build(tauri::generate_context!())
        .expect("Tauri uygulaması oluşturulamadı");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            reports::stopped();
        }
        if let RunEvent::ExitRequested { api, .. } = event
            && needs_graceful_shutdown(app)
        {
            api.prevent_exit();
            begin_shutdown(app);
        }
    });
}
