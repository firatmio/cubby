//! Kurulum programının durumu: indirme ve kurulum iş parçacıkları, ekran geçişleri.

use crate::flow::{self, Command, Live, Problem, Screen, Texts};
use cubby_setup::core::FULL_URL;
use cubby_setup::fetch::{self, Fail, Fetched, Progress, Target};
use cubby_setup::scene::Scene;
use cubby_setup::ui::draw::Hit;
use cubby_setup::ui::sys;
use cubby_setup::ui::window::{After, App, Handle};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::Instant;

const MSG_DOWNLOADED: u32 = 1;
const MSG_INSTALLED: u32 = 2;
const MSG_OPEN_FAILED: u32 = 3;
const TIMER_WATCH: usize = 1;

type Slot = Arc<Mutex<Option<std::result::Result<Fetched, Fail>>>>;

pub struct Setup {
    h: Handle,
    t: &'static Texts,
    screen: Screen,
    location: String,
    /// Her indirmenin numarası: iptal edilmiş eski bir indirmenin sonucu yok sayılır.
    generation: usize,
    progress: Arc<Progress>,
    slot: Slot,
    fetched: Option<Fetched>,
    speed: f64,
    sample: (Instant, u64),
    cubby_closed: bool,
}

impl Setup {
    pub fn new(h: Handle, t: &'static Texts) -> Self {
        Setup {
            h,
            t,
            screen: Screen::Start,
            location: sys::location(),
            generation: 0,
            progress: Arc::new(Progress::default()),
            slot: Arc::new(Mutex::new(None)),
            fetched: None,
            speed: 0.0,
            sample: (Instant::now(), 0),
            cubby_closed: false,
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

    fn live(&self) -> Live {
        let done = self.progress.done.load(Ordering::Relaxed);
        let total = self.progress.total.load(Ordering::Relaxed);
        let downloading = self.progress.stage.load(Ordering::Relaxed) >= fetch::STAGE_DOWNLOAD;
        let fraction = (downloading && total > 0).then(|| done as f32 / total as f32);
        let meta = if fraction.is_some() {
            let speed = if self.speed > 0.0 {
                flow::speed(self.speed, self.t)
            } else {
                String::new()
            };
            (flow::progress(done, total, self.t), speed)
        } else {
            Default::default()
        };
        Live { fraction, meta }
    }

    fn command(&mut self, c: Command) -> After {
        match c {
            Command::Download => self.download(),
            Command::Cancel => {
                self.progress.cancel.store(true, Ordering::Relaxed);
                self.set_screen(Screen::Start);
            }
            Command::Install => self.install(),
            Command::Open => {
                return After::Then(Box::new(|h| {
                    match sys::cubby_exe().is_some_and(|p| sys::open(&p.to_string_lossy())) {
                        true => h.destroy(),
                        false => h.post(MSG_OPEN_FAILED, 0),
                    }
                }));
            }
            Command::Quit => return After::Destroy,
            Command::Nothing => {}
        }
        After::Nothing
    }

    fn download(&mut self) {
        self.generation += 1;
        self.progress = Arc::new(Progress::default());
        self.slot = Arc::new(Mutex::new(None));
        self.speed = 0.0;
        self.sample = (Instant::now(), 0);
        self.set_screen(Screen::Download);
        let (progress, slot, generation, h) = (
            self.progress.clone(),
            self.slot.clone(),
            self.generation,
            self.h,
        );
        std::thread::spawn(move || {
            let mut r = fetch::fetch(&Target::cubby(), &progress);
            if progress.cancel.load(Ordering::Relaxed)
                && let Ok(f) = r
            {
                let path = f.path.clone();
                drop(f);
                let _ = std::fs::remove_file(path);
                r = Err(Fail::Cancelled);
            }
            *slot.lock().unwrap() = Some(r);
            h.post(MSG_DOWNLOADED, generation);
        });
    }

    fn downloaded(&mut self, generation: usize) {
        if generation != self.generation || self.screen != Screen::Download {
            return;
        }
        let r = self.slot.lock().unwrap().take();
        match r {
            Some(Ok(f)) => {
                self.cleanup();
                self.fetched = Some(f);
                self.install();
            }
            Some(Err(Fail::Cancelled)) | None => self.set_screen(Screen::Start),
            Some(Err(e)) => self.set_screen(Screen::Failed(match e {
                Fail::Offline => Problem::Offline,
                Fail::Server => Problem::Server,
                Fail::Signature => Problem::Signature,
                Fail::Launch | Fail::Cancelled => Problem::Disk,
            })),
        }
    }

    /// Cubby açıksa önce kapatılmasını bekler; değilse sessiz kurulumu başlatır.
    fn install(&mut self) {
        let Some(path) = self.fetched.as_ref().map(|f| f.path.clone()) else {
            return self.download();
        };
        let s = flow::before_install(sys::cubby_running());
        if s == Screen::Waiting {
            self.cubby_closed = false;
            return self.set_screen(s);
        }
        self.set_screen(Screen::Install);
        let h = self.h;
        std::thread::spawn(move || {
            let code = sys::run_hidden(&path, flow::SETUP_ARGS);
            h.post(MSG_INSTALLED, code.map_or(usize::MAX, |c| c as usize));
        });
    }

    fn installed(&mut self, code: usize) {
        self.cleanup();
        let code = (code != usize::MAX).then_some(code as u32);
        self.location = sys::location();
        self.set_screen(flow::after_install(code));
    }

    /// İndirilen kurulum dosyasını bırakır ve siler.
    fn cleanup(&mut self) {
        if let Some(f) = self.fetched.take() {
            let path = f.path.clone();
            drop(f);
            let _ = std::fs::remove_file(path);
        }
    }
}

impl App for Setup {
    fn scene(&self) -> Scene {
        flow::scene(
            self.screen,
            self.t,
            &self.location,
            self.cubby_closed,
            &self.live(),
        )
    }

    fn animated(&self) -> bool {
        self.screen.animated()
    }

    fn frame(&mut self) {
        let now = Instant::now();
        let dt = now.duration_since(self.sample.0).as_secs_f64();
        if self.screen == Screen::Download && dt >= 0.5 {
            let done = self.progress.done.load(Ordering::Relaxed);
            let inst = done.saturating_sub(self.sample.1) as f64 / dt;
            self.speed = if self.speed == 0.0 {
                inst
            } else {
                self.speed * 0.6 + inst * 0.4
            };
            self.sample = (now, done);
        }
    }

    fn hit(&mut self, hit: Hit) -> After {
        match hit {
            Hit::Primary => self.command(flow::on_primary(self.screen, self.cubby_closed)),
            Hit::Link => After::Then(Box::new(|_| {
                sys::open(FULL_URL);
            })),
            _ => After::Nothing,
        }
    }

    fn close(&mut self) -> bool {
        if !self.screen.closable() {
            return false;
        }
        self.progress.cancel.store(true, Ordering::Relaxed);
        true
    }

    fn timer(&mut self, id: usize) {
        if id == TIMER_WATCH {
            self.cubby_closed = !sys::cubby_running();
        }
    }

    fn message(&mut self, id: u32, w: usize) -> After {
        match id {
            MSG_DOWNLOADED => self.downloaded(w),
            MSG_INSTALLED => self.installed(w),
            MSG_OPEN_FAILED => self.set_screen(Screen::Failed(Problem::Open)),
            _ => {}
        }
        After::Nothing
    }

    fn destroyed(&mut self) {
        self.cleanup();
    }
}

/// Hata ayıklama: altı ekranı (Türkçe ve İngilizce) 2× PNG olarak yazar.
#[cfg(debug_assertions)]
pub fn render_screens(dir: &std::path::Path) -> windows::core::Result<()> {
    let shots: [(Screen, &str, Option<f32>); 6] = [
        (Screen::Start, "1-basla", None),
        (Screen::Download, "2-indiriliyor", Some(0.63)),
        (Screen::Install, "3-kuruluyor", None),
        (Screen::Done, "4-hazir", None),
        (Screen::Failed(Problem::Offline), "5-hata", None),
        (Screen::Waiting, "6-cubby-acik", None),
    ];
    let mut scenes = Vec::new();
    for (lang, t) in [("tr", &flow::TR), ("en", &flow::EN)] {
        for (screen, name, fraction) in shots {
            let (done, total) = (4_300_000u64, 6_815_744u64);
            let live = Live {
                fraction,
                meta: if fraction.is_some() {
                    (flow::progress(done, total, t), flow::speed(2_411_725.0, t))
                } else {
                    Default::default()
                },
            };
            let sc = flow::scene(
                screen,
                t,
                "C:\\Users\\Mehmet\\AppData\\Local\\Cubby",
                false,
                &live,
            );
            scenes.push((format!("{lang}-{name}"), sc));
        }
    }
    cubby_setup::ui::window::render_scenes(dir, &scenes)
}
