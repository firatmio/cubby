//! Oyun çöküşü: Cubby'nin açtığı oyun kapanınca günlük ve çöküş raporu okunur; bilinen nedenler
//! (uyumsuz ya da bozuk mod) kendiliğinden düzeltilir, oyuncuya tek sade cümle kalır. TLauncher'da
//! ortak `mods` klasörü de oyun bitince oyuncunun hâline döner.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant, SystemTime};

use tauri::{AppHandle, Manager};

use super::{Fix, Undo, record, tell};
use crate::client::{self, Launcher, tlauncher};
use crate::reports::{self, Context, Kind};

/// Son hazırlanan oyunun `mods` klasörü (başlatmadan hemen önce `prepare_client` yazar).
static PREPARED: Mutex<Option<(PathBuf, Instant)>> = Mutex::new(None);
static WATCHING: AtomicBool = AtomicBool::new(false);

pub fn prepared(mods: &Path) {
    *PREPARED.lock().unwrap_or_else(|e| e.into_inner()) =
        Some((mods.to_path_buf(), Instant::now()));
}

/// Oyun hazırlanıyor ya da yeni açıldı: klasöre dokunulmaz.
fn preparing() -> bool {
    PREPARED
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .is_some_and(|(_, at)| at.elapsed() < Duration::from_secs(15 * 60))
}

fn take_prepared() -> Option<PathBuf> {
    PREPARED
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
        .filter(|(_, at)| at.elapsed() < Duration::from_secs(15 * 60))
        .map(|(p, _)| p)
}

fn running() -> bool {
    crate::join::client::minecraft_running()
}

fn launcher_open(launcher: Launcher) -> bool {
    match launcher {
        Launcher::TLauncher => tlauncher::running(),
        Launcher::Official => client::launch::launcher_running(),
        Launcher::Prism | Launcher::CurseForge | Launcher::ModrinthApp => false,
    }
}

/// Launcher açıldı: oyun başlayıp kapanana kadar izlenir, sonra çöküş incelenir. TLauncher'da
/// klasör oyuncuya geri verilir. Oyun hiç açılmadan launcher kapatılırsa da.
pub fn watch_game(app: &AppHandle, launcher: Launcher) {
    if WATCHING.swap(true, Ordering::SeqCst) {
        return;
    }
    let Some(mods) = take_prepared() else {
        WATCHING.store(false, Ordering::SeqCst);
        return;
    };
    let app = app.clone();
    std::thread::spawn(move || {
        let since = SystemTime::now();
        let start = Instant::now();
        let mut seen = false;
        loop {
            std::thread::sleep(Duration::from_secs(5));
            if running() {
                seen = true;
            } else if seen
                || start.elapsed() > Duration::from_secs(60 * 60)
                || (start.elapsed() > Duration::from_secs(120) && !launcher_open(launcher))
            {
                break;
            }
        }
        // Oyunun dosyaları bırakması için kısa bir bekleme.
        std::thread::sleep(Duration::from_secs(3));
        if seen && let Some(game) = mods.parent() {
            inspect(&app, game, &mods, since, launcher);
        }
        if launcher == Launcher::TLauncher {
            hand_back(&app, &mods);
        }
        WATCHING.store(false, Ordering::SeqCst);
    });
}

fn hand_back(
    app: &AppHandle,
    mods: &Path,
) -> Option<(usize, usize, Vec<crate::doctor::files::Move>)> {
    match client::hand_back(mods) {
        Ok((off, back)) => {
            if !(off.is_empty() && back.is_empty()) {
                crate::companion::log(
                    app,
                    &format!(
                        "TLauncher: oyun bitti, Cubby'nin {} dosyası kenara, kendi {} mod geri",
                        off.len(),
                        back.len()
                    ),
                );
            }
            let (a, b) = (off.len(), back.len());
            Some((a, b, off.into_iter().chain(back).collect()))
        }
        Err(e) => {
            crate::companion::log(
                app,
                &format!("TLauncher: mods klasörü geri verilemedi: {e}"),
            );
            None
        }
    }
}

/// Kurtarma: Cubby oyun sürerken kapandıysa (ya da bilgisayar kapandıysa) TLauncher'ın klasörü
/// oyuncuya geri verilmemiş olabilir. İzleyici çalışırken ve oyun açıkken dokunulmaz.
pub fn check_tlauncher(app: &AppHandle, notify: bool) -> Option<Fix> {
    if WATCHING.load(Ordering::SeqCst) || preparing() {
        return None;
    }
    // Sunucu açıkken oyuncu oyuna TLauncher'dan kendisi girebilir: dünyanın modları yerinde kalır.
    if app
        .state::<crate::commands::AppState>()
        .servers
        .any_active()
    {
        return None;
    }
    let Ok(crate::client_cmds::Target::Mc {
        mc,
        launcher: Launcher::TLauncher,
    }) = crate::client_cmds::target(app)
    else {
        return None;
    };
    let mods = mc.join("mods");
    if !client::needs_hand_back(&mods) || running() {
        return None;
    }
    let (_, back, moves) = hand_back(app, &mods)?;
    if moves.is_empty() {
        return None;
    }
    let title = if back > 0 {
        tx!(
            "TLauncher'ın mods klasörünü toparladım: kenara aldığım {} modunu geri koydum.",
            "Tidied TLauncher's mods folder: put back {} of your mods I'd set aside.",
            back
        )
    } else {
        tx!(
            "TLauncher'ın mods klasörünü toparladım: Cubby dünyasının modları kendi oyununla çakışmasın diye kenarda.",
            "Tidied TLauncher's mods folder: the Cubby world's mods are set aside so they don't clash with your own game."
        )
    };
    Some(record(app, title, Undo::Moves { moves }, notify))
}

// ---- Çöküşün nedeni ----

/// Okunan metinden çıkan teşhis.
#[derive(Debug, Default, PartialEq)]
pub struct Diagnosis {
    /// Oyun çöktü mü (normal kapanış değil).
    pub crashed: bool,
    /// Sorunlu modlar: (görünen ad, kimlik).
    pub culprits: Vec<(String, String)>,
    /// Bozuk inen jar dosyaları.
    pub broken: Vec<String>,
}

/// Fabric'in "uyumsuz modlar" metni ve çöküş raporunun "Suspected Mods" satırı.
pub fn diagnose(log: &str, report: Option<&str>) -> Diagnosis {
    let mut d = Diagnosis::default();
    let fabric = [
        "Incompatible mods found",
        "incompatible mod set",
        "Some of your mods are incompatible",
        "Mod resolution failed",
    ];
    if fabric.iter().any(|k| log.contains(k)) {
        d.crashed = true;
        // "Mod 'Iris' (iris) 1.9.4+mc1.21.10 requires …" — başka modu ya da Minecraft'ı isteyen mod.
        for line in log.lines() {
            let Some(rest) = line
                .trim_start_matches(|c: char| !c.is_alphabetic())
                .strip_prefix("Mod '")
            else {
                continue;
            };
            let Some((name, rest)) = rest.split_once("' (") else {
                continue;
            };
            let Some((id, rest)) = rest.split_once(')') else {
                continue;
            };
            if !(rest.contains(" requires ")
                || rest.contains("incompatible")
                || rest.contains("breaks"))
            {
                continue;
            }
            if !d.culprits.iter().any(|(_, i)| i == id) {
                d.culprits.push((name.to_string(), id.to_string()));
            }
        }
    }
    let crash_markers = [
        "---- Minecraft Crash Report ----",
        "Minecraft has crashed",
        "#@!@# Game crashed!",
    ];
    if report.is_some() || crash_markers.iter().any(|k| log.contains(k)) {
        d.crashed = true;
    }
    if let Some(r) = report {
        // "Suspected Mods: Iris (iris), Version: …" — bilinmiyorsa "None" ya da "Unknown".
        if let Some(line) = r
            .lines()
            .find(|l| l.trim_start().starts_with("Suspected Mod"))
        {
            let tail = line.split_once(':').map(|(_, t)| t).unwrap_or("");
            if let Some((name, rest)) = tail.trim().split_once(" (")
                && let Some((id, _)) = rest.split_once(')')
                && !["minecraft", "fabricloader", "java"].contains(&id)
                && !d.culprits.iter().any(|(_, i)| i == id)
            {
                d.culprits.push((name.to_string(), id.to_string()));
            }
        }
    }
    // Bozuk jar: "zip END header not found", "ZipException", "invalid LOC header" ve bir mods yolu.
    let zip = [
        "ZipException",
        "zip END header",
        "invalid LOC header",
        "error in opening zip file",
    ];
    for text in [Some(log), report].into_iter().flatten() {
        for line in text.lines().filter(|l| zip.iter().any(|k| l.contains(k))) {
            if let Some(file) = jar_in(line)
                && !d.broken.contains(&file)
            {
                d.crashed = true;
                d.broken.push(file);
            }
        }
    }
    d
}

/// Satırdaki `mods\x.jar` ya da `mods/x.jar` dosya adı.
fn jar_in(line: &str) -> Option<String> {
    let lower = line.to_ascii_lowercase();
    let at = lower.find(".jar")?;
    let head = &line[..at + 4];
    let start = head.rfind(['\\', '/'])? + 1;
    let before = &lower[..start];
    if !(before.ends_with("mods\\") || before.ends_with("mods/")) {
        return None;
    }
    Some(head[start..].to_string())
}

/// Başlatmadan sonra yazılmış dosyanın metni.
fn newer(path: &Path, since: SystemTime) -> Option<String> {
    let modified = std::fs::metadata(path).and_then(|m| m.modified()).ok()?;
    if modified < since {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

pub(crate) fn latest_report(game: &Path, since: SystemTime) -> Option<String> {
    let mut reports: Vec<_> = std::fs::read_dir(game.join("crash-reports"))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path())))
        .filter(|(at, _)| *at >= since)
        .collect();
    reports.sort();
    reports.pop().and_then(|(_, p)| newer(&p, since))
}

/// Mod kimliğini `mods`'taki dosyaya eşler.
fn file_of(mods: &Path, id: &str) -> Option<String> {
    std::fs::read_dir(mods)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("jar")))
        .find(|p| client::mod_id(p).as_deref() == Some(id))
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
}

/// Oyun kapandı: nedeni bulunup düzeltilir.
fn inspect(app: &AppHandle, game: &Path, mods: &Path, since: SystemTime, launcher: Launcher) {
    let log = newer(&game.join("logs").join("latest.log"), since).unwrap_or_default();
    let report = latest_report(game, since);
    let d = diagnose(&log, report.as_deref());
    if !d.crashed {
        return;
    }
    // Mod listesi, düzeltme dosyaları kenara almadan önce.
    let context = Context {
        launcher: Some(format!("{launcher:?}")),
        culprits: d
            .culprits
            .iter()
            .map(|(_, id)| id.clone())
            .chain(d.broken.iter().cloned())
            .collect(),
        ..Context::default()
    }
    .with_mods(mods);
    // Oyuncunun kendi modları: kenara (geri alınabilir). Cubby'ninkiler: bir sonraki açılışta
    // eşitleme düzeltir ya da dünyanın sahibi günceller.
    let mut own = Vec::new();
    let mut names = Vec::new();
    let mut cubby_names = Vec::new();
    for (name, id) in &d.culprits {
        let Some(file) = file_of(mods, id) else {
            continue;
        };
        if client::is_cubby_file(mods, &file) {
            cubby_names.push(name.clone());
        } else {
            own.push(file);
            names.push(name.clone());
        }
    }
    let mut broken_cubby = 0;
    for file in &d.broken {
        if client::is_cubby_file(mods, file) {
            // Bozuk inmiş: silinir, bir sonraki açılışta yeniden iner.
            if std::fs::remove_file(mods.join(file)).is_ok() {
                broken_cubby += 1;
            }
        } else if !own.contains(file) {
            own.push(file.clone());
            names.push(file.trim_end_matches(".jar").to_string());
        }
    }
    let mut fixed = false;
    if !own.is_empty()
        && let Ok(moves) = client::set_aside(mods, &own)
        && !moves.is_empty()
    {
        fixed = true;
        record(
            app,
            tx!(
                "Oyun {} yüzünden kapandı; o modu bu dünya için kenara aldım. Tekrar Oyna'ya bas.",
                "The game closed because of {}; I set that mod aside for this world. Press Play again.",
                names.join(", ")
            ),
            Undo::Moves { moves },
            true,
        );
    }
    if broken_cubby > 0 {
        fixed = true;
        record(
            app,
            tx!(
                "Oyun bozuk inmiş bir mod yüzünden kapandı; sildim, Oyna'ya basınca yeniden iner.",
                "The game closed because a mod downloaded broken; I removed it, it downloads again when you press Play."
            ),
            Undo::None,
            true,
        );
    }
    if !cubby_names.is_empty() {
        fixed = true;
        tell(
            app,
            tx!(
                "Oyun kapandı: bu dünyanın modlarından {} bu Minecraft sürümüyle uyumsuz. Dünyanın sahibi Cubby'de modları güncelleyince düzelir.",
                "The game closed: {} from this world's mods doesn't work with this Minecraft version. It's fixed once the world's owner updates the mods in Cubby.",
                cubby_names.join(", ")
            ),
        );
    }
    let (message, trace) = reports::crash_text(&log, report.as_deref()).unwrap_or_else(|| {
        let why = if context.culprits.is_empty() {
            "neden bulunamadı".to_string()
        } else {
            format!("sorunlu mod: {}", context.culprits.join(", "))
        };
        (format!("Oyun çöktü, {why}"), String::new())
    });
    reports::submit(
        Kind::Game,
        "game",
        message,
        trace,
        Context {
            fixed: Some(fixed),
            ..context
        },
        Vec::new(),
    );
    if !fixed {
        crate::companion::log(
            app,
            &format!(
                "kontrolcü: oyun çöktü, neden bulunamadı ({})",
                game.display()
            ),
        );
        tell(
            app,
            tx!(
                "Oyun beklenmedik şekilde kapandı. Tekrar Oyna'ya basmayı dene; yine olursa bana haber ver.",
                "The game closed unexpectedly. Try pressing Play again; if it happens again, let us know."
            ),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Arkadaşın TLauncher'da gördüğü gerçek hata metni.
    const FRIEND: &str = "[main/ERROR]: Incompatible mods found!
net.fabricmc.loader.impl.FormattedException: Some of your mods are incompatible with the game or each other!
A potential solution has been determined, this may resolve your problem:
\t - Remove mod 'Cubby' (cubby) 0.1.0 (C:\\Users\\PC\\AppData\\Roaming\\.minecraft\\mods\\cubby-companion-26.4.jar).
\t - Replace 'Minecraft' (minecraft) 26.4 with version 1.21.10.
More details:
\t - Mod 'Fabric API' (fabric-api) 0.138.3+1.21.10 requires any version between 1.21.10- (inclusive) and 1.21.11- (exclusive) of 'Minecraft' (minecraft), but only the wrong version is present: 26.4!
\t - Mod 'Iris' (iris) 1.9.4+mc1.21.10 requires version 1.21.9-rc.1, version 1.21.9 or version 1.21.10 of 'Minecraft' (minecraft), but only the wrong version is present: 26.4!";

    #[test]
    fn finds_the_mods_from_fabrics_message() {
        let d = diagnose(FRIEND, None);
        assert!(d.crashed);
        assert_eq!(
            d.culprits,
            vec![
                ("Fabric API".to_string(), "fabric-api".to_string()),
                ("Iris".to_string(), "iris".to_string())
            ],
            "Cubby'nin kendisi 'Remove mod' önerisinde ama suçlu değil"
        );
    }

    #[test]
    fn reads_the_suspected_mod_and_broken_jars() {
        let report =
            "---- Minecraft Crash Report ----\nSuspected Mods: Sodium (sodium), Version: 0.6\n";
        let d = diagnose("", Some(report));
        assert!(d.crashed);
        assert_eq!(
            d.culprits,
            vec![("Sodium".to_string(), "sodium".to_string())]
        );

        let log = "java.util.zip.ZipException: zip END header not found at C:\\x\\.minecraft\\mods\\lithium.jar";
        assert_eq!(diagnose(log, None).broken, vec!["lithium.jar".to_string()]);
    }

    #[test]
    fn a_normal_exit_is_not_a_crash() {
        let d = diagnose("[Render thread/INFO]: Stopping!", None);
        assert_eq!(d, Diagnosis::default());
        let unknown = diagnose(
            "",
            Some("---- Minecraft Crash Report ----\nSuspected Mods: None"),
        );
        assert!(unknown.crashed && unknown.culprits.is_empty());
    }
}
