//! Tek başına oynama: sunucu açılmadan aynı dünya tek oyunculu açılır.
//!
//! - Dünyanın klasörü kopyalanmaz: oyunun `saves/cubby-<id>` klasörü sunucudaki dünyaya bir
//!   **sembolik bağlantıdır**; hedef oyunun `allowed_symlinks.txt`'inde. Aynı dosyalar iki türlü
//!   oynanır.
//! - Host'un eşyaları: sunucu onları oyuncunun dosyasında (`playerdata/<uuid>.dat`; 26.1'den beri
//!   `players/data/<uuid>.dat`) tutar. Tek oyunculu oyun eski düzende `level.dat` › `Data.Player`'ı,
//!   yenisinde `Data.singleplayer_uuid`'in gösterdiği dosyayı yükler. Solo açılırken host'un dosyası
//!   tek oyunculuya bağlanır, sunucu bir sonraki açılışında oyunda kalan hâl host'un dosyasına geri
//!   yazılır (`solo.json` işareti). Yazmadan önce `.bak` yedeği alınır.
//! - Dünya hiç açılmadıysa (`level.dat` yok) önce sunucu bir kez açılıp kapatılır; dünya sunucunun
//!   ayarlarıyla (tohum, oyun modu) oluşur.
//! - Paper (eklentiler tek oyunculuda çalışmaz) ve ortak dünyalar (kira) solo açılmaz.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use fastnbt::Value;
use flate2::Compression;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::client::Launcher;
use crate::client_cmds::{
    self, EVENT_LAUNCH, LaunchPayload, LaunchResult, dir_name, minecraft_dir, prepare_direct,
    start_or_fallback, target,
};
use crate::commands::AppState;
use crate::error::{AppError, AppResult};
use crate::instance::{self, Instance};
use crate::loaders::LoaderKind;
use crate::paths;
use crate::properties::Properties;
use crate::server::ServerStatus;
use crate::sessions::META_DIR;

/// Oyunun `saves`'indeki kayıt klasörünün adı.
pub fn folder(id: &str) -> String {
    format!("cubby-{id}")
}

const MARK: &str = "solo.json";
/// Dünya ilk kez oluşturulurken sunucunun açılmasını bekleme sınırı.
const GENERATE_WAIT: Duration = Duration::from_secs(10 * 60);

#[derive(Serialize, Deserialize)]
struct Mark {
    /// Eşyaları `level.dat`'a taşınan oyuncu.
    uuid: String,
}

// ---- NBT (gzip) ----

pub(crate) fn read_gz(path: &Path) -> AppResult<Value> {
    let mut bytes = Vec::new();
    GzDecoder::new(std::fs::File::open(path)?).read_to_end(&mut bytes)?;
    fastnbt::from_bytes(&bytes).map_err(|e| AppError::msg(format!("NBT okunamadı: {e}")))
}

fn write_gz(path: &Path, value: &Value) -> AppResult<()> {
    let bytes =
        fastnbt::to_bytes(value).map_err(|e| AppError::msg(format!("NBT yazılamadı: {e}")))?;
    let mut enc = GzEncoder::new(Vec::new(), Compression::default());
    enc.write_all(&bytes)?;
    let data = enc.finish()?;
    if path.is_file() {
        std::fs::copy(path, path.with_extension("dat.bak"))?;
    }
    let tmp = path.with_extension("dat.tmp");
    std::fs::write(&tmp, data)?;
    std::fs::rename(tmp, path)?;
    Ok(())
}

fn data_mut(level: &mut Value) -> Option<&mut HashMap<String, Value>> {
    match level {
        Value::Compound(root) => match root.get_mut("Data") {
            Some(Value::Compound(data)) => Some(data),
            _ => None,
        },
        _ => None,
    }
}

/// 26.1 ve sonrası: oyuncular `players/data`'da, `level.dat`'ta yalnız `singleplayer_uuid`.
fn new_layout(world: &Path) -> bool {
    world.join("players").join("data").is_dir()
        || (!world.join("playerdata").is_dir() && world.join("dimensions").is_dir())
}

fn player_file(world: &Path, uuid: &str) -> PathBuf {
    let dir = if new_layout(world) {
        world.join("players").join("data")
    } else {
        world.join("playerdata")
    };
    dir.join(format!("{uuid}.dat"))
}

/// `xxxxxxxx-xxxx-…` → NBT'deki dört sayı (Minecraft'ın UUID biçimi).
fn uuid_ints(uuid: &str) -> Option<Vec<i32>> {
    let n = u128::from_str_radix(&uuid.replace('-', ""), 16).ok()?;
    Some((0..4).map(|i| (n >> (96 - 32 * i)) as u32 as i32).collect())
}

fn ints_uuid(ints: &[i32]) -> Option<String> {
    if ints.len() != 4 {
        return None;
    }
    let n = ints
        .iter()
        .fold(0u128, |n, i| (n << 32) | u128::from(*i as u32));
    let h = format!("{n:032x}");
    Some(format!(
        "{}-{}-{}-{}-{}",
        &h[..8],
        &h[8..12],
        &h[12..16],
        &h[16..20],
        &h[20..]
    ))
}

/// Sunucudaki eşyalar → tek oyunculu. Host'un kaydı yoksa dokunulmaz.
pub fn player_to_level(world: &Path, uuid: &str) -> AppResult<bool> {
    let pfile = player_file(world, uuid);
    if !pfile.is_file() {
        return Ok(false);
    }
    let lfile = world.join("level.dat");
    let mut level = read_gz(&lfile)?;
    let new = new_layout(world);
    let Some(data) = data_mut(&mut level) else {
        return Ok(false);
    };
    if new {
        let Some(ints) = uuid_ints(uuid) else {
            return Ok(false);
        };
        data.remove("Player");
        data.insert(
            "singleplayer_uuid".into(),
            Value::IntArray(fastnbt::IntArray::new(ints)),
        );
    } else {
        data.insert("Player".into(), read_gz(&pfile)?);
    }
    write_gz(&lfile, &level)?;
    Ok(true)
}

/// Tek oyunculudaki eşyalar → host'un dosyası (sunucu onu yükler).
pub fn level_to_player(world: &Path, uuid: &str) -> AppResult<bool> {
    let mut level = read_gz(&world.join("level.dat"))?;
    let Some(data) = data_mut(&mut level) else {
        return Ok(false);
    };
    let pfile = player_file(world, uuid);
    if new_layout(world) {
        // Oyun kendi hesabının dosyasına yazar; o host'unkiyle aynıysa yapılacak bir şey yok.
        let Some(Value::IntArray(ints)) = data.get("singleplayer_uuid") else {
            return Ok(false);
        };
        let Some(sp) = ints_uuid(ints) else {
            return Ok(false);
        };
        let from = player_file(world, &sp);
        if sp == uuid || !from.is_file() {
            return Ok(false);
        }
        let player = read_gz(&from)?;
        write_gz(&pfile, &player)?;
        return Ok(true);
    }
    let Some(player) = data.remove("Player") else {
        return Ok(false);
    };
    std::fs::create_dir_all(pfile.parent().unwrap_or(world))?;
    write_gz(&pfile, &player)?;
    Ok(true)
}

/// Host'un bu dünyadaki kimliği: premium olmayanda adın offline UUID'si, premiumda sunucunun
/// `usercache.json`'ındaki kaydı.
fn host_uuid(app: &AppHandle, server_dir: &Path) -> Option<String> {
    let name = crate::invite_live::player_name(app)?;
    let offline = Properties::load(server_dir)
        .ok()
        .and_then(|p| p.get_bool("online-mode"))
        == Some(false);
    if offline {
        return Some(crate::players::offline_uuid(&name));
    }
    #[derive(Deserialize)]
    struct Cached {
        name: String,
        uuid: String,
    }
    let list: Vec<Cached> =
        serde_json::from_slice(&std::fs::read(server_dir.join("usercache.json")).ok()?).ok()?;
    list.into_iter()
        .find(|c| c.name.eq_ignore_ascii_case(&name))
        .map(|c| c.uuid)
}

/// Sunucu açılmadan önce: dünya en son tek oyunculu oynandıysa eşyalar sunucuya geri yazılır.
pub fn before_server_start(meta: &Path, server_dir: &Path) {
    let mark = meta.join(MARK);
    let Some(m) = std::fs::read(&mark)
        .ok()
        .and_then(|b| serde_json::from_slice::<Mark>(&b).ok())
    else {
        return;
    };
    let world = crate::content::level_dir(server_dir);
    match level_to_player(&world, &m.uuid) {
        Ok(_) => {
            let _ = std::fs::remove_file(mark);
        }
        Err(e) => background!("solo: eşyalar sunucuya taşınamadı: {e}"),
    }
}

// ---- Dünya klasörü ----

/// Dünya şu an bir oyunda ya da sunucuda açık mı (Minecraft `session.lock`'ı kilitli tutar).
pub fn world_in_use(world: &Path) -> bool {
    let lock = world.join("session.lock");
    if !lock.is_file() {
        return false;
    }
    match std::fs::read(&lock) {
        Ok(_) => false,
        // Windows: ERROR_LOCK_VIOLATION (33) / ERROR_SHARING_VIOLATION (32).
        Err(e) => matches!(e.raw_os_error(), Some(32 | 33)),
    }
}

/// `saves/<folder>` → `world` sembolik bağlantısı; hedef oyunun `allowed_symlinks.txt`'ine yazılır.
/// Minecraft junction'a hiç izin vermez ("Allowing Junctions is not supported"), yalnız izin
/// listesindeki sembolik bağlantılara. Windows'ta sembolik bağlantı Geliştirici Modu ya da yönetici
/// ister: önce izinsiz denenir, olmazsa (`elevate`) bir kez UAC sorulur. Bağlantı kalıcıdır.
pub fn link_world(saves: &Path, folder: &str, world: &Path, elevate: bool) -> AppResult<PathBuf> {
    std::fs::create_dir_all(saves)?;
    let link = saves.join(folder);
    let same = matches!(
        (std::fs::canonicalize(&link), std::fs::canonicalize(world)),
        (Ok(a), Ok(b)) if a == b
    );
    if !(same && is_symlink(&link)) {
        if std::fs::symlink_metadata(&link).is_ok() {
            // Eski bağlantı (junction ya da dünya taşındı): yalnız bağlantı kalkar, hedef değil.
            if is_link(&link) {
                std::fs::remove_dir(&link)?;
            } else {
                return Err(AppError::msg(tx!(
                    "Minecraft'ın kayıtlarında aynı adla bir klasör var: {}",
                    "There's already a folder with that name in Minecraft's saves: {}",
                    link.display()
                )));
            }
        }
        make_symlink(&link, world, elevate)?;
    }
    if let Some(game) = saves.parent() {
        allow_target(game, world)?;
    }
    Ok(link)
}

/// Oyunun izin listesine hedef (önek eşleşmesi) eklenir; varsa dokunulmaz.
fn allow_target(game_dir: &Path, target: &Path) -> AppResult<()> {
    let file = game_dir.join("allowed_symlinks.txt");
    let old = std::fs::read_to_string(&file).unwrap_or_default();
    let line = target.to_string_lossy().to_string();
    if old.lines().any(|l| l.trim() == line) {
        return Ok(());
    }
    let mut new = old;
    if !new.is_empty() && !new.ends_with('\n') {
        new.push('\n');
    }
    new.push_str(&line);
    new.push('\n');
    std::fs::write(file, new)?;
    Ok(())
}

/// Junction ya da sembolik bağlantı mı (gerçek klasör değil).
fn is_link(path: &Path) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const REPARSE_POINT: u32 = 0x400;
        std::fs::symlink_metadata(path).is_ok_and(|m| m.file_attributes() & REPARSE_POINT != 0)
    }
    #[cfg(not(windows))]
    {
        std::fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_symlink())
    }
}

/// Gerçek sembolik bağlantı mı (junction değil). Windows'ta ikisi de "reparse point"; ayrım etiketle.
fn is_symlink(path: &Path) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        if !is_link(path) {
            return false;
        }
        std::process::Command::new("fsutil")
            .args(["reparsepoint", "query"])
            .arg(path)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .is_ok_and(|o| {
                String::from_utf8_lossy(&o.stdout)
                    .to_ascii_lowercase()
                    .contains("0xa000000c")
            })
    }
    #[cfg(not(windows))]
    {
        is_link(path)
    }
}

fn make_symlink(link: &Path, target: &Path, elevate: bool) -> AppResult<()> {
    #[cfg(windows)]
    {
        // Geliştirici Modu açıksa izinsiz olur.
        if std::os::windows::fs::symlink_dir(target, link).is_ok() {
            return Ok(());
        }
        if !elevate {
            return Err(AppError::msg("solo: sembolik bağlantı izni yok"));
        }
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let q = |p: &Path| p.to_string_lossy().replace('\'', "''");
        // 1223: ERROR_CANCELLED (kullanıcı UAC'ı reddetti).
        let script = format!(
            "try {{ $p = Start-Process -FilePath cmd -ArgumentList '/c mklink /D \"{}\" \"{}\"' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode }} catch {{ exit 1223 }}",
            q(link),
            q(target)
        );
        let code = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .status()?
            .code();
        if is_symlink(link) {
            return Ok(());
        }
        if code == Some(1223) {
            return Err(AppError::msg(tx!(
                "Tek başına oynamak için bir kez yönetici izni gerekiyor: Minecraft dünyayı yalnız bu izinle oluşturulan bir bağlantıdan açıyor.",
                "Playing solo needs administrator permission once: Minecraft only opens the world through a link created with it."
            )));
        }
        Err(AppError::msg(tx!(
            "Dünya Minecraft'ın kayıtlarına bağlanamadı.",
            "Couldn't link the world into Minecraft's saves."
        )))
    }
    #[cfg(not(windows))]
    {
        let _ = elevate;
        std::os::unix::fs::symlink(target, link)?;
        Ok(())
    }
}

/// Dünya silinince oyunun kayıtlarındaki bağlantı da kalkar (hedefe dokunulmaz).
pub fn unlink(saves: &Path, id: &str) {
    let link = saves.join(folder(id));
    if is_link(&link) {
        let _ = std::fs::remove_dir(&link);
    }
}

// ---- Komut ----

fn check(state: &AppState, inst: &Instance) -> AppResult<()> {
    if inst.loader == LoaderKind::Paper {
        return Err(AppError::msg(tx!(
            "Eklentili (Paper) dünyalar tek başına oynanamaz; eklentiler yalnız sunucuda çalışır.",
            "Plugin (Paper) worlds can't be played solo; plugins only run on a server."
        )));
    }
    if inst.shared.is_some() {
        return Err(AppError::msg(tx!(
            "Ortak dünyalar tek başına açılamaz.",
            "Shared worlds can't be opened solo."
        )));
    }
    if state.servers.is_active(&inst.id) {
        return Err(AppError::msg(tx!(
            "Dünya şu an sunucu olarak açık; önce kapat.",
            "The world is running as a server; stop it first."
        )));
    }
    Ok(())
}

/// Dünya hiç açılmadıysa sunucu bir kez açılıp kapanır (dünya ayarlarıyla oluşsun).
async fn generate(app: &AppHandle, id: &str) -> AppResult<()> {
    crate::commands::start_server(
        app.clone(),
        app.state::<AppState>(),
        app.state::<crate::java::JavaManager>(),
        id.to_string(),
        None,
    )
    .await?;
    let started = Instant::now();
    loop {
        match app.state::<AppState>().servers.snapshot(id).status {
            ServerStatus::Running => break,
            ServerStatus::Stopped | ServerStatus::Crashed => {
                return Err(AppError::msg(tx!(
                    "Dünya ilk kez oluşturulurken sunucu kapandı; konsola bak.",
                    "The server stopped while creating the world for the first time; check the console."
                )));
            }
            _ if started.elapsed() > GENERATE_WAIT => {
                return Err(AppError::msg(tx!(
                    "Dünya oluşturma çok uzun sürdü.",
                    "Creating the world took too long."
                )));
            }
            _ => tokio::time::sleep(Duration::from_millis(500)).await,
        }
    }
    app.state::<AppState>().servers.stop(app, id).await?;
    let started = Instant::now();
    while app.state::<AppState>().servers.is_active(id) && started.elapsed() < GENERATE_WAIT {
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    Ok(())
}

/// "Tek başına oyna": sunucu açılmadan dünya tek oyunculu açılır. Sonuç `client://launch` ile de
/// gelir (Başlat ve katıl'ınkiyle aynı bildirim).
#[tauri::command]
pub async fn solo_play(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> AppResult<LaunchResult> {
    paths::validate_id(&id)?;
    let inst = instance::get(&app, &id)?;
    check(&state, &inst)?;
    let server_dir = paths::server_dir(&app, &id)?;
    let world = crate::content::level_dir(&server_dir);
    if !world.join("level.dat").is_file() {
        generate(&app, &id).await?;
    }
    if world_in_use(&world) {
        return Err(AppError::msg(tx!(
            "Dünya şu an açık (sunucuda ya da oyunda); önce kapat.",
            "The world is open right now (as a server or in the game); close it first."
        )));
    }

    // Eşyalar sunucudan tek oyunculuya.
    let meta = paths::instance_dir(&app, &id)?.join(META_DIR);
    if let Some(uuid) = host_uuid(&app, &server_dir) {
        match player_to_level(&world, &uuid) {
            Ok(_) => {
                let mark = serde_json::to_vec(&Mark { uuid })?;
                std::fs::write(meta.join(MARK), mark)?;
            }
            Err(e) => background!("solo: eşyalar taşınamadı: {e}"),
        }
    }

    let (launcher, pick, own_dir) = client_cmds::prepare_play_inner(&app, &inst, true).await?;
    // Oyun içi Cubby tek oyunculuda da: mod dünyanın klasör adıyla tanıtır.
    client_cmds::open_companion(&app, &inst, own_dir, true);
    let dir = dir_name(&inst.name, &inst.id);
    let game_dir = target(&app)?.dirs(&dir, own_dir).0;
    let saves = game_dir.join("saves");
    let (name, target) = (folder(&id), world.clone());
    tokio::task::spawn_blocking(move || link_world(&saves, &name, &target, true))
        .await
        .map_err(|e| AppError::msg(e.to_string()))??;

    let direct = if launcher != Launcher::Prism
        && crate::game_cmds::direct_available(&app, &inst.mc_version)
    {
        let gd = if own_dir {
            minecraft_dir(&app)
                .ok()
                .map(|mc| crate::client::targets(&mc, launcher, &dir).0)
        } else {
            None
        };
        Some(prepare_direct(&app, &dir, gd).await)
    } else {
        None
    };
    let result = start_or_fallback(&app, direct, launcher, pick, &inst.mc_version);
    let _ = app.emit(
        EVENT_LAUNCH,
        LaunchPayload {
            id: &id,
            result: &result,
        },
    );
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("cubby-solo-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn compound(pairs: Vec<(&str, Value)>) -> Value {
        Value::Compound(pairs.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
    }

    #[test]
    fn items_travel_between_server_and_solo() {
        let world = tmp("nbt");
        let uuid = "11111111-2222-3333-4444-555555555555";
        let level = compound(vec![(
            "Data",
            compound(vec![("LevelName", Value::String("Ada".into()))]),
        )]);
        write_gz(&world.join("level.dat"), &level).unwrap();
        // Sunucuda bir elmas.
        let player = compound(vec![(
            "Inventory",
            Value::List(vec![compound(vec![
                ("id", Value::String("minecraft:diamond".into())),
                ("count", Value::Int(1)),
            ])]),
        )]);
        std::fs::create_dir_all(world.join("playerdata")).unwrap();
        write_gz(&player_file(&world, uuid), &player).unwrap();

        assert!(player_to_level(&world, uuid).unwrap());
        let mut lvl = read_gz(&world.join("level.dat")).unwrap();
        let data = data_mut(&mut lvl).unwrap();
        assert_eq!(data.get("Player"), Some(&player));
        assert_eq!(data.get("LevelName"), Some(&Value::String("Ada".into())));

        // Tek oyunculuda bir elmas daha: sunucuya geri.
        let more = compound(vec![(
            "Inventory",
            Value::List(vec![compound(vec![
                ("id", Value::String("minecraft:diamond".into())),
                ("count", Value::Int(2)),
            ])]),
        )]);
        data.insert("Player".into(), more.clone());
        write_gz(&world.join("level.dat"), &lvl).unwrap();
        assert!(level_to_player(&world, uuid).unwrap());
        assert_eq!(read_gz(&player_file(&world, uuid)).unwrap(), more);
        // Yedekler alındı.
        assert!(
            player_file(&world, uuid)
                .with_extension("dat.bak")
                .is_file()
        );
        let _ = std::fs::remove_dir_all(world);
    }

    #[test]
    fn new_layout_points_level_at_the_host_file() {
        let world = tmp("new");
        let host = "b23e1637-8c3e-4f20-bd2f-4c16af66d432";
        let game = "0f0e0d0c-0b0a-0908-0706-050403020100";
        std::fs::create_dir_all(world.join("players").join("data")).unwrap();
        write_gz(
            &world.join("level.dat"),
            &compound(vec![("Data", compound(vec![]))]),
        )
        .unwrap();
        let p1 = compound(vec![("XpLevel", Value::Int(3))]);
        write_gz(&player_file(&world, host), &p1).unwrap();
        assert!(player_to_level(&world, host).unwrap());
        let mut lvl = read_gz(&world.join("level.dat")).unwrap();
        let data = data_mut(&mut lvl).unwrap();
        let Some(Value::IntArray(ints)) = data.get("singleplayer_uuid") else {
            panic!("singleplayer_uuid yok");
        };
        assert_eq!(ints_uuid(ints).as_deref(), Some(host));
        // Aynı hesapla oynandı: kopya gerekmez.
        assert!(!level_to_player(&world, host).unwrap());
        // Başka hesapla oynandı (ör. premium hesap, premium olmayan dünya): host'a geri yazılır.
        let p2 = compound(vec![("XpLevel", Value::Int(9))]);
        write_gz(&player_file(&world, game), &p2).unwrap();
        data.insert(
            "singleplayer_uuid".into(),
            Value::IntArray(fastnbt::IntArray::new(uuid_ints(game).unwrap())),
        );
        write_gz(&world.join("level.dat"), &lvl).unwrap();
        assert!(level_to_player(&world, host).unwrap());
        assert_eq!(read_gz(&player_file(&world, host)).unwrap(), p2);
        let _ = std::fs::remove_dir_all(world);
    }

    #[test]
    fn uuid_round_trips_through_nbt_ints() {
        let u = "b23e1637-8c3e-4f20-bd2f-4c16af66d432";
        let ints = uuid_ints(u).unwrap();
        assert_eq!(ints[0], 0xb23e1637u32 as i32);
        assert_eq!(ints_uuid(&ints).as_deref(), Some(u));
    }

    #[test]
    fn missing_player_is_left_alone() {
        let world = tmp("none");
        write_gz(
            &world.join("level.dat"),
            &compound(vec![("Data", compound(vec![]))]),
        )
        .unwrap();
        assert!(!player_to_level(&world, "x").unwrap());
        assert!(!level_to_player(&world, "x").unwrap());
        let _ = std::fs::remove_dir_all(world);
    }

    #[test]
    fn symlink_points_at_the_world_and_unlinks_cleanly() {
        let root = tmp("link");
        let world = root.join("server").join("world");
        std::fs::create_dir_all(&world).unwrap();
        std::fs::write(world.join("level.dat"), b"x").unwrap();
        let saves = root.join("game").join("saves");
        // Sembolik bağlantı izni (Geliştirici Modu) yoksa deneme atlanır; UAC sorulmaz.
        let Ok(link) = link_world(&saves, &folder("abc"), &world, false) else {
            eprintln!("sembolik bağlantı izni yok, atlandı");
            let _ = std::fs::remove_dir_all(root);
            return;
        };
        assert_eq!(std::fs::read(link.join("level.dat")).unwrap(), b"x");
        assert!(is_symlink(&link));
        let allowed =
            std::fs::read_to_string(root.join("game").join("allowed_symlinks.txt")).unwrap();
        assert_eq!(
            allowed
                .lines()
                .filter(|l| *l == world.to_string_lossy())
                .count(),
            1
        );
        // İkinci kez: dokunulmaz, izin listesine tekrar yazılmaz.
        link_world(&saves, &folder("abc"), &world, false).unwrap();
        let again =
            std::fs::read_to_string(root.join("game").join("allowed_symlinks.txt")).unwrap();
        assert_eq!(again, allowed);
        unlink(&saves, "abc");
        assert!(!link.exists());
        // Hedef yerinde.
        assert!(world.join("level.dat").is_file());
        // Gerçek klasör varsa üzerine yazılmaz.
        std::fs::create_dir_all(saves.join(folder("real"))).unwrap();
        assert!(link_world(&saves, &folder("real"), &world, false).is_err());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn unlocked_world_is_free() {
        let world = tmp("lock");
        assert!(!world_in_use(&world));
        std::fs::write(world.join("session.lock"), b"").unwrap();
        assert!(!world_in_use(&world));
        let _ = std::fs::remove_dir_all(world);
    }
}
