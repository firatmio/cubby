use std::time::{SystemTime, UNIX_EPOCH};

/// "2026-10-10T15:06:28.000Z" (Minecraft Launcher'ın profil tarih biçimi).
pub fn iso_utc(ms: u64) -> String {
    let secs = ms / 1000;
    let (days, rem) = (secs / 86_400, secs % 86_400);
    // Howard Hinnant'ın civil_from_days algoritması.
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z",
        rem / 3600,
        rem % 3600 / 60,
        rem % 60,
        ms % 1000
    )
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Windows'ta konsol uygulamaları (java) için ayrı pencere açılmasını engeller.
pub fn hide_console(cmd: &mut tokio::process::Command) {
    hide_console_with(cmd, 0);
}

/// Windows'ta süreç önceliği "normalin üstü" (`SetPriorityClass` bayrağı).
pub const ABOVE_NORMAL_PRIORITY: u32 = 0x0000_8000;
/// Arka plan işi: oyuna ve sunucuya yer bırakır.
pub const BELOW_NORMAL_PRIORITY: u32 = 0x0000_4000;

/// `hide_console` ve ek oluşturma bayrakları (ör. öncelik). tokio `creation_flags`'i her çağrıda
/// üzerine yazdığı için bayraklar burada tek değerde birleşir.
pub fn hide_console_with(cmd: &mut tokio::process::Command, extra: u32) {
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW | extra);
    }
    #[cfg(not(windows))]
    let _ = (cmd, extra);
}

/// Süreci Cubby'ye bağlar: Cubby nasıl kapanırsa kapansın (çökme, Görev Yöneticisi, geliştirmede
/// yeniden başlatma) süreç de kapanır. Yoksa sahipsiz kalan sunucu portu ve dünyanın kilidini tutar,
/// aynı dünya bir daha açılamaz. Normal kapanışta sunucu zaten önce düzgünce durdurulur.
pub fn tie_to_app(child: &tokio::process::Child) {
    #[cfg(windows)]
    {
        if let (Some(job), Some(handle)) = (app_job(), child.raw_handle()) {
            use windows_sys::Win32::System::JobObjects::AssignProcessToJobObject;
            // SAFETY: iş ve süreç tutamaçları geçerli; süreç henüz `child`'ın elinde.
            if unsafe { AssignProcessToJobObject(job as _, handle as _) } == 0 {
                background!(
                    "süreç Cubby'ye bağlanamadı: {}",
                    std::io::Error::last_os_error()
                );
            }
        }
    }
    #[cfg(not(windows))]
    let _ = child;
}

/// Cubby kapanınca içindeki süreçleri de kapatan Windows iş nesnesi (bir kez oluşturulur, hiç
/// kapatılmaz: tutamaç Cubby'nin ömrü boyunca açık kalır).
#[cfg(windows)]
fn app_job() -> Option<isize> {
    use std::sync::OnceLock;
    use windows_sys::Win32::System::JobObjects::{
        CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JobObjectExtendedLimitInformation, SetInformationJobObject,
    };
    static JOB: OnceLock<Option<isize>> = OnceLock::new();
    *JOB.get_or_init(|| {
        // SAFETY: adsız iş nesnesi; bilgi yapısı sıfırla başlatılıp yalnız bayrağı ayarlanır.
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return None;
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                (&raw const info).cast(),
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            (ok != 0).then_some(job as isize)
        }
    })
}

/// Dosya/klasör adı olarak güvenli sürüm adı: harf, rakam, `.`, `-`, `_`, `+`; nokta ile başlamaz.
pub fn is_safe_name(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && !s.starts_with('.')
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+'))
}

/// Canlı (`#[ignore]`) testlerin indirme klasörü: `MCSM_TEST_DIR` yoksa temp.
#[cfg(test)]
pub fn live_test_dir(name: &str) -> std::path::PathBuf {
    std::env::var_os("MCSM_TEST_DIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("mcsm-live-install"))
        .join(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_dates() {
        assert_eq!(iso_utc(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso_utc(1_791_652_493_435), "2026-10-10T17:14:53.435Z");
        assert_eq!(iso_utc(951_782_400_000), "2000-02-29T00:00:00.000Z");
    }
}
