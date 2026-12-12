//! Kaldırma arayüzünün saf kısmı: ekranlar, düğmeler, geçişler, metinler, silinecek yollar ve NSIS
//! argümanları. Pencere ve çizim burada yok; bu yüzden her şey testli.

use cubby_setup::scene::{Bar, Button, Check, Icon, Kind, Scene, is_turkish};
use std::path::{Path, PathBuf};

/// Cubby'nin uygulama kimliği (`src-tauri/tauri.conf.json` → `identifier`): veri klasörlerinin adı.
pub const IDENTIFIER: &str = "com.quacomes.cubby";

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Problem {
    /// Kurulum klasöründe NSIS kaldırıcısı yok.
    Missing,
    /// NSIS kaldırıcısı başarısız oldu.
    Uninstall,
    /// Cubby kaldırıldı ama verilerin bir kısmı silinemedi.
    Data,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Screen {
    Confirm,
    /// Cubby açık: kullanıcının kapatması bekleniyor (biz kapatmayız, açık dünya kaydedilmeden durabilir).
    Waiting,
    Removing,
    Done,
    Failed(Problem),
}

/// Ana düğmeye basılınca yapılacak iş.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Command {
    Uninstall,
    Quit,
    Nothing,
}

pub struct Texts {
    pub app: &'static str,
    pub confirm_title: &'static str,
    pub confirm_text: &'static str,
    pub confirm_danger: &'static str,
    pub delete_data: &'static str,
    pub uninstall: &'static str,
    pub keep: &'static str,
    pub location: &'static str,
    pub wait_title: &'static str,
    pub wait_text: &'static str,
    pub wait_status: &'static str,
    pub closed_status: &'static str,
    pub resume: &'static str,
    pub removing_title: &'static str,
    pub removing_hint: &'static str,
    pub done_title: &'static str,
    pub done_text: &'static str,
    pub done_kept: &'static str,
    pub close: &'static str,
    pub retry: &'static str,
    /// Sorun başına (başlık, açıklama); sıra `Problem` ile aynı.
    pub problems: [(&'static str, &'static str); 3],
}

pub static TR: Texts = Texts {
    app: "Cubby",
    confirm_title: "Cubby'yi kaldır",
    confirm_text: "Dünyaların ve ayarların bilgisayarda kalır; yeniden kurarsan kaldığın yerden devam edersin.",
    confirm_danger: "Dünyaların ve ayarların kalıcı olarak silinir. Bu geri alınamaz.",
    delete_data: "Dünyalarımı ve ayarlarımı da sil",
    uninstall: "Kaldır",
    keep: "Vazgeç",
    location: "Kaldırılacak yer: ",
    wait_title: "Önce Cubby'yi kapat",
    wait_text: "Cubby şu an açık. Açık dünyan varsa kapanırken kaydedilir; kapattığında kaldırma devam eder.",
    wait_status: "Cubby'nin kapanması bekleniyor…",
    closed_status: "Cubby kapandı, devam edebilirsin.",
    resume: "Devam",
    removing_title: "Kaldırılıyor",
    removing_hint: "Birkaç saniye sürer",
    done_title: "Cubby kaldırıldı",
    done_text: "Görüşmek üzere. Dünyaların ve ayarların da silindi.",
    done_kept: "Görüşmek üzere. Dünyaların ve ayarların duruyor; yeniden kurarsan hepsi yerinde.",
    close: "Kapat",
    retry: "Tekrar dene",
    problems: [
        (
            "Kaldırma dosyası bulunamadı",
            "Cubby'nin kurulumu eksik görünüyor. Cubby'yi yeniden kurup sonra kaldırabilirsin.",
        ),
        (
            "Cubby kaldırılamadı",
            "Bir şey ters gitti. Bilgisayarı yeniden başlatıp tekrar dene.",
        ),
        (
            "Bazı dosyalar silinemedi",
            "Cubby kaldırıldı ama verilerinin bir kısmı kullanımda olduğu için kaldı. Tekrar deneyebilirsin.",
        ),
    ],
};

pub static EN: Texts = Texts {
    app: "Cubby",
    confirm_title: "Uninstall Cubby",
    confirm_text: "Your worlds and settings stay on this computer; if you install again, you pick up where you left off.",
    confirm_danger: "Your worlds and settings will be deleted for good. This can't be undone.",
    delete_data: "Also delete my worlds and settings",
    uninstall: "Uninstall",
    keep: "Cancel",
    location: "Uninstalling from: ",
    wait_title: "Close Cubby first",
    wait_text: "Cubby is open right now. Your open world is saved as it closes; once you close it, uninstalling continues.",
    wait_status: "Waiting for Cubby to close…",
    closed_status: "Cubby is closed, you can continue.",
    resume: "Continue",
    removing_title: "Uninstalling",
    removing_hint: "Takes a few seconds",
    done_title: "Cubby is uninstalled",
    done_text: "See you around. Your worlds and settings were deleted too.",
    done_kept: "See you around. Your worlds and settings are still here; install again and they're all in place.",
    close: "Close",
    retry: "Try again",
    problems: [
        (
            "Couldn't find the uninstaller",
            "Cubby's installation looks incomplete. Install Cubby again, then uninstall it.",
        ),
        (
            "Couldn't uninstall Cubby",
            "Something went wrong. Restart your computer and try again.",
        ),
        (
            "Some files couldn't be deleted",
            "Cubby is uninstalled, but some of its data was in use and stayed. You can try again.",
        ),
    ],
};

/// Windows arayüz dili Türkçe ise Türkçe, değilse İngilizce.
pub fn texts(lang_id: u16) -> &'static Texts {
    if is_turkish(lang_id) { &TR } else { &EN }
}

impl Screen {
    pub fn icon(self) -> Icon {
        match self {
            Screen::Done => Icon::Check,
            Screen::Failed(_) => Icon::Error,
            Screen::Waiting => Icon::Wait,
            Screen::Confirm | Screen::Removing => Icon::Logo,
        }
    }

    /// Kaldırma yarıda kesilirse Cubby bozuk kalabilir; o sırada pencere kapanmaz.
    pub fn closable(self) -> bool {
        self != Screen::Removing
    }

    /// İlerleme çubuğu çizilen ekran (yalnız bunda kare kare çizilir).
    pub fn animated(self) -> bool {
        self == Screen::Removing
    }
}

/// Ekranın çizilecek hali. `delete_data`: onay kutusu; `location`: kurulum klasörü.
pub fn scene(s: Screen, t: &Texts, delete_data: bool, cubby_closed: bool, location: &str) -> Scene {
    let title = match s {
        Screen::Confirm => t.confirm_title,
        Screen::Waiting => t.wait_title,
        Screen::Removing => t.removing_title,
        Screen::Done => t.done_title,
        Screen::Failed(p) => t.problems[p as usize].0,
    };
    let mut sc = Scene::new(t.app, s.icon(), title);
    sc.closable = s.closable();
    match s {
        Screen::Confirm => {
            sc.text = Some(if delete_data {
                t.confirm_danger
            } else {
                t.confirm_text
            });
            sc.text_danger = delete_data;
            sc.check = Some(Check {
                label: t.delete_data,
                checked: delete_data,
            });
            let kind = if delete_data {
                Kind::Danger
            } else {
                Kind::Primary
            };
            sc.primary = Some(Button::new(t.uninstall, kind, true));
            sc.secondary = Some(Button::new(t.keep, Kind::Ghost, true));
        }
        Screen::Waiting => {
            sc.text = Some(t.wait_text);
            sc.primary = Some(Button::new(t.resume, Kind::Primary, cubby_closed));
            sc.secondary = Some(Button::new(t.keep, Kind::Ghost, true));
            sc.info = Some(
                if cubby_closed {
                    t.closed_status
                } else {
                    t.wait_status
                }
                .to_string(),
            );
        }
        Screen::Removing => {
            sc.bar = Some(Bar::Indeterminate);
            sc.meta = (t.removing_hint.to_string(), String::new());
        }
        Screen::Done => {
            sc.text = Some(if delete_data {
                t.done_text
            } else {
                t.done_kept
            });
            sc.primary = Some(Button::new(t.close, Kind::Primary, true));
        }
        Screen::Failed(p) => {
            sc.text = Some(t.problems[p as usize].1);
            sc.primary = Some(match p {
                Problem::Missing => Button::new(t.close, Kind::Primary, true),
                Problem::Uninstall | Problem::Data => Button::new(t.retry, Kind::Primary, true),
            });
            if p != Problem::Missing {
                sc.secondary = Some(Button::new(t.close, Kind::Ghost, true));
            }
        }
    }
    if matches!(s, Screen::Confirm) && !location.is_empty() {
        sc.info = Some(format!("{}{}", t.location, location));
    }
    sc
}

pub fn on_primary(s: Screen, cubby_closed: bool) -> Command {
    match s {
        Screen::Confirm => Command::Uninstall,
        Screen::Waiting if cubby_closed => Command::Uninstall,
        Screen::Waiting | Screen::Removing => Command::Nothing,
        Screen::Done | Screen::Failed(Problem::Missing) => Command::Quit,
        Screen::Failed(_) => Command::Uninstall,
    }
}

/// "Kaldır"a basıldı: Cubby açıksa önce kapatılmasını bekle.
pub fn before_uninstall(cubby_running: bool) -> Screen {
    if cubby_running {
        Screen::Waiting
    } else {
        Screen::Removing
    }
}

/// NSIS kaldırıcısının çıkış kodu (çalıştırılamadıysa `None`) ve veri silme sonucu.
pub fn after_uninstall(code: Option<u32>, data_ok: bool) -> Screen {
    match code {
        Some(0) if data_ok => Screen::Done,
        Some(0) => Screen::Failed(Problem::Data),
        _ => Screen::Failed(Problem::Uninstall),
    }
}

/// Tauri'nin NSIS kaldırıcısı için argümanlar: sessiz kaldır; `_?=` kaldırıcının kendini geçici klasöre
/// kopyalayıp hemen dönmesini önler (bitmesini bekleyebilelim). NSIS kuralı: `_?=` en sonda ve
/// tırnaksız olmalı.
pub fn nsis_args(dir: &Path) -> String {
    format!("/S _?={}", dir.display())
}

/// Kurulum klasöründe NSIS'in kaldırıcısı.
pub fn nsis_uninstaller(dir: &Path) -> PathBuf {
    dir.join("uninstall.exe")
}

/// "Verilerimi de sil" işaretliyse silinecek klasörler: yalnız bu ikisi, başka hiçbir şey.
/// `%APPDATA%\com.quacomes.cubby` (dünyalar, ayarlar) ve `%LOCALAPPDATA%\com.quacomes.cubby`
/// (WebView önbelleği). Ortam değişkeni boşsa o klasör atlanır (yanlışlıkla göreli bir yol silinmesin).
pub fn data_dirs(appdata: Option<&Path>, local_appdata: Option<&Path>) -> Vec<PathBuf> {
    [appdata, local_appdata]
        .into_iter()
        .flatten()
        .filter(|base| base.is_absolute())
        .map(|base| base.join(IDENTIFIER))
        .collect()
}

/// Program nasıl açıldı?
#[derive(Clone, PartialEq, Eq, Debug)]
pub enum Start {
    /// NSIS'e özgü argümanlarla (`/S`, `/P`, `/UPDATE`, `_?=`): Tauri'nin kurulumu, eski sürümü kaldırırken
    /// `UninstallString`'i böyle çağırıp bekler. Arayüz açılmaz; argümanlar olduğu gibi `uninstall.exe`'ye
    /// verilir, bitmesi beklenir ve çıkış kodu geri döndürülür.
    Forward { dir: PathBuf, args: String },
    /// Kurulum klasöründen: kendini geçici klasöre kopyalayıp oradan `--dir` ile yeniden açmalı
    /// (yoksa klasör silinemez, exe kullanımda).
    Relaunch { dir: PathBuf },
    /// Geçici kopyadan: bu klasörü kaldır.
    Run { dir: PathBuf },
}

/// Komut satırından program adını atar (tırnaklı ya da tırnaksız ilk parça), gerisini olduğu gibi
/// döndürür. NSIS'in `_?=` yolu tırnaksız ve boşluklu olabildiği için argümanlar bölünmeden taşınır.
pub fn args_tail(cmdline: &str) -> &str {
    let s = cmdline.trim_start();
    let rest = match s.strip_prefix('"') {
        Some(r) => r.find('"').map_or("", |i| &r[i + 1..]),
        None => s.find(char::is_whitespace).map_or("", |i| &s[i..]),
    };
    rest.trim()
}

/// NSIS kaldırıcısına ait bir argüman mı?
fn nsis_flag(token: &str) -> bool {
    let up = token.to_ascii_uppercase();
    matches!(up.as_str(), "/S" | "/P" | "/UPDATE") || up.starts_with("_?=")
}

/// Açılış biçimi. `tail`: program adı atılmış komut satırı (`args_tail`); `exe_dir`: çalışan exe'nin
/// klasörü.
pub fn start(tail: &str, exe_dir: &Path) -> Start {
    if tail.split_whitespace().any(nsis_flag) {
        return Start::Forward {
            dir: exe_dir.to_path_buf(),
            args: tail.to_string(),
        };
    }
    if let Some(rest) = tail.strip_prefix("--dir")
        && rest.starts_with(char::is_whitespace)
    {
        let d = rest.trim().trim_matches('"');
        if !d.is_empty() {
            return Start::Run {
                dir: PathBuf::from(d),
            };
        }
    }
    Start::Relaunch {
        dir: exe_dir.to_path_buf(),
    }
}

/// Geçici kopyanın adı (aynı anda iki kaldırma açılırsa çakışmasın diye süreç numarasıyla).
pub fn temp_copy_name(pid: u32) -> String {
    format!("CubbyUninstall-{pid}.exe")
}

/// Geçici kopyayı açarken verilecek argümanlar.
pub fn relaunch_args(dir: &Path) -> String {
    format!("--dir \"{}\"", dir.display())
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALL: [Screen; 7] = [
        Screen::Confirm,
        Screen::Waiting,
        Screen::Removing,
        Screen::Done,
        Screen::Failed(Problem::Missing),
        Screen::Failed(Problem::Uninstall),
        Screen::Failed(Problem::Data),
    ];

    #[test]
    fn deletes_only_the_two_cubby_folders() {
        let dirs = data_dirs(
            Some(Path::new("C:\\Users\\Ela\\AppData\\Roaming")),
            Some(Path::new("C:\\Users\\Ela\\AppData\\Local")),
        );
        assert_eq!(
            dirs,
            vec![
                PathBuf::from("C:\\Users\\Ela\\AppData\\Roaming\\com.quacomes.cubby"),
                PathBuf::from("C:\\Users\\Ela\\AppData\\Local\\com.quacomes.cubby"),
            ]
        );
        // Ortam değişkeni yoksa ya da göreli ise hiçbir şey silinmez.
        assert!(data_dirs(None, None).is_empty());
        assert!(data_dirs(Some(Path::new("")), Some(Path::new("AppData"))).is_empty());
        assert_eq!(
            data_dirs(None, Some(Path::new("C:\\L"))),
            vec![PathBuf::from("C:\\L\\com.quacomes.cubby")]
        );
    }

    #[test]
    fn nsis_runs_silently_and_waits() {
        let dir = Path::new("C:\\Users\\Ela\\AppData\\Local\\Cubby");
        assert_eq!(
            nsis_args(dir),
            "/S _?=C:\\Users\\Ela\\AppData\\Local\\Cubby"
        );
        assert!(nsis_args(dir).ends_with("Cubby"));
        assert_eq!(
            nsis_uninstaller(dir),
            PathBuf::from("C:\\Users\\Ela\\AppData\\Local\\Cubby\\uninstall.exe")
        );
    }

    #[test]
    fn relaunches_from_a_temp_copy() {
        let exe_dir = Path::new("C:\\Program Files\\Cubby");
        assert_eq!(
            start("", exe_dir),
            Start::Relaunch {
                dir: exe_dir.into()
            }
        );
        let args = relaunch_args(exe_dir);
        assert_eq!(args, "--dir \"C:\\Program Files\\Cubby\"");
        let cmdline = format!("\"C:\\Temp\\CubbyUninstall-42.exe\" {args}");
        assert_eq!(
            start(args_tail(&cmdline), Path::new("C:\\Temp")),
            Start::Run {
                dir: exe_dir.into()
            }
        );
        // `--dir` değersizse kurulum klasöründen açılmış sayılır.
        assert_eq!(
            start("--dir", exe_dir),
            Start::Relaunch {
                dir: exe_dir.into()
            }
        );
        assert_eq!(temp_copy_name(42), "CubbyUninstall-42.exe");
    }

    #[test]
    fn installer_calls_are_forwarded_to_nsis() {
        let exe_dir = Path::new("C:\\Program Files\\Cubby");
        // Tauri kurulumu eski sürümü böyle kaldırır: `"<UninstallString>" /UPDATE _?=<klasör>`.
        let cmdline =
            "\"C:\\Program Files\\Cubby\\CubbyUninstall.exe\" /UPDATE _?=C:\\Program Files\\Cubby";
        let tail = args_tail(cmdline);
        assert_eq!(tail, "/UPDATE _?=C:\\Program Files\\Cubby");
        assert_eq!(
            start(tail, exe_dir),
            Start::Forward {
                dir: exe_dir.into(),
                args: "/UPDATE _?=C:\\Program Files\\Cubby".into()
            }
        );
        for tail in ["/S", "/s", "/P _?=C:\\x", "_?=C:\\x"] {
            assert!(
                matches!(start(tail, exe_dir), Start::Forward { .. }),
                "{tail}"
            );
        }
        assert_eq!(args_tail("C:\\Cubby\\CubbyUninstall.exe /S"), "/S");
        assert_eq!(args_tail("CubbyUninstall.exe"), "");
        assert_eq!(args_tail("\"C:\\a b\\x.exe\""), "");
    }

    #[test]
    fn language() {
        assert!(std::ptr::eq(texts(0x041f), &TR));
        assert!(std::ptr::eq(texts(0x0409), &EN));
    }

    #[test]
    fn every_text_is_filled_in_both_languages() {
        for t in [&TR, &EN] {
            for s in ALL {
                for (data, closed) in [(false, false), (true, true)] {
                    let sc = scene(s, t, data, closed, "C:\\Cubby");
                    assert!(!sc.title.is_empty());
                    for x in [
                        sc.text,
                        sc.primary.map(|b| b.label),
                        sc.secondary.map(|b| b.label),
                    ]
                    .into_iter()
                    .flatten()
                    {
                        assert!(!x.is_empty(), "{s:?}");
                    }
                }
            }
        }
        for s in ALL {
            let a = scene(s, &TR, false, false, "");
            let b = scene(s, &EN, false, false, "");
            assert_ne!(a.title, b.title, "{s:?}");
            if a.text.is_some() {
                assert_ne!(a.text, b.text, "{s:?}");
            }
        }
    }

    #[test]
    fn confirm_warns_when_data_will_be_deleted() {
        let keep = scene(Screen::Confirm, &TR, false, false, "C:\\Cubby");
        assert_eq!(keep.text, Some(TR.confirm_text));
        assert!(!keep.text_danger);
        assert_eq!(keep.primary.unwrap().kind, Kind::Primary);
        assert_eq!(keep.secondary.unwrap().label, TR.keep);
        assert!(!keep.check.unwrap().checked);
        assert_eq!(keep.info.as_deref(), Some("Kaldırılacak yer: C:\\Cubby"));

        let wipe = scene(Screen::Confirm, &TR, true, false, "C:\\Cubby");
        assert_eq!(wipe.text, Some(TR.confirm_danger));
        assert!(wipe.text_danger);
        assert_eq!(wipe.primary.unwrap().kind, Kind::Danger);
        assert!(wipe.check.unwrap().checked);

        assert_eq!(
            scene(Screen::Done, &TR, true, true, "").text,
            Some(TR.done_text)
        );
        assert_eq!(
            scene(Screen::Done, &TR, false, true, "").text,
            Some(TR.done_kept)
        );
    }

    #[test]
    fn happy_path() {
        assert_eq!(on_primary(Screen::Confirm, false), Command::Uninstall);
        let s = before_uninstall(false);
        assert_eq!(s, Screen::Removing);
        assert!(!s.closable());
        assert!(s.animated());
        let sc = scene(s, &TR, false, true, "");
        assert_eq!(sc.primary, None);
        assert_eq!(sc.bar, Some(Bar::Indeterminate));
        assert_eq!(on_primary(s, true), Command::Nothing);
        let s = after_uninstall(Some(0), true);
        assert_eq!(s, Screen::Done);
        assert_eq!(on_primary(s, true), Command::Quit);
    }

    #[test]
    fn waits_for_cubby_to_close() {
        let s = before_uninstall(true);
        assert_eq!(s, Screen::Waiting);
        assert!(s.closable());
        assert!(!scene(s, &TR, false, false, "").primary.unwrap().enabled);
        assert_eq!(on_primary(s, false), Command::Nothing);
        assert!(scene(s, &TR, false, true, "").primary.unwrap().enabled);
        assert_eq!(on_primary(s, true), Command::Uninstall);
    }

    #[test]
    fn failures() {
        assert_eq!(
            after_uninstall(Some(2), true),
            Screen::Failed(Problem::Uninstall)
        );
        assert_eq!(
            after_uninstall(None, true),
            Screen::Failed(Problem::Uninstall)
        );
        assert_eq!(
            after_uninstall(Some(0), false),
            Screen::Failed(Problem::Data)
        );
        assert_eq!(
            on_primary(Screen::Failed(Problem::Uninstall), false),
            Command::Uninstall
        );
        assert_eq!(
            on_primary(Screen::Failed(Problem::Data), false),
            Command::Uninstall
        );
        assert_eq!(
            on_primary(Screen::Failed(Problem::Missing), false),
            Command::Quit
        );
        for s in ALL {
            assert_eq!(s.closable(), s != Screen::Removing);
            assert_eq!(s.animated(), s == Screen::Removing);
        }
    }
}
