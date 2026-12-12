//! Kaldırma programının durumu: NSIS kaldırıcısını arka planda çalıştırma, veri silme, ekran geçişleri.

use crate::flow::{self, Command, Problem, Screen, Texts};
use cubby_setup::scene::Scene;
use cubby_setup::ui::draw::Hit;
use cubby_setup::ui::sys;
use cubby_setup::ui::window::{After, App, Handle};
use std::path::{Path, PathBuf};

const MSG_REMOVED: u32 = 1;
const TIMER_WATCH: usize = 1;

/// İş parçacığından gelen sonuç (ileti argümanına sığsın diye tek sayı).
const CODE_NONE: usize = usize::MAX;
const DATA_FAILED: usize = 1 << 40;

pub struct Uninstall {
    h: Handle,
    t: &'static Texts,
    screen: Screen,
    dir: PathBuf,
    delete_data: bool,
    cubby_closed: bool,
    /// NSIS kaldırıcısı başarıyla bitti (yeniden denemede yalnız veri silinir).
    removed: bool,
}

impl Uninstall {
    pub fn new(h: Handle, t: &'static Texts, dir: PathBuf) -> Self {
        let screen = if flow::nsis_uninstaller(&dir).is_file() {
            Screen::Confirm
        } else {
            Screen::Failed(Problem::Missing)
        };
        Uninstall {
            h,
            t,
            screen,
            dir,
            delete_data: false,
            cubby_closed: false,
            removed: false,
        }
    }

    fn set_screen(&mut self, s: Screen) {
        self.screen = s;
        if s == Screen::Waiting {
            self.h.timer(TIMER_WATCH, 1000);
        } else {
            self.h.kill_timer(TIMER_WATCH);
        }
    }

    /// Cubby açıksa önce kapatılmasını bekler; değilse kaldırmayı başlatır.
    fn uninstall(&mut self) {
        let s = flow::before_uninstall(sys::cubby_running());
        if s == Screen::Waiting {
            self.cubby_closed = false;
            return self.set_screen(s);
        }
        self.set_screen(Screen::Removing);
        let (dir, delete_data, removed, h) =
            (self.dir.clone(), self.delete_data, self.removed, self.h);
        std::thread::spawn(move || {
            let code = if removed { Some(0) } else { remove_app(&dir) };
            let data_ok = code != Some(0) || !delete_data || remove_data();
            let mut w = code.map_or(CODE_NONE, |c| c as usize);
            if !data_ok {
                w |= DATA_FAILED;
            }
            h.post(MSG_REMOVED, w);
        });
    }

    fn removed(&mut self, w: usize) {
        let data_ok = w & DATA_FAILED == 0;
        let w = w & !DATA_FAILED;
        let code = (w != CODE_NONE).then_some(w as u32);
        self.removed |= code == Some(0);
        self.set_screen(flow::after_uninstall(code, data_ok));
    }
}

/// NSIS kaldırıcısını gizli çalıştırır ve bekler; sonra kendisini ve boş kalan klasörü siler.
fn remove_app(dir: &Path) -> Option<u32> {
    let code = sys::run_hidden(&flow::nsis_uninstaller(dir), &flow::nsis_args(dir));
    if code == Some(0) {
        // `_?=` ile çalışan kaldırıcı kendini silemez. Klasör yalnız boşsa silinir (kullanıcının
        // oraya koyduğu bir şey varsa dokunulmaz).
        let _ = std::fs::remove_file(flow::nsis_uninstaller(dir));
        let _ = std::fs::remove_dir(dir);
    }
    code
}

/// Veri klasörlerini siler; hepsi gittiyse `true`.
fn remove_data() -> bool {
    let (appdata, local) = data_roots();
    flow::data_dirs(appdata.as_deref(), local.as_deref())
        .iter()
        .all(|d| match std::fs::remove_dir_all(d) {
            Ok(()) => true,
            Err(e) => e.kind() == std::io::ErrorKind::NotFound,
        })
}

/// `%APPDATA%` ve `%LOCALAPPDATA%`. Hata ayıklama derlemesinde denemek için sahte klasörler verilebilir
/// (`CUBBY_FAKE_APPDATA`, `CUBBY_FAKE_LOCALAPPDATA`), gerçek verilere dokunulmasın.
fn data_roots() -> (Option<PathBuf>, Option<PathBuf>) {
    let get = |real: &str, _fake: &str| {
        #[cfg(debug_assertions)]
        if let Some(v) = std::env::var_os(_fake) {
            return Some(PathBuf::from(v));
        }
        std::env::var_os(real).map(PathBuf::from)
    };
    (
        get("APPDATA", "CUBBY_FAKE_APPDATA"),
        get("LOCALAPPDATA", "CUBBY_FAKE_LOCALAPPDATA"),
    )
}

impl App for Uninstall {
    fn scene(&self) -> Scene {
        flow::scene(
            self.screen,
            self.t,
            self.delete_data,
            self.cubby_closed,
            &self.dir.to_string_lossy(),
        )
    }

    fn animated(&self) -> bool {
        self.screen.animated()
    }

    fn hit(&mut self, hit: Hit) -> After {
        match hit {
            Hit::Primary => match flow::on_primary(self.screen, self.cubby_closed) {
                Command::Uninstall => self.uninstall(),
                Command::Quit => return After::Destroy,
                Command::Nothing => {}
            },
            Hit::Secondary => return After::Destroy,
            Hit::Check if self.screen == Screen::Confirm => self.delete_data = !self.delete_data,
            _ => {}
        }
        After::Nothing
    }

    fn close(&mut self) -> bool {
        self.screen.closable()
    }

    fn timer(&mut self, id: usize) {
        if id == TIMER_WATCH {
            self.cubby_closed = !sys::cubby_running();
        }
    }

    fn message(&mut self, id: u32, w: usize) -> After {
        if id == MSG_REMOVED {
            self.removed(w);
        }
        After::Nothing
    }
}

/// Hata ayıklama: ekranları (Türkçe ve İngilizce) 2× PNG olarak yazar.
#[cfg(debug_assertions)]
pub fn render_screens(dir: &Path) -> windows::core::Result<()> {
    let shots: [(Screen, &str, bool, bool); 7] = [
        (Screen::Confirm, "1-kaldir", false, false),
        (Screen::Confirm, "2-verileri-sil", true, false),
        (Screen::Waiting, "3-cubby-acik", false, false),
        (Screen::Removing, "4-kaldiriliyor", false, false),
        (Screen::Done, "5-bitti", false, true),
        (Screen::Failed(Problem::Uninstall), "6-hata", false, true),
        (Screen::Failed(Problem::Missing), "7-eksik", false, true),
    ];
    let mut scenes = Vec::new();
    for (lang, t) in [("tr", &flow::TR), ("en", &flow::EN)] {
        for (screen, name, data, closed) in shots {
            let sc = flow::scene(
                screen,
                t,
                data,
                closed,
                "C:\\Users\\Mehmet\\AppData\\Local\\Cubby",
            );
            scenes.push((format!("{lang}-{name}"), sc));
        }
    }
    cubby_setup::ui::window::render_scenes(dir, &scenes)
}
