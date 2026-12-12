//! Kurulum arayüzünün saf kısmı: ekranlar, düğmeler, geçişler, metinler ve biçimler. Pencere ve çizim
//! burada yok; bu yüzden her şey testli.

use cubby_setup::scene::{Bar, Button, Icon, Kind, Scene, is_turkish};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Problem {
    Offline,
    Server,
    Signature,
    /// İndirilen dosya diske yazılamadı.
    Disk,
    /// Sessiz kurulum başarısız oldu.
    Install,
    /// Kurulumdan sonra Cubby açılamadı.
    Open,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Screen {
    Start,
    Download,
    Install,
    Done,
    Failed(Problem),
    /// Cubby açık: kullanıcının kapatması bekleniyor (biz kapatmayız, açık dünya kaydedilmeden durabilir).
    Waiting,
}

/// Ana düğmeye basılınca yapılacak iş.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Command {
    Download,
    Cancel,
    Install,
    Open,
    Quit,
    Nothing,
}

pub struct Texts {
    pub tr: bool,
    pub app: &'static str,
    pub start_title: &'static str,
    pub start_text: &'static str,
    pub location: &'static str,
    pub install: &'static str,
    pub download_title: &'static str,
    pub cancel: &'static str,
    pub install_title: &'static str,
    pub install_hint: &'static str,
    pub done_title: &'static str,
    pub done_text: &'static str,
    pub open: &'static str,
    pub wait_title: &'static str,
    pub wait_text: &'static str,
    pub wait_status: &'static str,
    pub closed_status: &'static str,
    pub resume: &'static str,
    pub retry: &'static str,
    pub close: &'static str,
    pub full_link: &'static str,
    pub per_sec: &'static str,
    /// Sorun başına (başlık, açıklama); sıra `Problem` ile aynı.
    pub problems: [(&'static str, &'static str); 6],
}

pub const TR: Texts = Texts {
    tr: true,
    app: "Cubby",
    start_title: "Cubby'yi kur",
    start_text: "Arkadaşlarınla kendi Minecraft dünyan. Kurulum bir dakika sürer.",
    location: "Kurulacak yer: ",
    install: "Kur",
    download_title: "Cubby indiriliyor",
    cancel: "İptal",
    install_title: "Kuruluyor",
    install_hint: "Bir dakika sürmez",
    done_title: "Cubby kuruldu",
    done_text: "Başlat menüsünde ve masaüstünde. Arkadaşının kodu varsa hemen katılabilirsin.",
    open: "Cubby'yi aç",
    wait_title: "Önce Cubby'yi kapat",
    wait_text: "Cubby şu an açık. Açık dünyan varsa kapanırken kaydedilir; kapattığında kurulum devam eder.",
    wait_status: "Cubby'nin kapanması bekleniyor…",
    closed_status: "Cubby kapandı, devam edebilirsin.",
    resume: "Devam",
    retry: "Tekrar dene",
    close: "Kapat",
    full_link: "Tam kurulum dosyası",
    per_sec: "MB/sn",
    problems: [
        (
            "İnternete bağlanılamadı",
            "Bağlantını kontrol edip tekrar dene.",
        ),
        ("Cubby'ye şu an ulaşılamıyor", "Biraz sonra tekrar dene."),
        (
            "Dosya doğrulanamadı",
            "İndirilen dosya güvenlik denetiminden geçmedi, bu yüzden çalıştırılmadı.",
        ),
        (
            "Dosya kaydedilemedi",
            "Diskte yer olduğundan emin olup tekrar dene.",
        ),
        (
            "Kurulum tamamlanamadı",
            "Tekrar dene. Sorun sürerse tam kurulum dosyasını kullanabilirsin.",
        ),
        (
            "Cubby açılamadı",
            "Cubby kuruldu; Başlat menüsünden açabilirsin.",
        ),
    ],
};

pub const EN: Texts = Texts {
    tr: false,
    app: "Cubby",
    start_title: "Install Cubby",
    start_text: "Your own Minecraft world with your friends. Setup takes a minute.",
    location: "Install to: ",
    install: "Install",
    download_title: "Downloading Cubby",
    cancel: "Cancel",
    install_title: "Installing",
    install_hint: "Won't take a minute",
    done_title: "Cubby is installed",
    done_text: "It's in the Start menu and on your desktop. Got a code from a friend? Join right away.",
    open: "Open Cubby",
    wait_title: "Close Cubby first",
    wait_text: "Cubby is open right now. Your open world is saved as it closes; once you close it, setup continues.",
    wait_status: "Waiting for Cubby to close…",
    closed_status: "Cubby is closed, you can continue.",
    resume: "Continue",
    retry: "Try again",
    close: "Close",
    full_link: "Full installer",
    per_sec: "MB/s",
    problems: [
        (
            "Couldn't connect to the internet",
            "Check your connection and try again.",
        ),
        (
            "Can't reach Cubby right now",
            "Try again in a little while.",
        ),
        (
            "Couldn't verify the file",
            "The download didn't pass the security check, so it wasn't run.",
        ),
        (
            "Couldn't save the file",
            "Make sure there's free disk space and try again.",
        ),
        (
            "Setup didn't finish",
            "Try again. If it keeps happening, you can use the full installer.",
        ),
        (
            "Couldn't open Cubby",
            "Cubby is installed; you can open it from the Start menu.",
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
            Screen::Failed(Problem::Open) => Icon::Check,
            Screen::Failed(_) => Icon::Error,
            Screen::Waiting => Icon::Wait,
            _ => Icon::Logo,
        }
    }

    pub fn title(self, t: &Texts) -> &'static str {
        match self {
            Screen::Start => t.start_title,
            Screen::Download => t.download_title,
            Screen::Install => t.install_title,
            Screen::Done => t.done_title,
            Screen::Failed(p) => t.problems[p as usize].0,
            Screen::Waiting => t.wait_title,
        }
    }

    pub fn text(self, t: &Texts) -> Option<&'static str> {
        match self {
            Screen::Start => Some(t.start_text),
            Screen::Done => Some(t.done_text),
            Screen::Failed(p) => Some(t.problems[p as usize].1),
            Screen::Waiting => Some(t.wait_text),
            Screen::Download | Screen::Install => None,
        }
    }

    /// Sağ alttaki düğme; kurulum sürerken düğme yok.
    pub fn button(self, t: &Texts, cubby_closed: bool) -> Option<Button> {
        let b = |label, kind, enabled| Some(Button::new(label, kind, enabled));
        match self {
            Screen::Start => b(t.install, Kind::Primary, true),
            Screen::Download => b(t.cancel, Kind::Ghost, true),
            Screen::Install => None,
            Screen::Done => b(t.open, Kind::Primary, true),
            Screen::Failed(Problem::Open) => b(t.close, Kind::Primary, true),
            Screen::Failed(_) => b(t.retry, Kind::Primary, true),
            Screen::Waiting => b(t.resume, Kind::Primary, cubby_closed),
        }
    }

    /// Sol alttaki bağlantı: hata ekranlarında tam kurulum dosyası.
    pub fn link(self, t: &Texts) -> Option<&'static str> {
        match self {
            Screen::Failed(Problem::Open) => None,
            Screen::Failed(_) => Some(t.full_link),
            _ => None,
        }
    }

    /// Kurulum yarıda kesilirse Cubby bozuk kalabilir; o sırada pencere kapanmaz.
    pub fn closable(self) -> bool {
        self != Screen::Install
    }

    /// İlerleme çubuğu çizilen ekranlar (yalnız bunlarda kare kare çizilir).
    pub fn animated(self) -> bool {
        matches!(self, Screen::Download | Screen::Install)
    }
}

/// O anki indirme durumu (yalnız indirme ekranında anlamlı).
#[derive(Clone, Default, Debug)]
pub struct Live {
    /// İndirilen oran; boyut henüz bilinmiyorsa `None` (çubuk akar).
    pub fraction: Option<f32>,
    /// Çubuğun altında solda ve sağda: boyut ve hız.
    pub meta: (String, String),
}

/// Ekranın çizilecek hali.
pub fn scene(s: Screen, t: &Texts, location: &str, cubby_closed: bool, live: &Live) -> Scene {
    let mut sc = Scene::new(t.app, s.icon(), s.title(t));
    sc.text = s.text(t);
    sc.primary = s.button(t, cubby_closed);
    sc.link = s.link(t);
    sc.closable = s.closable();
    match s {
        Screen::Download => {
            sc.bar = Some(live.fraction.map_or(Bar::Indeterminate, Bar::Fraction));
            sc.meta = live.meta.clone();
        }
        Screen::Install => {
            sc.bar = Some(Bar::Indeterminate);
            sc.meta = (t.install_hint.to_string(), String::new());
        }
        Screen::Start => sc.info = Some(format!("{}{}", t.location, location)),
        Screen::Waiting => {
            sc.info = Some(
                if cubby_closed {
                    t.closed_status
                } else {
                    t.wait_status
                }
                .to_string(),
            )
        }
        Screen::Done | Screen::Failed(_) => {}
    }
    sc
}

pub fn on_primary(s: Screen, cubby_closed: bool) -> Command {
    match s {
        Screen::Start => Command::Download,
        Screen::Download => Command::Cancel,
        Screen::Install => Command::Nothing,
        Screen::Done => Command::Open,
        Screen::Failed(Problem::Open) => Command::Quit,
        Screen::Failed(_) => Command::Download,
        Screen::Waiting if cubby_closed => Command::Install,
        Screen::Waiting => Command::Nothing,
    }
}

/// İndirme bitti: Cubby açıksa önce kapatılmasını bekle.
pub fn before_install(cubby_running: bool) -> Screen {
    if cubby_running {
        Screen::Waiting
    } else {
        Screen::Install
    }
}

/// Sessiz kurulumun çıkış kodu (çalıştırılamadıysa `None`).
pub fn after_install(code: Option<u32>) -> Screen {
    match code {
        Some(0) => Screen::Done,
        _ => Screen::Failed(Problem::Install),
    }
}

/// Tauri'nin NSIS kurulumu için argümanlar: sessiz kur. Cubby'yi kullanıcı "Cubby'yi aç" ile açar.
pub const SETUP_ARGS: &str = "/S";

fn mb(bytes: f64, tr: bool) -> String {
    let s = format!("{:.1}", bytes / (1024.0 * 1024.0));
    if tr { s.replace('.', ",") } else { s }
}

/// "4,1 / 6,5 MB"
pub fn progress(done: u64, total: u64, t: &Texts) -> String {
    format!("{} / {} MB", mb(done as f64, t.tr), mb(total as f64, t.tr))
}

/// "2,3 MB/sn"; saniyede 1 MB'ın altında "640 KB/sn" (yavaş bağlantıda "0,0 MB/sn" görünmesin).
pub fn speed(bytes_per_sec: f64, t: &Texts) -> String {
    if bytes_per_sec < 1024.0 * 1024.0 {
        let unit = t.per_sec.replacen("MB", "KB", 1);
        return format!("{:.0} {unit}", bytes_per_sec / 1024.0);
    }
    format!("{} {}", mb(bytes_per_sec, t.tr), t.per_sec)
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALL: [Screen; 11] = [
        Screen::Start,
        Screen::Download,
        Screen::Install,
        Screen::Done,
        Screen::Waiting,
        Screen::Failed(Problem::Offline),
        Screen::Failed(Problem::Server),
        Screen::Failed(Problem::Signature),
        Screen::Failed(Problem::Disk),
        Screen::Failed(Problem::Install),
        Screen::Failed(Problem::Open),
    ];

    #[test]
    fn sizes_and_speed() {
        let (done, total) = (4_300_000, 6_815_744);
        assert_eq!(
            format!(
                "{} · {}",
                progress(done, total, &TR),
                speed(2_411_725.0, &TR)
            ),
            "4,1 / 6,5 MB · 2,3 MB/sn"
        );
        assert_eq!(
            format!(
                "{} · {}",
                progress(done, total, &EN),
                speed(2_411_725.0, &EN)
            ),
            "4.1 / 6.5 MB · 2.3 MB/s"
        );
        assert_eq!(progress(0, 0, &TR), "0,0 / 0,0 MB");
        assert_eq!(speed(655_360.0, &TR), "640 KB/sn");
        assert_eq!(speed(40_960.0, &EN), "40 KB/s");
    }

    #[test]
    fn setup_runs_silently() {
        assert_eq!(SETUP_ARGS, "/S");
    }

    #[test]
    fn language() {
        assert!(texts(0x041f).tr);
        assert!(!texts(0x0409).tr);
        assert!(!texts(0x0407).tr);
    }

    #[test]
    fn every_text_is_filled_in_both_languages() {
        for t in [&TR, &EN] {
            for s in ALL {
                assert!(!s.title(t).is_empty());
                if let Some(x) = s.text(t) {
                    assert!(!x.is_empty());
                }
                for closed in [false, true] {
                    if let Some(b) = s.button(t, closed) {
                        assert!(!b.label.is_empty());
                    }
                }
            }
            for x in [
                t.location,
                t.install_hint,
                t.wait_status,
                t.closed_status,
                t.full_link,
                t.per_sec,
                t.app,
            ] {
                assert!(!x.is_empty());
            }
        }
        // Aynı yapı, farklı dil: hiçbir başlık iki dilde aynı olmamalı (çeviri unutulmasın).
        for s in ALL {
            if s != Screen::Start {
                assert_ne!(s.title(&TR), s.title(&EN), "{s:?}");
            }
        }
    }

    #[test]
    fn happy_path() {
        let mut s = Screen::Start;
        assert_eq!(on_primary(s, true), Command::Download);
        s = Screen::Download;
        assert_eq!(on_primary(s, true), Command::Cancel);
        s = before_install(false);
        assert_eq!(s, Screen::Install);
        assert!(!s.closable());
        assert_eq!(s.button(&TR, true), None);
        assert_eq!(on_primary(s, true), Command::Nothing);
        s = after_install(Some(0));
        assert_eq!(s, Screen::Done);
        assert_eq!(on_primary(s, true), Command::Open);
    }

    #[test]
    fn waits_for_cubby_to_close() {
        let s = before_install(true);
        assert_eq!(s, Screen::Waiting);
        assert!(s.closable());
        assert!(!s.button(&TR, false).unwrap().enabled);
        assert_eq!(on_primary(s, false), Command::Nothing);
        assert!(s.button(&TR, true).unwrap().enabled);
        assert_eq!(on_primary(s, true), Command::Install);
    }

    #[test]
    fn failures() {
        assert_eq!(after_install(Some(2)), Screen::Failed(Problem::Install));
        assert_eq!(after_install(None), Screen::Failed(Problem::Install));
        for p in [
            Problem::Offline,
            Problem::Server,
            Problem::Signature,
            Problem::Disk,
            Problem::Install,
        ] {
            let s = Screen::Failed(p);
            assert_eq!(on_primary(s, false), Command::Download);
            assert_eq!(s.link(&TR), Some(TR.full_link));
            assert_eq!(s.icon(), Icon::Error);
        }
        let s = Screen::Failed(Problem::Open);
        assert_eq!(on_primary(s, false), Command::Quit);
        assert_eq!(s.link(&TR), None);
    }

    #[test]
    fn only_progress_screens_animate() {
        for s in ALL {
            assert_eq!(
                s.animated(),
                matches!(s, Screen::Download | Screen::Install)
            );
            assert_eq!(s.closable(), s != Screen::Install);
        }
    }

    #[test]
    fn scenes_follow_screens() {
        let live = Live {
            fraction: Some(0.5),
            meta: ("1 / 2 MB".into(), "1 MB/sn".into()),
        };
        let sc = scene(Screen::Download, &TR, "C:\\Cubby", false, &live);
        assert_eq!(sc.bar, Some(Bar::Fraction(0.5)));
        assert_eq!(sc.meta.0, "1 / 2 MB");
        let sc = scene(Screen::Download, &TR, "", false, &Live::default());
        assert_eq!(sc.bar, Some(Bar::Indeterminate));
        let sc = scene(Screen::Install, &TR, "", false, &live);
        assert_eq!(sc.bar, Some(Bar::Indeterminate));
        assert!(!sc.closable);
        assert_eq!(sc.primary, None);
        assert_eq!(sc.meta.0, TR.install_hint);
        let sc = scene(Screen::Start, &EN, "C:\\Cubby", false, &live);
        assert_eq!(sc.info.as_deref(), Some("Install to: C:\\Cubby"));
        assert_eq!(sc.bar, None);
        assert_eq!(sc.check, None);
        let sc = scene(Screen::Waiting, &TR, "", true, &live);
        assert_eq!(sc.info.as_deref(), Some(TR.closed_status));
        assert!(sc.primary.unwrap().enabled);
        let sc = scene(Screen::Failed(Problem::Offline), &TR, "", false, &live);
        assert_eq!(sc.link, Some(TR.full_link));
        assert_eq!(sc.info, None);
    }
}
