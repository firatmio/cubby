//! İndir, doğrula, kilitli dosyaya yaz. İki aşama da kullanır: 1. aşama arayüz programını, 2. aşama
//! Cubby'nin kurulumunu bununla alır. Doğrulanmamış dosya diske çalıştırılabilir hâlde hiç yazılmaz.

use crate::core::{self, Latest, Problem};
use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU8, AtomicU64, Ordering};
use std::time::Duration;

/// Paylaşım: başkaları okuyabilir (Windows programı çalıştırırken okur), yazamaz ve silemez.
const FILE_SHARE_READ: u32 = 0x1;

pub const STAGE_ASK: u8 = 0;
pub const STAGE_DOWNLOAD: u8 = 1;
pub const STAGE_VERIFY: u8 = 2;

/// İşçi ile pencerenin ortak durumu.
#[derive(Default)]
pub struct Progress {
    pub stage: AtomicU8,
    pub done: AtomicU64,
    pub total: AtomicU64,
    pub cancel: AtomicBool,
}

impl Progress {
    pub fn reset(&self) {
        self.stage.store(STAGE_ASK, Ordering::Relaxed);
        self.done.store(0, Ordering::Relaxed);
        self.total.store(0, Ordering::Relaxed);
        self.cancel.store(false, Ordering::Relaxed);
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Fail {
    Offline,
    Server,
    Signature,
    /// Diske yazılamadı ya da çalıştırılamadı.
    Launch,
    Cancelled,
}

/// Nereden, neyle doğrulanarak indirileceği.
pub struct Target {
    pub endpoint: String,
    pub allowed: String,
    pub pubkey: String,
    /// Geçici dosyanın adı için önek.
    pub prefix: &'static str,
}

impl Target {
    /// Hata ayıklama derlemesinde ortam değişkenleriyle yerel bir uç ve test anahtarı denenebilir;
    /// yayın derlemesinde adresler ve anahtar sabittir.
    fn with(endpoint: &str, env: &str, prefix: &'static str) -> Self {
        let mut t = Target {
            endpoint: endpoint.into(),
            allowed: core::ALLOWED_PREFIX.into(),
            pubkey: core::PUBKEY.into(),
            prefix,
        };
        #[cfg(debug_assertions)]
        {
            let var = |k: &str| std::env::var(k).ok();
            if let Some(e) = var(env) {
                t.endpoint = e;
            }
            if let Some(a) = var("CUBBY_SETUP_ALLOW") {
                t.allowed = a;
            }
            if let Some(k) = var("CUBBY_SETUP_PUBKEY") {
                t.pubkey = k;
            }
        }
        #[cfg(not(debug_assertions))]
        let _ = env;
        t
    }

    /// 1. aşama: arayüzlü kurulum programı.
    pub fn setup_ui() -> Self {
        Self::with(
            core::SETUP_UI_ENDPOINT,
            "CUBBY_SETUP_UI_ENDPOINT",
            "CubbySetupUI",
        )
    }

    /// 2. aşama: Cubby'nin son sürümünün kurulumu.
    pub fn cubby() -> Self {
        Self::with(core::LATEST_ENDPOINT, "CUBBY_SETUP_ENDPOINT", "Cubby-setup")
    }
}

/// Doğrulanmış, kilitli dosya. `file` bırakılana kadar kimse değiştiremez.
pub struct Fetched {
    pub path: PathBuf,
    pub file: File,
    pub latest: Latest,
}

fn net(e: ureq::Error) -> Fail {
    match e {
        ureq::Error::StatusCode(_) => Fail::Server,
        _ => Fail::Offline,
    }
}

pub fn fetch(t: &Target, p: &Progress) -> Result<Fetched, Fail> {
    let config = ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(15)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        .user_agent("CubbySetup/1")
        .build();
    let agent: ureq::Agent = config.into();

    p.stage.store(STAGE_ASK, Ordering::Relaxed);
    let body = agent
        .get(&t.endpoint)
        .call()
        .map_err(net)?
        .body_mut()
        .with_config()
        .limit(64 * 1024)
        .read_to_string()
        .map_err(|_| Fail::Offline)?;
    let latest = core::parse_latest(&body, &t.allowed).map_err(|_| Fail::Server)?;

    p.stage.store(STAGE_DOWNLOAD, Ordering::Relaxed);
    let mut resp = agent.get(&latest.url).call().map_err(net)?;
    let total = resp
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok()?.parse::<u64>().ok())
        .unwrap_or(latest.size);
    if total > core::MAX_SIZE {
        return Err(Fail::Server);
    }
    p.total.store(total, Ordering::Relaxed);
    let mut reader = resp.body_mut().with_config().limit(core::MAX_SIZE).reader();
    let mut data = Vec::with_capacity(total as usize);
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        if p.cancel.load(Ordering::Relaxed) {
            return Err(Fail::Cancelled);
        }
        let n = reader.read(&mut buf).map_err(|_| Fail::Offline)?;
        if n == 0 {
            break;
        }
        data.extend_from_slice(&buf[..n]);
        p.done.store(data.len() as u64, Ordering::Relaxed);
    }

    p.stage.store(STAGE_VERIFY, Ordering::Relaxed);
    core::verify(&data, &latest.signature, &t.pubkey).map_err(|e| match e {
        Problem::BadSignature => Fail::Signature,
        Problem::BadResponse => Fail::Server,
    })?;

    // Yaz, sonra başkalarının yazamayacağı şekilde aç ve okunanın doğrulananla aynı olduğunu gör:
    // doğrulama ile çalıştırma arasında dosya değiştirilemez.
    let path = std::env::temp_dir().join(core::file_name(t.prefix, &latest));
    let write = || -> std::io::Result<File> {
        let mut f = File::create(&path)?;
        f.write_all(&data)?;
        f.sync_all()?;
        drop(f);
        let mut locked = OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(&path)?;
        let mut back = Vec::with_capacity(data.len());
        locked.read_to_end(&mut back)?;
        if back != data {
            return Err(std::io::Error::other("dosya değişti"));
        }
        Ok(locked)
    };
    let file = write().map_err(|_| {
        let _ = std::fs::remove_file(&path);
        Fail::Launch
    })?;
    Ok(Fetched { path, file, latest })
}
