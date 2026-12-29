//! Java'nın açılış önbelleği (AOT, Java 25+): Fabric sunucusu ölçümde %11-18, oyunla yan yana %18-26
//! daha erken hazır oldu. İlk oturumda Java not tutar, dünya kapandıktan sonra dosya arka planda
//! oluşur. Dosya (~125 MB) Minecraft + Fabric + Java sürümüne aittir, bütün dünyalar ortak kullanır.
//! Oyuncu hiçbir şey görmez: önbellekle açılamayan dünya onu siler, oluşturulamıyorsa vazgeçilir.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Listener, Manager};

use crate::error::{AppError, AppResult};
use crate::hash::{HashAlgo, hash_bytes};
use crate::java::JavaInfo;
use crate::loaders::LAUNCHER_JAR;
use crate::server::EVENT_STATUS;
use crate::util::{BELOW_NORMAL_PRIORITY, hide_console_with, tie_to_app};

const DIR: &str = "start-cache";
const CACHE: &str = "cache.aot";
/// Java'nın oturumda tuttuğu not; önbellek bundan oluşur.
const NOTES: &str = "notes.conf";
const JOB: &str = "job.json";
const FAILS: &str = "fails";
/// AOT önbelleği tek komutla bu sürümden beri oluşuyor.
const SINCE: u32 = 25;
/// Bu kadar başarısızlıktan sonra klasör eskiyene kadar denenmez.
const GIVE_UP: usize = 2;
const UNUSED: Duration = Duration::from_secs(45 * 24 * 60 * 60);
/// Yarım kalan iş, Cubby açıldıktan bu kadar sonra tamamlanır.
const RESUME_AFTER: Duration = Duration::from_secs(30);
const BUILD_LIMIT: Duration = Duration::from_secs(3 * 60);

/// Önbelleği oluşturacak komut (`job.json`): Cubby arada kapanırsa sonra tamamlanır.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Job {
    java: String,
    flags: Vec<String>,
}

/// Dünyanın bu açılışında önbellekle yapılan.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Run {
    dir: PathBuf,
    recording: bool,
    ready: bool,
}

pub struct StartCache {
    root: PathBuf,
    runs: Mutex<HashMap<String, Run>>,
}

fn fails(dir: &Path) -> usize {
    std::fs::read_to_string(dir.join(FAILS))
        .ok()
        .and_then(|s| s.trim().parse().ok())
        .unwrap_or(0)
}

/// Önbelleği ve yarım işi siler; başarısızlık sayısı kalır.
fn discard(dir: &Path, failed: bool) {
    let n = fails(dir) + usize::from(failed);
    for f in [CACHE, NOTES, JOB] {
        let _ = std::fs::remove_file(dir.join(f));
    }
    if failed {
        let _ = std::fs::write(dir.join(FAILS), n.to_string());
    }
}

/// Açılışa eklenecek seçenek; önbellek bu sunucuya uymuyorsa ya da şu an oluşuyorsa `None`.
fn plan(
    root: &Path,
    java: &JavaInfo,
    args: &[String],
    server: &Path,
) -> Option<(Run, Vec<String>)> {
    let jar = args.iter().position(|a| a == "-jar")?;
    if java.major < SINCE || args.get(jar + 1).is_none_or(|a| a != LAUNCHER_JAR) {
        return None;
    }
    // Başlatıcının içinde Minecraft ve Fabric sürümü yazar: aynı dosya, aynı önbellek.
    let jar_file = server.join(LAUNCHER_JAR);
    let launcher = std::fs::read(&jar_file).ok()?;
    let mut key = format!("{}\n{}\n", java.path, java.version).into_bytes();
    key.extend(&launcher);
    let dir = root.join(&hash_bytes(HashAlgo::Sha1, &key)[..16]);

    let run = |recording| Run {
        dir: dir.clone(),
        recording,
        ready: false,
    };
    let cache = dir.join(CACHE);
    if let Ok(f) = std::fs::File::options().append(true).open(&cache) {
        // Kullanılan önbellek eskimez (`prune`).
        let _ = f.set_modified(SystemTime::now());
        return Some((
            run(false),
            vec![format!("-XX:AOTCache={}", cache.display())],
        ));
    }
    if fails(&dir) >= GIVE_UP || dir.join(JOB).exists() {
        return None;
    }
    let job = Job {
        java: java.path.clone(),
        flags: args[..jar].to_vec(),
    };
    std::fs::create_dir_all(&dir).ok()?;
    std::fs::write(dir.join(LAUNCHER_JAR), launcher).ok()?;
    // Java, tarihi notlardakinden farklı başlatıcıyla önbellek oluşturmaz.
    std::fs::File::options()
        .append(true)
        .open(dir.join(LAUNCHER_JAR))
        .and_then(|f| f.set_modified(std::fs::metadata(&jar_file)?.modified()?))
        .ok()?;
    std::fs::write(dir.join(JOB), serde_json::to_vec(&job).ok()?).ok()?;
    let notes = dir.join(NOTES).display().to_string();
    Some((
        run(true),
        vec![
            "-XX:AOTMode=record".into(),
            format!("-XX:AOTConfiguration={notes}"),
        ],
    ))
}

/// Dünya kapandı: önbelleğin oluşturulacağı klasör (varsa).
fn closed(run: Run, crashed: bool) -> Option<PathBuf> {
    match (run.recording, run.ready) {
        // Önbellekle açılamadı: nedeni o olmayabilir ama sonraki açılış onsuz denensin.
        (false, false) if crashed => discard(&run.dir, true),
        (false, _) => {}
        (true, _) if crashed => discard(&run.dir, true),
        // Açılmadan durdurulan dünyanın notu eksik olur.
        (true, false) => discard(&run.dir, false),
        (true, true) if run.dir.join(NOTES).exists() => return Some(run.dir),
        (true, true) => discard(&run.dir, true),
    }
    None
}

/// Notlardan önbelleği oluşturur (düşük öncelikle, ölçümde ~3 sn).
async fn build(dir: &Path) -> AppResult<()> {
    let job: Job = serde_json::from_slice(&std::fs::read(dir.join(JOB))?)?;
    let made = dir.join("new.aot");
    let mut cmd = tokio::process::Command::new(&job.java);
    cmd.args(&job.flags)
        .arg("-XX:AOTMode=create")
        .arg(format!(
            "-XX:AOTConfiguration={}",
            dir.join(NOTES).display()
        ))
        .arg(format!("-XX:AOTCache={}", made.display()))
        .args(["-jar", LAUNCHER_JAR])
        .current_dir(dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    hide_console_with(&mut cmd, BELOW_NORMAL_PRIORITY);
    let mut child = cmd.spawn()?;
    tie_to_app(&child);
    let done = tokio::time::timeout(BUILD_LIMIT, child.wait()).await;
    let ok = matches!(done, Ok(Ok(s)) if s.success()) && made.exists();
    // Süresi dolan süreç dosyayı bırakmadan silinemez.
    let _ = child.kill().await;
    discard(dir, !ok);
    if !ok {
        let _ = std::fs::remove_file(&made);
        return Err(AppError::msg(format!(
            "java önbelleği oluşturamadı: {done:?}"
        )));
    }
    std::fs::rename(&made, dir.join(CACHE))?;
    let _ = std::fs::remove_file(dir.join(FAILS));
    Ok(())
}

/// Uzun süredir kullanılmayanları siler, yarım kalan işleri verir (Cubby açılırken).
fn prune(root: &Path, now: SystemTime) -> Vec<PathBuf> {
    let mut left = Vec::new();
    for dir in std::fs::read_dir(root).into_iter().flatten().flatten() {
        let dir = dir.path();
        let used = [CACHE, FAILS, JOB]
            .iter()
            .filter_map(|f| std::fs::metadata(dir.join(f)).ok()?.modified().ok())
            .max();
        if used.is_none_or(|t| now.duration_since(t).is_ok_and(|age| age > UNUSED)) {
            let _ = std::fs::remove_dir_all(&dir);
            continue;
        }
        let _ = std::fs::remove_file(dir.join("new.aot"));
        if dir.join(JOB).exists() {
            if dir.join(NOTES).exists() {
                left.push(dir);
            } else {
                discard(&dir, false);
            }
        }
    }
    left
}

impl StartCache {
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Run>> {
        self.runs.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// Sunucunun Java seçeneklerine önbelleği ekler; uygun değilse hiçbir şey değişmez.
pub fn apply(app: &AppHandle, id: &str, java: &JavaInfo, args: &mut Vec<String>, server: &Path) {
    let cache = app.state::<StartCache>();
    let mut runs = cache.lock();
    runs.remove(id);
    if let Some((run, extra)) = plan(&cache.root, java, args, server) {
        args.splice(0..0, extra);
        runs.insert(id.to_string(), run);
    }
}

async fn build_and_log(app: &AppHandle, dir: &Path) {
    let line = match build(dir).await {
        Ok(()) => "açılış önbelleği hazır".to_string(),
        Err(e) => format!("açılış önbelleği: {e}"),
    };
    crate::companion::log(app, &line);
}

#[derive(Deserialize)]
struct StatusPayload {
    id: String,
    status: String,
}

pub fn install(app: &AppHandle, data: &Path) {
    let root = data.join(DIR);
    let left = prune(&root, SystemTime::now());
    app.manage(StartCache {
        root,
        runs: Mutex::default(),
    });
    if !left.is_empty() {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(RESUME_AFTER).await;
            for dir in left {
                build_and_log(&app, &dir).await;
            }
        });
    }
    let handle = app.clone();
    app.listen_any(EVENT_STATUS, move |event| {
        let Ok(p) = serde_json::from_str::<StatusPayload>(event.payload()) else {
            return;
        };
        let cache = handle.state::<StartCache>();
        let crashed = p.status == "crashed";
        if p.status == "running" {
            if let Some(run) = cache.lock().get_mut(&p.id) {
                run.ready = true;
            }
        } else if crashed || p.status == "stopped" {
            let run = cache.lock().remove(&p.id);
            if let Some(dir) = run.and_then(|r| closed(r, crashed)) {
                let app = handle.clone();
                tauri::async_runtime::spawn(async move { build_and_log(&app, &dir).await });
            }
        }
    });
}

/// Java'nın önbellek notları konsolda görünmez: `[1.2s][warning][aot] …`, `AOTConfiguration recorded: …`.
pub fn is_note(line: &str) -> bool {
    let line = line.trim_start();
    // Minecraft'ın satırları saatle başlar (`[18:30:47] [`), Java'nınkiler geçen süreyle.
    let java_log = || {
        let (time, rest) = line.strip_prefix('[')?.split_once("s][")?;
        time.parse::<f32>().ok()?;
        Some(rest.split_once("][")?.1.starts_with("aot"))
    };
    line.starts_with("AOTConfiguration recorded") || java_log().unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn java(major: u32) -> JavaInfo {
        JavaInfo {
            path: "java".into(),
            major,
            version: major.to_string(),
            managed: false,
        }
    }

    fn args(jar: &str) -> Vec<String> {
        ["-Xmx4G", "-XX:+UseG1GC", "-jar", jar, "nogui"]
            .map(String::from)
            .to_vec()
    }

    /// (önbellek klasörü, sunucu klasörü)
    fn dirs(name: &str) -> (PathBuf, PathBuf) {
        let base =
            std::env::temp_dir().join(format!("cubby-cache-{name}-{}", uuid::Uuid::new_v4()));
        let server = base.join("server");
        std::fs::create_dir_all(&server).unwrap();
        std::fs::write(server.join(LAUNCHER_JAR), b"26.4").unwrap();
        (base.join(DIR), server)
    }

    #[test]
    fn records_once_then_uses_the_same_file_for_every_world() {
        let (root, server) = dirs("ortak");
        let a = args(LAUNCHER_JAR);
        let (mut run, extra) = plan(&root, &java(25), &a, &server).unwrap();
        assert!(run.recording && extra[0] == "-XX:AOTMode=record");
        let job: Job = serde_json::from_slice(&std::fs::read(run.dir.join(JOB)).unwrap()).unwrap();
        assert_eq!(job.flags, ["-Xmx4G", "-XX:+UseG1GC"]);
        let date = |d: &Path| d.join(LAUNCHER_JAR).metadata().unwrap().modified().unwrap();
        assert_eq!(date(&run.dir), date(&server));
        // Not tutulurken açılan ikinci dünya beklemez, not da tutmaz.
        assert!(plan(&root, &java(25), &a, &server).is_none());

        run.ready = true;
        std::fs::write(run.dir.join(NOTES), b"not").unwrap();
        assert_eq!(closed(run.clone(), false), Some(run.dir.clone()));
        discard(&run.dir, false);
        std::fs::write(run.dir.join(CACHE), b"aot").unwrap();
        let (used, extra) = plan(&root, &java(25), &a, &server).unwrap();
        assert!(!used.recording && used.dir == run.dir);
        assert!(extra[0].starts_with("-XX:AOTCache=") && extra.len() == 1);

        std::fs::write(server.join(LAUNCHER_JAR), b"26.5").unwrap();
        let (other, _) = plan(&root, &java(25), &a, &server).unwrap();
        assert_ne!(other.dir, run.dir, "başka sürümün önbelleği ayrı");
        std::fs::remove_dir_all(root.parent().unwrap()).ok();
    }

    #[test]
    fn old_java_and_other_servers_stay_as_they_are() {
        let (root, server) = dirs("uymaz");
        assert!(plan(&root, &java(21), &args(LAUNCHER_JAR), &server).is_none());
        assert!(plan(&root, &java(25), &args("paper.jar"), &server).is_none());
        assert!(!root.exists());
        std::fs::remove_dir_all(root.parent().unwrap()).ok();
    }

    #[test]
    fn a_cache_that_does_not_open_is_dropped_and_given_up() {
        let (root, server) = dirs("bozuk");
        let a = args(LAUNCHER_JAR);
        let (run, _) = plan(&root, &java(25), &a, &server).unwrap();
        // Açılmadan durdurmak başarısızlık sayılmaz.
        assert_eq!(closed(run.clone(), false), None);
        assert_eq!(fails(&run.dir), 0);

        std::fs::write(run.dir.join(CACHE), b"aot").unwrap();
        let (used, _) = plan(&root, &java(25), &a, &server).unwrap();
        // Açıldıktan sonraki çökme önbellekten değildir.
        let ready = Run {
            ready: true,
            ..used.clone()
        };
        assert_eq!(closed(ready, true), None);
        assert!(run.dir.join(CACHE).exists());
        closed(used, true);
        assert!(!run.dir.join(CACHE).exists());

        let (again, _) = plan(&root, &java(25), &a, &server).unwrap();
        assert!(again.recording);
        closed(again, true);
        assert!(plan(&root, &java(25), &a, &server).is_none(), "vazgeçildi");
        std::fs::remove_dir_all(root.parent().unwrap()).ok();
    }

    #[test]
    fn prune_drops_unused_and_returns_unfinished() {
        let (root, _) = dirs("eski");
        let make = |name: &str, files: &[&str]| {
            let d = root.join(name);
            std::fs::create_dir_all(&d).unwrap();
            for f in files {
                std::fs::write(d.join(f), b"1").unwrap();
            }
            d
        };
        let (kept, half, stale) = (
            make("a", &[CACHE]),
            make("b", &[JOB, NOTES]),
            make("c", &[JOB]),
        );
        assert_eq!(prune(&root, SystemTime::now()), std::slice::from_ref(&half));
        assert!(kept.join(CACHE).exists() && !stale.join(JOB).exists());
        assert!(prune(&root, SystemTime::now() + UNUSED * 2).is_empty());
        assert!(!kept.exists() && !half.exists());
        std::fs::remove_dir_all(root.parent().unwrap()).ok();
    }

    #[test]
    fn only_java_notes_are_hidden() {
        assert!(is_note(
            "[16.112s][warning][aot] Skipping org/x: Unlinked class"
        ));
        assert!(is_note(" AOTConfiguration recorded: C:/x/notes.conf"));
        assert!(!is_note("[18:30:47] [Server thread/INFO]: Done (0.673s)!"));
        assert!(!is_note(
            "[18:30:47] [Server thread/INFO]: <Ali> [a][b][aot] selam"
        ));
    }

    /// Gerçek sunucuyla: not tutulur, önbellek oluşur, sunucu yalnız onunla açılır.
    /// `CUBBY_GATE_DIR=<sunucu> CUBBY_BENCH_JAVA=<java 25> cargo test live_start_cache -- --ignored --nocapture`
    #[tokio::test]
    #[ignore = "Java 25 ve kurulu bir Fabric sunucusu gerekir"]
    async fn live_start_cache_opens_a_real_server() {
        use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

        let server = PathBuf::from(std::env::var("CUBBY_GATE_DIR").unwrap());
        let java = crate::java::probe(std::env::var("CUBBY_BENCH_JAVA").unwrap())
            .await
            .unwrap();
        let (root, _) = dirs("canlı");
        let mut base = vec!["-Xmx4096M".to_string(), "-Dstdout.encoding=UTF-8".into()];
        base.extend(crate::boost::jvm_flags(4096, java.major));
        base.extend(["-jar", LAUNCHER_JAR, "nogui"].map(String::from));
        let open = async |extra: Vec<String>| {
            let began = std::time::Instant::now();
            let mut child = tokio::process::Command::new(&java.path)
                .args(extra)
                .args(&base)
                .current_dir(&server)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .kill_on_drop(true)
                .spawn()
                .unwrap();
            let mut stdin = child.stdin.take().unwrap();
            let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
            let (mut took, mut notes) = (0.0, 0);
            while let Ok(Some(l)) = lines.next_line().await {
                notes += usize::from(is_note(&l));
                if l.contains("Done (") {
                    took = began.elapsed().as_secs_f32();
                    stdin.write_all(b"stop\n").await.unwrap();
                }
            }
            child.wait().await.unwrap();
            assert!(took > 0.0, "sunucu açılmadı");
            println!("hazır {took:.1} sn · gizlenen {notes} satır");
        };

        let (mut run, extra) = plan(&root, &java, &base, &server).unwrap();
        open(extra).await;
        run.ready = true;
        let dir = closed(run, false).expect("not yok");
        let began = std::time::Instant::now();
        build(&dir).await.unwrap();
        println!("oluşturma {:.1} sn", began.elapsed().as_secs_f32());
        let mut left: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .map(|f| f.unwrap().file_name().into_string().unwrap())
            .collect();
        left.sort();
        assert_eq!(left, [CACHE, LAUNCHER_JAR]);

        let (run, mut extra) = plan(&root, &java, &base, &server).unwrap();
        assert!(!run.recording);
        // `on`: önbellek kullanılamazsa Java hiç açılmaz.
        extra.push("-XX:AOTMode=on".into());
        open(extra).await;
        std::fs::remove_dir_all(root.parent().unwrap()).unwrap();
    }
}
