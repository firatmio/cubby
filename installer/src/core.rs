//! Kurulumun saf kısmı (iki aşamada ortak): sitenin yanıtını ayrıştırma, indirme adresinin izni, imza doğrulama ve
//! metinler. Pencere ve ağ yok; her platformda test edilir.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use minisign_verify::{PublicKey, Signature};
use serde::Deserialize;

/// 1. aşamanın sorduğu uç: arayüzlü kurulum programı (sitede `web/api/setup-ui.ts`).
pub const SETUP_UI_ENDPOINT: &str = "https://cubby.quacomes.com/api/setup-ui";
/// 2. aşamanın sorduğu uç: Cubby'nin son sürümü (sitede `web/api/latest.ts`).
pub const LATEST_ENDPOINT: &str = "https://cubby.quacomes.com/api/latest";
/// Kurulum yalnız buradan indirilir: Cubby'nin GitHub sürümleri.
pub const ALLOWED_PREFIX: &str = "https://github.com/firatmio/cubby/releases/download/";
/// Tam kurulum dosyası (indirici çalışmazsa elle indirmek için).
pub const FULL_URL: &str = "https://cubby.quacomes.com/download/windows/full";
/// Güncelleyicinin açık anahtarı (`src-tauri/tauri.conf.json` `plugins.updater.pubkey` ile aynı).
pub const PUBKEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEY1MEY5NDcwNTM0QTI1NTcKUldSWEpVcFRjSlFQOVdnK2traWZSRGorSXQ3Q1NncVpaWkUyQmllUXIzZDFyUzFNMTlMUGJJYy8K";
/// Kurulum dosyası bundan büyük olamaz (bozuk ya da kötü niyetli yanıta karşı).
pub const MAX_SIZE: u64 = 256 * 1024 * 1024;

/// `/api/latest` yanıtı.
#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct Latest {
    pub version: String,
    pub url: String,
    pub signature: String,
    #[serde(default)]
    pub size: u64,
}

#[derive(Debug, PartialEq)]
pub enum Problem {
    /// Sitenin yanıtı anlaşılamadı ya da beklenmeyen bir adres gösteriyor.
    BadResponse,
    /// İndirilen dosyanın imzası tutmadı.
    BadSignature,
}

/// Yanıtı ayrıştırır ve denetler: sürüm adı güvenli, adres izinli, boyut makul.
pub fn parse_latest(body: &str, allowed_prefix: &str) -> Result<Latest, Problem> {
    let l: Latest = serde_json::from_str(body).map_err(|_| Problem::BadResponse)?;
    let version_ok = !l.version.is_empty()
        && l.version.len() <= 40
        && l.version
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-');
    let url_ok =
        l.url.starts_with(allowed_prefix) && !l.url.contains("..") && l.url.ends_with(".exe");
    if !version_ok || !url_ok || l.signature.trim().is_empty() || l.size > MAX_SIZE {
        return Err(Problem::BadResponse);
    }
    Ok(l)
}

/// Dosyayı minisign imzasıyla doğrular. `pubkey` ve `signature` Tauri biçiminde (dosyanın
/// tamamının base64'ü).
pub fn verify(data: &[u8], signature: &str, pubkey: &str) -> Result<(), Problem> {
    let text = |b64: &str| -> Result<String, Problem> {
        let raw = STANDARD
            .decode(b64.trim())
            .map_err(|_| Problem::BadSignature)?;
        String::from_utf8(raw).map_err(|_| Problem::BadSignature)
    };
    let key = PublicKey::decode(&text(pubkey)?).map_err(|_| Problem::BadSignature)?;
    let sig = Signature::decode(&text(signature)?).map_err(|_| Problem::BadSignature)?;
    key.verify(data, &sig, false)
        .map_err(|_| Problem::BadSignature)
}

/// İndirilen dosyanın adı: `<önek>-<sürüm>.exe` (sürüm `parse_latest`'te denetlendi).
pub fn file_name(prefix: &str, l: &Latest) -> String {
    format!("{prefix}-{}.exe", l.version)
}

/// Pencerelerdeki metinler.
pub struct Texts {
    pub title: &'static str,
    pub asking: &'static str,
    pub downloading: &'static str,
    pub verifying: &'static str,
    pub offline: &'static str,
    pub server: &'static str,
    pub bad_signature: &'static str,
    pub launch_failed: &'static str,
    pub full_link: &'static str,
    pub retry: &'static str,
}

const TR: Texts = Texts {
    title: "Cubby",
    asking: "Cubby kurulumu hazırlanıyor…",
    downloading: "Cubby kurulumu indiriliyor…",
    verifying: "İndirilen dosya doğrulanıyor…",
    offline: "İnternete bağlanılamadı. Bağlantını kontrol edip tekrar dene.",
    server: "Cubby'nin sunucusu şu an yanıt vermiyor. Biraz sonra tekrar dene.",
    bad_signature: "İndirilen dosya doğrulanamadı, bu yüzden çalıştırılmadı.",
    launch_failed: "Kurulum başlatılamadı.",
    full_link: "İstersen <a href=\"full\">tam kurulum dosyasını</a> indirebilirsin.",
    retry: "Tekrar dene",
};

const EN: Texts = Texts {
    title: "Cubby",
    asking: "Getting Cubby setup ready…",
    downloading: "Downloading Cubby setup…",
    verifying: "Checking the downloaded file…",
    offline: "Couldn't connect to the internet. Check your connection and try again.",
    server: "Cubby's server isn't responding right now. Try again in a moment.",
    bad_signature: "The downloaded file couldn't be verified, so it wasn't run.",
    launch_failed: "Couldn't start the installer.",
    full_link: "You can also download the <a href=\"full\">full installer</a>.",
    retry: "Try again",
};

/// Windows arayüz dili Türkçe (birincil dil 0x1F) ise Türkçe, değilse İngilizce.
pub fn texts(lang_id: u16) -> &'static Texts {
    if lang_id & 0x3ff == 0x1f { &TR } else { &EN }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &[u8] = include_bytes!("../tests/data/sample.bin");
    const SAMPLE_SIG: &str = include_str!("../tests/data/sample.bin.sig");
    const TEST_PUB: &str = include_str!("../tests/data/test.pub");

    fn body(url: &str) -> String {
        format!(r#"{{"version":"0.2.0-beta.9","url":"{url}","signature":"c2ln","size":6850511}}"#)
    }

    #[test]
    fn dogru_imza_kabul() {
        assert_eq!(verify(SAMPLE, SAMPLE_SIG, TEST_PUB), Ok(()));
    }

    #[test]
    fn bozuk_dosya_ve_yanlis_anahtar_red() {
        let mut bad = SAMPLE.to_vec();
        bad[0] ^= 1;
        assert_eq!(
            verify(&bad, SAMPLE_SIG, TEST_PUB),
            Err(Problem::BadSignature)
        );
        // Gerçek anahtar, test anahtarıyla atılmış imzayı kabul etmez.
        assert_eq!(
            verify(SAMPLE, SAMPLE_SIG, PUBKEY),
            Err(Problem::BadSignature)
        );
        assert_eq!(verify(SAMPLE, "çöp", TEST_PUB), Err(Problem::BadSignature));
        assert_eq!(verify(SAMPLE, "", TEST_PUB), Err(Problem::BadSignature));
    }

    #[test]
    fn yanit_ayristirilir() {
        let url = format!("{ALLOWED_PREFIX}v0.2.0-beta.9/Cubby_0.2.0-beta.9_x64-setup.exe");
        let l = parse_latest(&body(&url), ALLOWED_PREFIX).unwrap();
        assert_eq!(l.version, "0.2.0-beta.9");
        assert_eq!(l.size, 6850511);
        assert_eq!(file_name("Cubby-setup", &l), "Cubby-setup-0.2.0-beta.9.exe");
    }

    #[test]
    fn izinsiz_adres_ve_bozuk_yanit_red() {
        for url in [
            "https://evil.example/Cubby_x64-setup.exe",
            "http://github.com/firatmio/cubby/releases/download/v1/Cubby_x64-setup.exe",
            "https://github.com/firatmio/cubby-fake/releases/download/v1/a.exe",
            "https://github.com/firatmio/cubby/releases/download/../../other/a.exe",
            "https://github.com/firatmio/cubby/releases/download/v1/a.msi",
        ] {
            assert_eq!(
                parse_latest(&body(url), ALLOWED_PREFIX),
                Err(Problem::BadResponse),
                "{url}"
            );
        }
        assert_eq!(
            parse_latest("{}", ALLOWED_PREFIX),
            Err(Problem::BadResponse)
        );
        assert_eq!(
            parse_latest("<html>", ALLOWED_PREFIX),
            Err(Problem::BadResponse)
        );
        let ok = format!("{ALLOWED_PREFIX}v1/a.exe");
        let evil_version = body(&ok).replace("0.2.0-beta.9", "..\\\\..\\\\x");
        assert_eq!(
            parse_latest(&evil_version, ALLOWED_PREFIX),
            Err(Problem::BadResponse)
        );
        let huge = body(&ok).replace("6850511", "999999999999");
        assert_eq!(
            parse_latest(&huge, ALLOWED_PREFIX),
            Err(Problem::BadResponse)
        );
    }

    #[test]
    fn anahtar_uygulamayla_ayni() {
        let conf = include_str!("../../src-tauri/tauri.conf.json");
        let v: serde_json::Value = serde_json::from_str(conf).unwrap();
        assert_eq!(v["plugins"]["updater"]["pubkey"].as_str(), Some(PUBKEY));
    }

    #[test]
    fn dil_secimi() {
        assert_eq!(texts(0x041f).downloading, TR.downloading); // tr-TR
        assert_eq!(texts(0x0409).downloading, EN.downloading); // en-US
        assert_eq!(texts(0x0407).downloading, EN.downloading); // de-DE
    }

    /// Gerçek bir sürüm dosyası yerelde varsa gerçek anahtarla doğrular (repoda yok, CI'da atlanır).
    #[test]
    #[ignore]
    fn gercek_surum_dogrulanir() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../src-tauri/target/release/bundle/nsis");
        let exe = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok().map(|e| e.path()))
            .find(|p| p.extension().is_some_and(|x| x == "exe"))
            .expect("yerelde derlenmiş bir kurulum yok");
        let data = std::fs::read(&exe).unwrap();
        let sig = std::fs::read_to_string(exe.with_extension("exe.sig")).unwrap();
        assert_eq!(verify(&data, &sig, PUBKEY), Ok(()));
    }
}
