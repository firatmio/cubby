//! Sunucu ayarlarına Cubby'nin bir kez yaptığı dokunuşlar: var olan dünyalar yeni varsayılanları
//! ilk açılışta alır, sonra kullanıcının seçimine bir daha karışılmaz.

use std::path::Path;

use crate::error::AppResult;
use crate::properties::Properties;

/// Dünyanın meta klasöründe: bu sürümün dokunuşları yapıldı.
const MARK: &str = "tuned-1";
/// Paper'ın ayar dosyaları ilk açılışta oluşur; dokunuşlar ondan sonraki açılışta, bir kez.
const PAPER_MARK: &str = "paper-tuned-1";

/// Paper (ve Spigot) ayarlarından oyunun davranışını değiştirmeyenler: (dosya, anahtar, Paper'ın
/// varsayılanı, Cubby'nin değeri). Yalnız değer hâlâ varsayılansa değiştirilir.
///
/// - `optimize-explosions`: patlamanın hasar hesabını önbellekten okur; sonuç aynı, TNT'de çok
///   daha az işlem.
/// - `max-auto-save-chunks-per-tick`: otomatik kayıt bir tick'te en çok bu kadar chunk yazar;
///   düşük değer kaydı tick'lere yayar, kayıt anındaki takılma azalır.
/// - `save-user-cache-on-stop-only`: oyuncu önbelleği her girişte değil kapanışta diske yazılır.
///
/// Redstone motoru (Alternate Current), varlık menzilleri ve doğma sınırları bilerek yok: bazı
/// düzenekleri ve çiftlikleri değiştirir.
const PAPER_TWEAKS: &[(&str, &str, &str, &str)] = &[
    (
        "config/paper-world-defaults.yml",
        "optimize-explosions",
        "false",
        "true",
    ),
    (
        "config/paper-world-defaults.yml",
        "max-auto-save-chunks-per-tick",
        "24",
        "8",
    ),
    (
        "spigot.yml",
        "save-user-cache-on-stop-only",
        "false",
        "true",
    ),
];

/// Yeni ve var olan dünyalarda aynı varsayılanlar.
///
/// `sync-chunk-writes=false`: Minecraft'ın varsayılanında otomatik kayıt diske yazılana kadar
/// bekler; Windows'ta bu oyunda kısa takılmalar demek. Bedeli: elektrik ani kesilirse son birkaç
/// saniyelik değişiklik kaybolabilir.
pub fn set_defaults(props: &mut Properties) {
    props.set("sync-chunk-writes", "false");
}

/// Açılıştan önce: bu dünyada daha önce yapılmadıysa varsayılanları uygular. Kullanıcı sonradan
/// Tüm ayarlar'dan değiştirirse işaret durduğu için ona dokunulmaz.
pub fn apply_once(meta: &Path, server_dir: &Path) -> AppResult<()> {
    let mark = meta.join(MARK);
    if mark.exists() {
        return Ok(());
    }
    let mut props = Properties::load(server_dir)?;
    // Yalnız Minecraft'ın varsayılanı (ya da hiç yazılmamışsa); başka bir seçim olduğu gibi kalır.
    if props.get_bool("sync-chunk-writes").unwrap_or(true) {
        set_defaults(&mut props);
        props.save(server_dir)?;
    }
    std::fs::create_dir_all(meta)?;
    std::fs::write(&mark, b"")?;
    Ok(())
}

/// YAML'da `key: from` satırını `key: to` yapar; girinti ve satır sonları korunur. Anahtar
/// dosyada tek olmalı; yoksa ya da değer başkaysa `None`.
fn set_yaml_leaf(text: &str, key: &str, from: &str, to: &str) -> Option<String> {
    let is_key = |l: &str| {
        l.trim_start()
            .strip_prefix(key)
            .is_some_and(|rest| rest.starts_with(':'))
    };
    if text.lines().filter(|l| is_key(l)).count() != 1 {
        return None;
    }
    let mut out = String::with_capacity(text.len() + 8);
    for raw in text.split_inclusive('\n') {
        let line = raw.trim_end_matches(['\r', '\n']);
        if is_key(line) {
            let indent = &line[..line.len() - line.trim_start().len()];
            if line.trim_start()[key.len() + 1..].trim() != from {
                return None;
            }
            out.push_str(&format!("{indent}{key}: {to}"));
            out.push_str(&raw[line.len()..]);
        } else {
            out.push_str(raw);
        }
    }
    Some(out)
}

/// Paper dünyasında, ayar dosyaları oluştuktan sonraki ilk açılışta: `PAPER_TWEAKS` bir kez.
/// Paper olmayan dünyada dosya yoktur, bir şey yapılmaz.
pub fn apply_paper_once(meta: &Path, server_dir: &Path) -> AppResult<()> {
    let mark = meta.join(PAPER_MARK);
    if mark.exists() || !server_dir.join(PAPER_TWEAKS[0].0).exists() {
        return Ok(());
    }
    for (file, key, from, to) in PAPER_TWEAKS {
        let path = server_dir.join(file);
        let Ok(text) = std::fs::read_to_string(&path) else {
            continue;
        };
        if let Some(next) = set_yaml_leaf(&text, key, from, to) {
            std::fs::write(&path, next)?;
        }
    }
    std::fs::create_dir_all(meta)?;
    std::fs::write(&mark, b"")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dirs(name: &str) -> (std::path::PathBuf, std::path::PathBuf) {
        let root = std::env::temp_dir().join(format!("cubby-tuning-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (meta, server) = (root.join("meta"), root.join("server"));
        std::fs::create_dir_all(&server).unwrap();
        (meta, server)
    }

    fn value(server: &Path) -> Option<String> {
        Properties::load(server)
            .unwrap()
            .get("sync-chunk-writes")
            .map(str::to_string)
    }

    #[test]
    fn default_true_becomes_false_once() {
        let (meta, server) = dirs("true");
        std::fs::write(
            server.join("server.properties"),
            "motd=x\nsync-chunk-writes=true\n",
        )
        .unwrap();
        apply_once(&meta, &server).unwrap();
        assert_eq!(value(&server).as_deref(), Some("false"));
        // Kullanıcı geri açarsa ikinci açılışta dokunulmaz.
        std::fs::write(
            server.join("server.properties"),
            "motd=x\nsync-chunk-writes=true\n",
        )
        .unwrap();
        apply_once(&meta, &server).unwrap();
        assert_eq!(value(&server).as_deref(), Some("true"));
    }

    #[test]
    fn missing_file_gets_default() {
        let (meta, server) = dirs("missing");
        apply_once(&meta, &server).unwrap();
        assert_eq!(value(&server).as_deref(), Some("false"));
        assert!(meta.join(MARK).exists());
    }

    #[test]
    fn yaml_leaf_only_from_default() {
        let text = "chunks:\r\n  auto-save-interval: default\r\n  max-auto-save-chunks-per-tick: 24\r\nenvironment:\r\n  optimize-explosions: false\r\n";
        let next = set_yaml_leaf(text, "max-auto-save-chunks-per-tick", "24", "8").unwrap();
        assert!(next.contains("\r\n  max-auto-save-chunks-per-tick: 8\r\nenvironment:"));
        assert_eq!(next.len(), text.len() - 1);
        assert!(set_yaml_leaf(text, "max-auto-save-chunks-per-tick", "30", "8").is_none());
        assert!(set_yaml_leaf(text, "missing", "x", "y").is_none());
        // Önek eşleşmesi değil, tam anahtar.
        assert!(set_yaml_leaf(text, "auto-save", "default", "x").is_none());
        assert!(set_yaml_leaf("a:\n  k: 1\nb:\n  k: 1\n", "k", "1", "2").is_none());
    }

    #[test]
    fn paper_tweaks_once_and_only_on_paper() {
        let (meta, server) = dirs("paper");
        // Paper değil (ya da henüz açılmadı): dokunulmaz, işaret de bırakılmaz.
        apply_paper_once(&meta, &server).unwrap();
        assert!(!meta.join(PAPER_MARK).exists());

        std::fs::create_dir_all(server.join("config")).unwrap();
        let world = server.join("config/paper-world-defaults.yml");
        std::fs::write(
            &world,
            "chunks:\n  max-auto-save-chunks-per-tick: 12\nenvironment:\n  optimize-explosions: false\n",
        )
        .unwrap();
        std::fs::write(
            server.join("spigot.yml"),
            "settings:\n  save-user-cache-on-stop-only: false\n",
        )
        .unwrap();
        apply_paper_once(&meta, &server).unwrap();
        let w = std::fs::read_to_string(&world).unwrap();
        assert!(w.contains("optimize-explosions: true"));
        // Kullanıcının seçtiği 12 kalır.
        assert!(w.contains("max-auto-save-chunks-per-tick: 12"));
        let s = std::fs::read_to_string(server.join("spigot.yml")).unwrap();
        assert!(s.contains("save-user-cache-on-stop-only: true"));

        // İkinci kez: geri alınan değere dokunulmaz.
        std::fs::write(&world, "environment:\n  optimize-explosions: false\n").unwrap();
        apply_paper_once(&meta, &server).unwrap();
        assert!(
            std::fs::read_to_string(&world)
                .unwrap()
                .contains("optimize-explosions: false")
        );
    }
}

#[cfg(test)]
mod live {
    use super::*;

    /// Gerçek Paper: ilk açılış ayar dosyalarını yazar, dokunuşlar uygulanır, ikinci açılış hatasız
    /// olmalı ve Paper değerleri geri yazmamalı.
    /// `cargo test --lib paper_tweaks_live -- --ignored --nocapture`
    /// Ayarlar: `CUBBY_BENCH_MC` (26.3), `CUBBY_BENCH_JAVA` (java).
    #[tokio::test]
    #[ignore = "ağ, Java ve birkaç dakika gerekir"]
    async fn paper_tweaks_live() {
        use crate::loaders::{InstallRequest, LoaderKind, Loaders};
        use std::time::Duration;
        use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

        let env = |k: &str, d: &str| std::env::var(k).unwrap_or_else(|_| d.to_string());
        let mc = env("CUBBY_BENCH_MC", "26.3");
        let java = env("CUBBY_BENCH_JAVA", "java");
        let http = reqwest::Client::builder()
            .user_agent(crate::consts::USER_AGENT)
            .build()
            .unwrap();
        let loaders = Loaders::new(http);
        let root = crate::util::live_test_dir("paper-tweaks");
        let _ = std::fs::remove_dir_all(&root);
        let (server, meta) = (root.join("server"), root.join("meta"));
        loaders
            .install(
                LoaderKind::Paper,
                &InstallRequest {
                    mc_version: &mc,
                    loader_version: None,
                    java: None,
                },
                &server,
                &mut |_| {},
            )
            .await
            .unwrap();
        std::fs::write(server.join("eula.txt"), "eula=true\n").unwrap();
        std::fs::write(
            server.join("server.properties"),
            "online-mode=false\nserver-port=25598\nview-distance=4\n",
        )
        .unwrap();

        // Açılır, "Done (" bekler, kapanır; hata satırlarını döner.
        let boot = || {
            let (java, server, args) = (
                java.clone(),
                server.clone(),
                loaders.launch_args(LoaderKind::Paper, &mc, None),
            );
            async move {
                let mut child = tokio::process::Command::new(&java)
                    .args(["-Xms1G", "-Xmx2G", "-Dstdout.encoding=UTF-8"])
                    .args(&args)
                    .current_dir(&server)
                    .stdin(std::process::Stdio::piped())
                    .stdout(std::process::Stdio::piped())
                    .stderr(std::process::Stdio::null())
                    .kill_on_drop(true)
                    .spawn()
                    .unwrap();
                let mut stdin = child.stdin.take().unwrap();
                let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
                let mut errors = Vec::new();
                let done = tokio::time::timeout(Duration::from_secs(600), async {
                    while let Ok(Some(l)) = lines.next_line().await {
                        // oshi (spark'ın sistem bilgisi) Türkçe Windows'ta hep hata yazar.
                        let noise = l.contains("oshi.") || l.contains("Win32Exception");
                        if !noise && (l.contains("ERROR") || l.contains("Exception")) {
                            errors.push(l.clone());
                        }
                        if l.contains("Done (") {
                            return true;
                        }
                    }
                    false
                })
                .await
                .unwrap_or(false);
                assert!(done, "Paper açılmadı: {errors:?}");
                stdin.write_all(b"stop\n").await.unwrap();
                let _ = tokio::time::timeout(Duration::from_secs(120), child.wait()).await;
                errors
            }
        };

        // İlk açılışta dosyalar yok: dokunulmaz, işaret bırakılmaz.
        apply_paper_once(&meta, &server).unwrap();
        assert!(!meta.join(PAPER_MARK).exists());
        boot().await;
        let read = |f: &str| std::fs::read_to_string(server.join(f)).unwrap();
        for (file, key, from, _) in PAPER_TWEAKS {
            let text = read(file);
            let line = text
                .lines()
                .find(|l| l.trim_start().starts_with(&format!("{key}:")));
            println!("{file}: {line:?}");
            assert_eq!(
                line.map(|l| l.trim()),
                Some(format!("{key}: {from}").as_str()),
                "Paper'ın varsayılanı değişmiş"
            );
        }
        apply_paper_once(&meta, &server).unwrap();
        let errors = boot().await;
        assert!(errors.is_empty(), "ikinci açılışta hata: {errors:?}");
        for (file, key, _, to) in PAPER_TWEAKS {
            assert!(
                read(file).contains(&format!("{key}: {to}")),
                "{key} geri yazıldı"
            );
        }
        println!("Paper {mc}: dokunuşlar uygulandı, ikinci açılış hatasız");
        std::fs::remove_dir_all(&root).ok();
    }
}
