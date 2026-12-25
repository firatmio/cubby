//! Hata raporları: çökmeler ve oyuncunun fark etmediği hatalar, izin verdiyse siteye gider
//! (`web/lib/errors.ts`, kurucu `/errors`'ta görür). Kullanım istatistiği toplanmaz.
//!
//! Rapor yazılırken temizlenir (`scrub`): kullanıcı, oyuncu ve dünya adları, yollar, IP, davet kodu ve
//! anahtarlar çıkarılır; sohbet ve tam günlük hiç alınmaz. İzin sorulana kadar yalnız diskte bekler;
//! "hayır" kuyruğu siler. Göndericinin kendi hataları raporlanmaz.

use std::collections::HashMap;
use std::fmt::Display;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{LazyLock, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use regex::Regex;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::instance::{self, Instance};
use crate::settings::SettingsStore;

const VERSION: &str = env!("CARGO_PKG_VERSION");
const DIR: &str = "reports";
const MAX_QUEUE: usize = 50;
const MAX_MESSAGE: usize = 900;
const MAX_TRACE: usize = 8000;
const MAX_MODS: usize = 200;
/// Sunucunun sınırları: 64 KB gövde, 20 rapor.
const BATCH_BYTES: usize = 48 * 1024;
const BATCH_COUNT: usize = 20;
const FIRST_SEND: Duration = Duration::from_secs(10);
const SETTLE: Duration = Duration::from_secs(10);
const RETRY_MIN: Duration = Duration::from_secs(60);
const RETRY_MAX: Duration = Duration::from_secs(60 * 60);

/// Arka plan hatası: konsola yazar ve raporlar (`eprintln!` yerine).
macro_rules! background {
    ($($arg:tt)*) => {
        $crate::reports::background(concat!(file!(), ":", line!()), format!($($arg)*))
    };
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Panic,
    Exit,
    Ui,
    Game,
    Server,
    Background,
    Command,
}

impl Kind {
    /// Kuyruk dolunca önce bunlar atılır.
    fn minor(self) -> bool {
        matches!(self, Self::Background | Self::Command)
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Context {
    pub os: String,
    pub lang: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mc: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub loader: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub launcher: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fixed: Option<bool>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub culprits: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub mods: Vec<String>,
}

impl Context {
    pub fn of(inst: &Instance) -> Self {
        Self {
            mc: Some(inst.mc_version.clone()),
            loader: Some(format!("{:?}", inst.loader).to_lowercase()),
            ..Self::default()
        }
    }

    /// Klasördeki modların dosya adları (sürümleri adlarında).
    pub fn with_mods(mut self, dir: &Path) -> Self {
        self.mods = std::fs::read_dir(dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| n.to_ascii_lowercase().ends_with(".jar"))
            .take(MAX_MODS)
            .collect();
        self.mods.sort();
        self
    }
}

/// Diskteki ve gönderilen biçim.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Report {
    id: String,
    kind: Kind,
    place: String,
    message: String,
    trace: String,
    count: u32,
    version: String,
    /// saniye
    at: u64,
    context: Context,
}

struct Reports {
    app: AppHandle,
    dir: PathBuf,
    url: String,
    wake: tokio::sync::Notify,
    /// Temizlikte çıkarılacak adlar; panik kancası toplayamaz, son bilineni kullanır.
    names: Mutex<Vec<String>>,
    /// Bu oturumda aynı hatanın kaç kez görüldüğü ve kaçının yazıldığı.
    seen: Mutex<HashMap<String, (u32, u32)>>,
    /// Kuyruk dosyaları ve izin değişimi sırayla.
    disk: Mutex<()>,
}

static REPORTS: OnceLock<Reports> = OnceLock::new();

/// `AppSettings::error_reports` (panik kancası ayarları okuyamaz).
static CONSENT: AtomicU8 = AtomicU8::new(UNASKED);
const UNASKED: u8 = 0;
const YES: u8 = 1;
const NO: u8 = 2;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn consent_of(v: Option<bool>) -> u8 {
    match v {
        None => UNASKED,
        Some(true) => YES,
        Some(false) => NO,
    }
}

/// Geliştirirken kapalı; denemek için `CUBBY_REPORTS=http://localhost:3000`.
fn server() -> Option<String> {
    if cfg!(debug_assertions) {
        std::env::var("CUBBY_REPORTS").ok()
    } else {
        Some(crate::consts::JOIN_WEB.to_string())
    }
}

// ---- Kurulum ----

/// Panik kancası; süreç hemen kapanacağı için rapor o anda yazılır, sonraki açılışta gider.
pub fn hook_panics() {
    let before = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        before(info);
        if let Some(r) = REPORTS.get() {
            let message = info
                .payload()
                .downcast_ref::<&str>()
                .map(|s| s.to_string())
                .or_else(|| info.payload().downcast_ref::<String>().cloned())
                .unwrap_or_else(|| "panik".to_string());
            let place = info
                .location()
                .map(|l| format!("{}:{}", l.file(), l.line()))
                .unwrap_or_else(|| "?".to_string());
            r.write_panic(&place, &message);
        }
    }));
}

/// Ayarlar ve hesap yüklendikten hemen sonra.
pub fn install(app: &AppHandle, app_data: &Path) {
    let Some(url) = server() else { return };
    let dir = app_data.join(DIR);
    if std::fs::create_dir_all(dir.join("queue")).is_err() {
        return;
    }
    CONSENT.store(
        consent_of(app.state::<SettingsStore>().get().error_reports),
        Ordering::SeqCst,
    );
    let r = REPORTS.get_or_init(|| Reports {
        app: app.clone(),
        dir,
        url,
        wake: tokio::sync::Notify::new(),
        names: Mutex::new(Vec::new()),
        seen: Mutex::new(HashMap::new()),
        disk: Mutex::new(()),
    });
    let marker = std::fs::read_to_string(r.running()).ok();
    if marker.is_some_and(|m| unclean(&m, VERSION, session_started())) {
        submit(
            Kind::Exit,
            "app",
            "Cubby düzgün kapanmadı",
            "",
            Context::default(),
            Vec::new(),
        );
    }
    started();
    tauri::async_runtime::spawn_blocking(|| {
        if let Some(r) = REPORTS.get() {
            r.refresh_names(&[]);
        }
    });
    tauri::async_runtime::spawn(send_loop());
}

/// Cubby çalışıyor işareti: sonraki açılışta duruyorsa uygulama düzgün kapanmamıştır.
pub fn started() {
    if let Some(r) = REPORTS.get() {
        let _ = std::fs::write(r.running(), format!("{} {VERSION}", now()));
    }
}

/// Düzgün kapanıyor (ya da güncelleme kurulacak).
pub fn stopped() {
    if let Some(r) = REPORTS.get() {
        let _ = std::fs::remove_file(r.running());
    }
}

/// Kalan işaret çökme mi? Sürüm değiştiyse kurulum kapatmıştır; oturum işaretten sonra açıldıysa
/// Windows kapanırken (ya da oturum kapanırken) kapanmıştır.
fn unclean(marker: &str, version: &str, session: Option<u64>) -> bool {
    let Some((at, was)) = marker.split_once(' ') else {
        return false;
    };
    let Ok(at) = at.parse::<u64>() else {
        return false;
    };
    was == version && session.is_none_or(|s| s <= at)
}

/// Windows oturumunun açıldığı an. Bilgisayarın açılış zamanı yetmez: hızlı başlatmada sıfırlanmaz.
#[cfg(windows)]
fn session_started() -> Option<u64> {
    use windows_sys::Win32::System::RemoteDesktop::{
        WTS_CURRENT_SERVER_HANDLE, WTS_CURRENT_SESSION, WTSFreeMemory, WTSINFOW,
        WTSQuerySessionInformationW, WTSSessionInfo,
    };
    let mut buf: *mut u16 = std::ptr::null_mut();
    let mut len = 0u32;
    // SAFETY: çıktı işaretçileri geçerli; başarılıysa dönen bellek okunup bir kez serbest bırakılır.
    let logon = unsafe {
        if WTSQuerySessionInformationW(
            WTS_CURRENT_SERVER_HANDLE,
            WTS_CURRENT_SESSION,
            WTSSessionInfo,
            &mut buf,
            &mut len,
        ) == 0
        {
            return None;
        }
        let logon = (len as usize >= std::mem::size_of::<WTSINFOW>())
            .then(|| std::ptr::read_unaligned(buf.cast::<WTSINFOW>()).LogonTime);
        WTSFreeMemory(buf.cast());
        logon?
    };
    // 1601'den beri 100 ns → Unix saniyesi.
    u64::try_from(logon / 10_000_000 - 11_644_473_600).ok()
}

#[cfg(not(windows))]
fn session_started() -> Option<u64> {
    Some(sysinfo::System::boot_time())
}

// ---- Raporlama ----

pub fn background(place: &'static str, message: String) {
    eprintln!("{message}");
    submit(
        Kind::Background,
        place,
        message,
        "",
        Context::default(),
        Vec::new(),
    );
}

/// `names`: bu raporda ayrıca çıkarılacak adlar (ör. sunucudaki oyuncular). Çağıran bir kilit
/// tutuyor olabilir: adlar ve disk ayrı iş parçacığında.
pub fn submit(
    kind: Kind,
    place: impl Into<String>,
    message: impl Display,
    trace: impl Into<String>,
    context: Context,
    names: Vec<String>,
) {
    let Some(r) = REPORTS.get() else { return };
    if CONSENT.load(Ordering::SeqCst) == NO {
        return;
    }
    let (place, message, trace) = (place.into(), message.to_string(), trace.into());
    let Some(count) = count_of(&mut lock(&r.seen), kind, &place, &message) else {
        return;
    };
    tauri::async_runtime::spawn_blocking(move || {
        let names = r.refresh_names(&names);
        r.write(&build(
            kind, &place, &message, &trace, count, context, &names,
        ));
        r.wake.notify_one();
    });
}

/// Aynı hata bir kez yazılır, sonra 10., 100. ve 1000. görülüşte aradaki sayıyla.
fn count_of(
    seen: &mut HashMap<String, (u32, u32)>,
    kind: Kind,
    place: &str,
    message: &str,
) -> Option<u32> {
    let key = format!(
        "{kind:?}{place}{}",
        message
            .chars()
            .filter(|c| !c.is_ascii_digit())
            .collect::<String>()
    );
    if seen.len() >= 500 && !seen.contains_key(&key) {
        return None;
    }
    let (total, written) = seen.entry(key).or_default();
    *total = total.saturating_add(1);
    if !matches!(*total, 1 | 10 | 100 | 1000) {
        return None;
    }
    let count = *total - *written;
    *written = *total;
    Some(count)
}

fn build(
    kind: Kind,
    place: &str,
    message: &str,
    trace: &str,
    count: u32,
    mut context: Context,
    names: &[String],
) -> Report {
    context.os = sysinfo::System::long_os_version().unwrap_or_default();
    context.lang = tx!("tr", "en").to_string();
    Report {
        id: uuid::Uuid::new_v4().to_string(),
        kind,
        place: cut(&scrub(&place.replace('\\', "/"), names), 110),
        message: cut(&scrub(message, names), MAX_MESSAGE),
        trace: cut(&scrub(trace, names), MAX_TRACE),
        count,
        version: VERSION.to_string(),
        at: now(),
        context,
    }
}

/// En çok `max` bayt, harf ortasından kesmeden.
fn cut(s: &str, max: usize) -> String {
    let mut end = s.len().min(max);
    while !s.is_char_boundary(end) {
        end -= 1;
    }
    s[..end].to_string()
}

impl Reports {
    fn running(&self) -> PathBuf {
        self.dir.join("running")
    }

    fn id_file(&self) -> PathBuf {
        self.dir.join("id")
    }

    /// Raporları kapatılmış ama sunucudan henüz silinmemiş kurulum numaraları.
    fn forget_file(&self) -> PathBuf {
        self.dir.join("forget")
    }

    /// Kuyruk, önemsizler ve eskiler önce.
    fn queue(&self) -> Vec<PathBuf> {
        queue_in(&self.dir.join("queue"))
    }

    fn write(&self, report: &Report) {
        let _disk = lock(&self.disk);
        // İzin bu arada geri alınmış olabilir.
        if CONSENT.load(Ordering::SeqCst) != NO {
            write_in(&self.dir.join("queue"), report);
        }
    }

    /// Kilitler paniğin olduğu iş parçacığında tutuluyor olabilir: beklenmez.
    fn write_panic(&self, place: &str, message: &str) {
        if CONSENT.load(Ordering::SeqCst) == NO {
            return;
        }
        let names = self.names.try_lock().map(|n| n.clone()).unwrap_or_default();
        write_in(
            &self.dir.join("queue"),
            &build(
                Kind::Panic,
                place,
                message,
                "",
                1,
                Context::default(),
                &names,
            ),
        );
        // Aynı olay sonraki açılışta bir de "düzgün kapanmadı" diye sayılmasın.
        let _ = std::fs::remove_file(self.running());
    }

    /// Kişisel adlar ve dünya klasörleri; uzun olan önce ki kısası içini bölmesin.
    fn refresh_names(&self, extra: &[String]) -> Vec<String> {
        let mut names = collect_names(&self.app);
        names.sort_by_key(|n| std::cmp::Reverse(n.len()));
        names.dedup();
        *lock(&self.names) = names.clone();
        names.extend(extra.iter().cloned());
        names.sort_by_key(|n| std::cmp::Reverse(n.len()));
        names
    }

    /// Kurulum numarası (rastgele; hesap ve cihaz anahtarıyla ilgisiz), yoksa oluşturulur.
    fn install_id(&self) -> Option<String> {
        let _disk = lock(&self.disk);
        if CONSENT.load(Ordering::SeqCst) != YES {
            return None;
        }
        if let Ok(id) = std::fs::read_to_string(self.id_file())
            && uuid::Uuid::parse_str(id.trim()).is_ok()
        {
            return Some(id.trim().to_string());
        }
        let id = uuid::Uuid::new_v4().to_string();
        std::fs::write(self.id_file(), &id).ok()?;
        Some(id)
    }
}

fn queue_in(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<_> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .collect();
    files.sort();
    files
}

fn write_in(dir: &Path, report: &Report) {
    let files = queue_in(dir);
    if files.len() >= MAX_QUEUE {
        for f in &files[..=files.len() - MAX_QUEUE] {
            let _ = std::fs::remove_file(f);
        }
    }
    let name = format!(
        "{}-{:012}-{}.json",
        if report.kind.minor() { 0 } else { 1 },
        report.at,
        report.id
    );
    if let Ok(b) = serde_json::to_vec(report) {
        // Yarım dosya gönderilmesin: önce geçici ad.
        let tmp = dir.join(format!("{}.tmp", report.id));
        if std::fs::write(&tmp, b).is_ok() {
            let _ = std::fs::rename(tmp, dir.join(name));
        }
    }
}

fn collect_names(app: &AppHandle) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut paths: Vec<PathBuf> = Vec::new();
    for key in ["USERNAME", "USER", "COMPUTERNAME"] {
        out.extend(std::env::var(key).ok());
    }
    for key in ["USERPROFILE", "HOME"] {
        paths.extend(std::env::var_os(key).map(PathBuf::from));
    }
    let settings = app.state::<SettingsStore>();
    out.extend(settings.get().player_name);
    out.extend(
        settings
            .minecraft_dir()
            .and_then(|d| crate::invite_live::detect_player_name(&d)),
    );
    if let Some(cache) = app.try_state::<crate::identity::AccountCache>()
        && let Some(a) = cache.get().account
    {
        out.extend([a.handle, a.display_name]);
    }
    out.extend(instance::list(app).into_iter().map(|i| i.name));
    if let Some(reg) = app.try_state::<crate::registry::Registry>() {
        // Oyuncunun seçtiği yerde klasörün adı dünyanın adından gelir.
        for p in reg.paths() {
            out.extend(p.file_name().map(|n| n.to_string_lossy().into_owned()));
            paths.push(p);
        }
    }
    if let Ok(dir) = app.path().app_data_dir()
        && let Ok(b) = std::fs::read(dir.join("joined.json"))
        && let Ok(serde_json::Value::Array(worlds)) = serde_json::from_slice(&b)
    {
        for w in worlds {
            for key in ["name", "host"] {
                out.extend(w[key].as_str().map(str::to_string));
            }
        }
    }
    if let Some(f) = app.try_state::<crate::friends::Friends>() {
        let list = f.view().list;
        out.extend(list.friends.into_iter().flat_map(|p| [p.handle, p.name]));
        out.extend(
            list.incoming
                .into_iter()
                .chain(list.outgoing)
                .flat_map(|p| [p.handle, p.name]),
        );
        for i in list.invites {
            out.extend([i.world, i.from.handle, i.from.name]);
        }
    }
    for p in paths {
        let p = p.to_string_lossy().into_owned();
        // `{:?}` ile yazılan yolda ters eğik çizgi çifttir.
        out.extend([p.replace('\\', "/"), p.replace('\\', "\\\\"), p]);
    }
    out.retain(|n| {
        let n = n.trim();
        n.chars().count() >= 2 && !COMMON.contains(&n.to_lowercase().as_str())
    });
    out
}

/// Ad olarak geçse de çıkarılmayan sözcükler: metin okunmaz olur, kimseyi de tanıtmaz.
const COMMON: &[&str] = &[
    "minecraft",
    "java",
    "server",
    "sunucu",
    "world",
    "mods",
    "mod",
    "cubby",
    "fabric",
    "paper",
    "user",
    "admin",
    "error",
    "hata",
    "survival",
];

/// Kişisel olan her şeyi çıkarır. Yığın satırlarına (`at …`) adlar için dokunulmaz: orada yalnız kod
/// adları geçer, "dev" adlı bir dünya onları bozmasın.
fn scrub(text: &str, names: &[String]) -> String {
    static RULES: LazyLock<Vec<(Regex, &str)>> = LazyLock::new(|| {
        [
            (r"(?i)cubby://\S+", "<davet>"),
            (
                r"(?i)(https?://[^\s/]+/(?:j/|link/)?)[a-z0-9]{3}-?[a-z0-9]{3}\b",
                "${1}<kod>",
            ),
            (r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", "<e-posta>"),
            (
                r"\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b",
                "<ip>",
            ),
            (r"(?i)\b[0-9a-f]{1,4}(?::[0-9a-f]{0,4}){3,7}\b", "<ip>"),
            (
                r"(?i)\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b",
                "<kimlik>",
            ),
            (r"(?i)\b[0-9a-f]{32,}\b", "<anahtar>"),
            // Davet kodu tireli yazılır: K7M-2QX.
            (r"\b[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}\b", "<kod>"),
        ]
        .into_iter()
        .map(|(re, to)| (Regex::new(re).expect("temizlik kuralı"), to))
        .collect()
    });
    static HOME: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"(?i)(?:[a-z]:)?[\\/]+(?:users|home)[\\/]+[^\\/\r\n"':<>|]+"#)
            .expect("klasör kuralı")
    });
    static TOKEN: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"[A-Za-z0-9_-]{40,}").expect("anahtar kuralı"));
    let names: Vec<Regex> = names.iter().filter_map(|n| name_rule(n.trim())).collect();

    // Kullanıcı klasörü adlardan önce: "Ayşe Nur"un yalnız "Ayşe"si değişirse kural onu tanımaz.
    let mut out = HOME
        .replace_all(text, "~")
        .lines()
        .map(|line| {
            let mut line = line.to_string();
            if !line.trim_start().starts_with("at ") {
                for re in &names {
                    line = re.replace_all(&line, "<ad>").into_owned();
                }
            }
            line
        })
        .collect::<Vec<_>>()
        .join("\n");
    for (re, to) in RULES.iter() {
        out = re.replace_all(&out, *to).into_owned();
    }
    // Uzun rastgele metin (belirteç): rakamı olmayan uzun sınıf adları kalır.
    TOKEN
        .replace_all(&out, |c: &regex::Captures| {
            if c[0].bytes().any(|b| b.is_ascii_digit()) {
                "<anahtar>".to_string()
            } else {
                c[0].to_string()
            }
        })
        .into_owned()
}

/// Adı yalnız tam sözcük olarak bulan kural ("Ali", "Alırken"in içinde aranmaz).
fn name_rule(name: &str) -> Option<Regex> {
    let word = |c: Option<char>| {
        if c.is_some_and(|c| c.is_alphanumeric() || c == '_') {
            r"\b"
        } else {
            ""
        }
    };
    Regex::new(&format!(
        "(?i){}{}{}",
        word(name.chars().next()),
        regex::escape(name),
        word(name.chars().last())
    ))
    .ok()
}

// ---- Oyun ve sunucu günlüğü ----

/// Günlükten yalnız istisna blokları (başlık, `at …`, `Caused by: …`). Sohbet satırları alınmaz:
/// hepsi `[saat] [iş parçacığı]` ile başlar, istisna başlığı başlamaz.
pub fn exceptions(log: &str) -> Vec<String> {
    static HEAD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r#"^(?:Exception in thread "[^"]*" )?(?:[\w$]+\.)+[\w$]*(?:Exception|Error|Throwable|Failure)(?::.*)?$"#,
        )
        .expect("istisna kuralı")
    });
    const FRAMES: usize = 10;
    let frame = |l: &str| l.starts_with([' ', '\t']) && l.trim_start().starts_with("at ");
    let mut out: Vec<String> = Vec::new();
    let mut lines = log.lines().peekable();
    while let Some(line) = lines.next() {
        if !HEAD.is_match(line) || !lines.peek().is_some_and(|l| frame(l)) {
            continue;
        }
        let mut block = vec![line];
        let mut frames = 0;
        while let Some(l) = lines.peek() {
            let t = l.trim_start();
            if frame(l) {
                frames += 1;
                if frames <= FRAMES {
                    block.push(l);
                }
            } else if t.starts_with("Caused by: ") {
                frames = 0;
                block.push(l);
            } else if !(t.starts_with("... ") && t.ends_with(" more")) {
                break;
            }
            lines.next();
        }
        block.truncate(60);
        out.push(block.join("\n"));
    }
    out
}

/// Çöküşün mesajı ve izi: çöküş raporundaki ilk istisna, yoksa günlükteki son istisna.
pub fn crash_text(log: &str, report: Option<&str>) -> Option<(String, String)> {
    let block = report
        .and_then(|r| exceptions(r).into_iter().next())
        .or_else(|| exceptions(log).pop())?;
    let (head, rest) = block.split_once('\n').unwrap_or((&block, ""));
    Some((head.to_string(), rest.to_string()))
}

// ---- İzin ----

/// Ayar değişti. Kapatılınca kuyruk silinir ve sunucudakilerin silinmesi istenir.
pub fn consent_changed(value: Option<bool>) {
    let Some(r) = REPORTS.get() else { return };
    {
        let _disk = lock(&r.disk);
        CONSENT.store(consent_of(value), Ordering::SeqCst);
        if value == Some(false) {
            for f in r.queue() {
                let _ = std::fs::remove_file(f);
            }
            if let Ok(id) = std::fs::read_to_string(r.id_file()) {
                let mut ids = std::fs::read_to_string(r.forget_file()).unwrap_or_default();
                ids.push_str(id.trim());
                ids.push('\n');
                // Numara ancak silme isteği diske yazıldıysa bırakılır.
                if std::fs::write(r.forget_file(), ids).is_ok() {
                    let _ = std::fs::remove_file(r.id_file());
                }
            }
        }
    }
    r.wake.notify_one();
}

// ---- Gönderim ----

async fn send_loop() {
    let Some(r) = REPORTS.get() else { return };
    tokio::time::sleep(FIRST_SEND).await;
    let mut retry = RETRY_MIN;
    loop {
        if pump(r).await {
            retry = RETRY_MIN;
            r.wake.notified().await;
            // Art arda gelenler birlikte gitsin.
            tokio::time::sleep(SETTLE).await;
        } else {
            tokio::time::sleep(retry).await;
            retry = (retry * 2).min(RETRY_MAX);
        }
    }
}

/// Bekleyen her şeyi gönderir; `false`: ulaşılamadı, sonra yeniden.
async fn pump(r: &Reports) -> bool {
    // Aynı döngüde: silme isteği, önceden yola çıkmış raporlardan sonra gider.
    while let Some(id) = std::fs::read_to_string(r.forget_file())
        .ok()
        .and_then(|t| t.lines().next().map(str::to_string))
    {
        if post(r, &serde_json::json!({ "install": id, "forget": true })).await == Sent::Later {
            return false;
        }
        let _disk = lock(&r.disk);
        let rest: String = std::fs::read_to_string(r.forget_file())
            .unwrap_or_default()
            .lines()
            .skip(1)
            .map(|l| format!("{l}\n"))
            .collect();
        let done = if rest.is_empty() {
            std::fs::remove_file(r.forget_file())
        } else {
            std::fs::write(r.forget_file(), rest)
        };
        if done.is_err() {
            return false;
        }
    }
    loop {
        if CONSENT.load(Ordering::SeqCst) != YES {
            return true;
        }
        let (files, reports) = batch(r.queue());
        if reports.is_empty() {
            return true;
        }
        let Some(id) = r.install_id() else {
            return true;
        };
        if post(r, &serde_json::json!({ "install": id, "reports": reports })).await == Sent::Later {
            return false;
        }
        for f in files {
            if std::fs::remove_file(&f).is_err() && f.exists() {
                return false;
            }
        }
    }
}

/// Önemliler önce, gövde sınırına sığdığı kadar. Okunamayan dosya silinir.
fn batch(queue: Vec<PathBuf>) -> (Vec<PathBuf>, Vec<serde_json::Value>) {
    let (mut files, mut reports, mut size) = (Vec::new(), Vec::new(), 0);
    for f in queue.into_iter().rev() {
        let Ok(b) = std::fs::read(&f) else { continue };
        let Ok(v) = serde_json::from_slice(&b) else {
            let _ = std::fs::remove_file(&f);
            continue;
        };
        if !reports.is_empty() && (size + b.len() > BATCH_BYTES || reports.len() >= BATCH_COUNT) {
            break;
        }
        size += b.len();
        files.push(f);
        reports.push(v);
    }
    (files, reports)
}

#[derive(PartialEq)]
enum Sent {
    /// Alındı ya da hiç alınmayacak (bozuk): silinir.
    Done,
    Later,
}

async fn post(r: &Reports, body: &serde_json::Value) -> Sent {
    let http = r.app.state::<crate::commands::AppState>().http.clone();
    let res = http
        .post(format!("{}/api/report", r.url))
        .timeout(Duration::from_secs(20))
        .json(body)
        .send()
        .await;
    match res.map(|x| x.status().as_u16()) {
        Ok(200 | 400 | 413) => Sent::Done,
        _ => Sent::Later,
    }
}

// ---- Komutlar ----

/// Arayüzdeki hata (`ui`) ya da oyuncuya hata gösteren komut (`command`: komutun adı ve mesaj).
#[tauri::command]
pub fn report_ui(command: bool, place: String, message: String, trace: Option<String>) {
    let kind = if command { Kind::Command } else { Kind::Ui };
    submit(
        kind,
        cut(&place, 200),
        cut(&message, 4000),
        cut(&trace.unwrap_or_default(), 20_000),
        Context::default(),
        Vec::new(),
    );
}

/// Rapor kodu: kurulum numarasının ilk 6 karakteri; raporlar kapalıysa yok.
#[tauri::command]
pub fn report_code() -> Option<String> {
    REPORTS
        .get()?
        .install_id()
        .map(|id| id.chars().take(6).collect::<String>().to_uppercase())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(names: &[&str]) -> Vec<String> {
        names.iter().map(|n| n.to_string()).collect()
    }

    #[test]
    fn scrub_removes_personal_details() {
        let names = s(&["Yaz Kampı", "Ayşe", "D:\\Oyun\\Yaz-Kampı", "dev", "İnci"]);
        for (raw, clean) in [
            (
                r"C:\Users\Ayşe Nur\AppData\x.jar yok",
                r"~\AppData\x.jar yok",
            ),
            (r#""C:\\Users\\can\\.minecraft""#, r#""~\\.minecraft""#),
            ("/home/can/.minecraft", "~/.minecraft"),
            (r"D:\Oyun\Yaz-Kampı\server.jar", r"<ad>\server.jar"),
            (
                r"C:\Users\can\Belgeler\Yaz Kampı\server.jar",
                r"~\Belgeler\<ad>\server.jar",
            ),
            ("Yaz Kampı açılamadı: ayşe", "<ad> açılamadı: <ad>"),
            ("İnci atıldı", "<ad> atıldı"),
            ("Ayşegül device", "Ayşegül device"),
            ("88.12.3.4:25565 1.21.11", "<ip>:25565 1.21.11"),
            ("2a02:ff0:1:2:3:4:5:6", "<ip>"),
            ("biri@ornek.com", "<e-posta>"),
            ("cubby://join?d=abc", "<davet>"),
            (
                "https://cubby.quacomes.com/K7M-2QX",
                "https://cubby.quacomes.com/<kod>",
            ),
            ("kod K7M-2QX", "kod <kod>"),
            ("b23e1637-8c3e-4f20-bd2f-4c16af66d432", "<kimlik>"),
            (
                "\tat com.dev.Main.run(Main.java:12)",
                "\tat com.dev.Main.run(Main.java:12)",
            ),
        ] {
            assert_eq!(scrub(raw, &names), clean, "{raw}");
        }
        assert_eq!(scrub(&"ab12".repeat(16), &[]), "<anahtar>");
        assert_eq!(
            scrub(&format!("k {}", "aZ_9".repeat(11)), &[]),
            "k <anahtar>"
        );
        // Uzun sınıf adı kalır.
        let class = "AbstractVeryLongAndDescriptiveMinecraftClassNameFactory";
        assert_eq!(scrub(class, &[]), class);
    }

    const LOG: &str = "[10:00:01] [Server thread/INFO]: <Ayşe> java.lang.Error: gizli sohbet\n\
[10:00:02] [Server thread/ERROR]: Encountered an unexpected exception\n\
java.lang.IllegalStateException: Failed to tick\n\
\tat net.minecraft.A.run(A.java:1)\n\
\tat net.minecraft.B.run(B.java:2)\n\
Caused by: java.lang.NullPointerException: x\n\
\tat com.mod.C.run(C.java:3)\n\
\t... 5 more\n\
[10:00:03] [Server thread/INFO]: <Ayşe> evimin adresi\n\
java.lang.Error: izsiz satır\n\
[10:00:04] [Server thread/INFO]: bitti\n";

    #[test]
    fn exceptions_never_include_chat() {
        let all = exceptions(LOG);
        assert_eq!(all.len(), 1);
        assert!(all[0].contains("Caused by: java.lang.NullPointerException"));
        assert!(all[0].contains("com.mod.C"));
        assert!(!all[0].contains("Ayşe") && !all[0].contains("10:00"));
        let (head, trace) = crash_text(LOG, None).unwrap();
        assert_eq!(head, "java.lang.IllegalStateException: Failed to tick");
        assert!(trace.starts_with("\tat net.minecraft.A"));
        assert!(crash_text("[1] [INFO]: tamam", None).is_none());
    }

    #[test]
    fn long_traces_keep_every_cause() {
        let frames = "\tat a.B.c(B.java:1)\n".repeat(100);
        let log = format!("a.B.XException: bir\n{frames}Caused by: a.YError: iki\n{frames}");
        let block = &exceptions(&log)[0];
        assert_eq!(block.lines().count(), 22);
        assert!(block.contains("Caused by: a.YError"));
    }

    #[test]
    fn repeats_are_counted_not_rewritten() {
        let mut seen = HashMap::new();
        let mut hit = |m: &str| count_of(&mut seen, Kind::Background, "p", m);
        assert_eq!(hit("hata 1"), Some(1));
        for _ in 2..10 {
            assert_eq!(hit("hata 2"), None);
        }
        assert_eq!(hit("hata 3"), Some(9));
        assert_eq!(hit("başka"), Some(1));
    }

    #[test]
    fn unclean_exit_marker() {
        assert!(unclean("100 1.0.0", "1.0.0", Some(50)));
        assert!(unclean("100 1.0.0", "1.0.0", None));
        // Windows oturumu sonra açıldı: bilgisayar kapatılmış.
        assert!(!unclean("100 1.0.0", "1.0.0", Some(150)));
        // Kurulum eski sürümü kapattı.
        assert!(!unclean("100 1.0.0", "1.1.0", Some(50)));
        assert!(!unclean("bozuk", "1.0.0", None));
    }

    #[test]
    fn session_time_is_sane() {
        if let Some(t) = session_started() {
            assert!(t > 1_600_000_000 && t <= now() + 60, "{t}");
        }
    }

    #[test]
    fn full_queue_drops_minor_reports_first() {
        let dir = std::env::temp_dir().join(format!("cubby-rep-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let make = |kind| build(kind, "p", "m", "", 1, Context::default(), &[]);
        write_in(&dir, &make(Kind::Panic));
        for _ in 0..MAX_QUEUE + 5 {
            write_in(&dir, &make(Kind::Background));
        }
        let q = queue_in(&dir);
        assert_eq!(q.len(), MAX_QUEUE);
        let (files, reports) = batch(q);
        assert_eq!(files.len(), BATCH_COUNT);
        assert_eq!(reports[0]["kind"], "panic");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn cut_keeps_whole_letters() {
        assert_eq!(cut("aşk", 2), "a");
        assert_eq!(cut("aşk", 99), "aşk");
    }
}
