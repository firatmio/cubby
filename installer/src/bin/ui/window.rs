//! Pencere: kendi başlık çubuğu, düğmeler dışında her yerden sürükleme, DPI, işçi iş parçacıkları.

use crate::draw::{Gfx, H, Hit, Hits, View, W};
use crate::flow::{self, Command, Problem, Screen, Texts};
use crate::sys;
use cubby_setup::core::FULL_URL;
use cubby_setup::fetch::{self, Fail, Fetched, Progress, Target};
use std::cell::RefCell;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct2D::Common::*;
use windows::Win32::Graphics::Direct2D::*;
use windows::Win32::Graphics::Dwm::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Controls::MARGINS;
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, GetDpiForWindow, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::{PCWSTR, Result, w};

const WM_DOWNLOADED: u32 = WM_APP + 1;
const WM_INSTALLED: u32 = WM_APP + 2;
const WM_MOUSELEAVE: u32 = 0x02a3;
const TIMER_FRAME: usize = 1;
const TIMER_WATCH: usize = 2;

type Slot = Arc<Mutex<Option<std::result::Result<Fetched, Fail>>>>;

struct App {
    hwnd: HWND,
    gfx: Gfx,
    rt: Option<ID2D1HwndRenderTarget>,
    dpi: u32,
    t: &'static Texts,
    screen: Screen,
    location: String,
    hits: Hits,
    hover: Option<Hit>,
    pressed: Option<Hit>,
    tracking: bool,
    /// Her indirmenin numarası: iptal edilmiş eski bir indirmenin sonucu yok sayılır.
    generation: usize,
    progress: Arc<Progress>,
    slot: Slot,
    fetched: Option<Fetched>,
    started: Instant,
    speed: f64,
    sample: (Instant, u64),
    cubby_closed: bool,
}

/// Pencere iletisinden sonra, uygulama durumu bırakıldıktan sonra yapılacaklar (bunlar yeni iletiler
/// doğurur; durum o sırada ödünç alınmış olmamalı).
enum After {
    Nothing,
    Destroy,
    OpenCubby,
    OpenLink,
}

thread_local! {
    static APP: RefCell<Option<App>> = const { RefCell::new(None) };
}

/// Uygulama durumuna erişim; yeniden girişte (durum zaten ödünçteyse) `None`.
fn with<R>(f: impl FnOnce(&mut App) -> R) -> Option<R> {
    APP.with(|a| a.try_borrow_mut().ok().and_then(|mut a| a.as_mut().map(f)))
}

fn lo(l: isize) -> i32 {
    (l & 0xffff) as i16 as i32
}

fn hi(l: isize) -> i32 {
    ((l >> 16) & 0xffff) as i16 as i32
}

fn post(hwnd: isize, msg: u32, w: usize) {
    let _ = unsafe { PostMessageW(Some(HWND(hwnd as _)), msg, WPARAM(w), LPARAM(0)) };
}

impl App {
    fn scale(&self) -> f32 {
        self.dpi as f32 / 96.0
    }

    fn invalidate(&self) {
        let _ = unsafe { InvalidateRect(Some(self.hwnd), None, false) };
    }

    fn set_screen(&mut self, s: Screen) {
        self.screen = s;
        self.hover = None;
        self.pressed = None;
        unsafe {
            if s.animated() {
                SetTimer(Some(self.hwnd), TIMER_FRAME, 16, None);
            } else {
                let _ = KillTimer(Some(self.hwnd), TIMER_FRAME);
            }
            if s == Screen::Waiting {
                SetTimer(Some(self.hwnd), TIMER_WATCH, 1000, None);
            } else {
                let _ = KillTimer(Some(self.hwnd), TIMER_WATCH);
            }
        }
        self.invalidate();
    }

    fn view(&self) -> View<'_> {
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
            (String::new(), String::new())
        };
        View {
            t: self.t,
            screen: self.screen,
            location: &self.location,
            fraction,
            meta,
            phase: (self.started.elapsed().as_secs_f32() / 1.6).fract(),
            hover: self.hover,
            pressed: self.pressed,
            cubby_closed: self.cubby_closed,
        }
    }

    fn paint(&mut self) {
        if self.rt.is_none() {
            let mut rc = RECT::default();
            let _ = unsafe { GetClientRect(self.hwnd, &mut rc) };
            let props = D2D1_RENDER_TARGET_PROPERTIES {
                dpiX: self.dpi as f32,
                dpiY: self.dpi as f32,
                ..Default::default()
            };
            let hprops = D2D1_HWND_RENDER_TARGET_PROPERTIES {
                hwnd: self.hwnd,
                pixelSize: D2D_SIZE_U {
                    width: rc.right as u32,
                    height: rc.bottom as u32,
                },
                presentOptions: D2D1_PRESENT_OPTIONS_NONE,
            };
            self.rt = unsafe { self.gfx.d2d.CreateHwndRenderTarget(&props, &hprops) }.ok();
        }
        let Some(rt) = self.rt.clone() else { return };
        let view = self.view();
        unsafe { rt.BeginDraw() };
        let hits = self.gfx.draw(&rt, &view);
        let end = unsafe { rt.EndDraw(None, None) };
        if let Ok(h) = hits {
            self.hits = h;
        }
        if end.is_err() {
            // D2DERR_RECREATE_TARGET ve benzeri: bir sonraki çizimde yeniden oluşturulur.
            self.rt = None;
            self.invalidate();
        }
    }

    fn dip(&self, x: i32, y: i32) -> (f32, f32) {
        (x as f32 / self.scale(), y as f32 / self.scale())
    }

    fn command(&mut self, c: Command) -> After {
        match c {
            Command::Download => self.download(),
            Command::Cancel => {
                self.progress.cancel.store(true, Ordering::Relaxed);
                self.set_screen(Screen::Start);
            }
            Command::Install => self.install(),
            Command::Open => return After::OpenCubby,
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
        let (progress, slot, generation, hwnd) = (
            self.progress.clone(),
            self.slot.clone(),
            self.generation,
            self.hwnd.0 as isize,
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
            post(hwnd, WM_DOWNLOADED, generation);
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
        let hwnd = self.hwnd.0 as isize;
        std::thread::spawn(move || {
            let code = sys::run_hidden(&path, flow::SETUP_ARGS);
            post(hwnd, WM_INSTALLED, code.map_or(usize::MAX, |c| c as usize));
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

    fn activate(&mut self, hit: Hit) -> After {
        match hit {
            Hit::Close => self.close(),
            Hit::Primary => self.command(flow::on_primary(self.screen, self.cubby_closed)),
            Hit::Link => After::OpenLink,
        }
    }

    fn close(&mut self) -> After {
        if !self.screen.closable() {
            return After::Nothing;
        }
        self.progress.cancel.store(true, Ordering::Relaxed);
        After::Destroy
    }

    fn primary_enabled(&self) -> bool {
        self.screen
            .button(self.t, self.cubby_closed)
            .is_some_and(|b| b.enabled)
    }
}

fn after(hwnd: HWND, a: After) {
    match a {
        After::Nothing => {}
        After::Destroy => {
            let _ = unsafe { DestroyWindow(hwnd) };
        }
        After::OpenLink => {
            sys::open(FULL_URL);
        }
        After::OpenCubby => {
            let ok = sys::cubby_exe().is_some_and(|p| sys::open(&p.to_string_lossy()));
            if ok {
                let _ = unsafe { DestroyWindow(hwnd) };
            } else {
                with(|a| a.set_screen(Screen::Failed(Problem::Open)));
            }
        }
    }
}

extern "system" fn wndproc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    let def = || unsafe { DefWindowProcW(hwnd, msg, wp, lp) };
    match msg {
        // Çerçeve yok: istemci alanı bütün pencere (gölge ve köşeler DWM'den).
        WM_NCCALCSIZE if wp.0 != 0 => LRESULT(0),
        // Etkinleşince Windows'un başlık çubuğunu çizmesin.
        WM_NCACTIVATE => unsafe { DefWindowProcW(hwnd, msg, wp, LPARAM(-1)) },
        WM_NCLBUTTONDBLCLK => LRESULT(0),
        WM_ERASEBKGND => LRESULT(1),
        WM_NCHITTEST => {
            let mut pt = POINT {
                x: lo(lp.0),
                y: hi(lp.0),
            };
            let _ = unsafe { ScreenToClient(hwnd, &mut pt) };
            let hit = with(|a| {
                let (x, y) = a.dip(pt.x, pt.y);
                a.hits.at(x, y)
            });
            match hit {
                Some(Some(_)) => LRESULT(HTCLIENT as isize),
                Some(None) => LRESULT(HTCAPTION as isize),
                None => def(),
            }
        }
        WM_PAINT => {
            let mut ps = PAINTSTRUCT::default();
            unsafe { BeginPaint(hwnd, &mut ps) };
            with(|a| a.paint());
            let _ = unsafe { EndPaint(hwnd, &ps) };
            LRESULT(0)
        }
        WM_SIZE => {
            with(|a| {
                if let Some(rt) = &a.rt {
                    let size = D2D_SIZE_U {
                        width: lo(lp.0) as u32,
                        height: hi(lp.0) as u32,
                    };
                    let _ = unsafe { rt.Resize(&size) };
                }
            });
            LRESULT(0)
        }
        WM_DPICHANGED => {
            let dpi = (wp.0 & 0xffff) as u32;
            with(|a| {
                a.dpi = dpi;
                if let Some(rt) = &a.rt {
                    unsafe { rt.SetDpi(dpi as f32, dpi as f32) };
                }
            });
            let r = unsafe { &*(lp.0 as *const RECT) };
            let _ = unsafe {
                SetWindowPos(
                    hwnd,
                    None,
                    r.left,
                    r.top,
                    r.right - r.left,
                    r.bottom - r.top,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                )
            };
            LRESULT(0)
        }
        WM_MOUSEMOVE => {
            with(|a| {
                let (x, y) = a.dip(lo(lp.0), hi(lp.0));
                let h = a.hits.at(x, y);
                if !a.tracking {
                    let mut tme = TRACKMOUSEEVENT {
                        cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                        dwFlags: TME_LEAVE,
                        hwndTrack: hwnd,
                        dwHoverTime: 0,
                    };
                    a.tracking = unsafe { TrackMouseEvent(&mut tme) }.is_ok();
                }
                if h != a.hover {
                    a.hover = h;
                    a.invalidate();
                }
            });
            LRESULT(0)
        }
        WM_MOUSELEAVE => {
            with(|a| {
                a.tracking = false;
                if a.hover.is_some() {
                    a.hover = None;
                    a.invalidate();
                }
            });
            LRESULT(0)
        }
        WM_SETCURSOR if (lp.0 & 0xffff) as u32 == HTCLIENT => {
            let hand = with(|a| a.hover.is_some()).unwrap_or(false);
            unsafe {
                let c = LoadCursorW(None, if hand { IDC_HAND } else { IDC_ARROW }).ok();
                SetCursor(c);
            }
            LRESULT(1)
        }
        WM_LBUTTONDOWN => {
            with(|a| {
                let (x, y) = a.dip(lo(lp.0), hi(lp.0));
                a.pressed = a.hits.at(x, y);
                a.invalidate();
            });
            unsafe { SetCapture(hwnd) };
            LRESULT(0)
        }
        WM_LBUTTONUP => {
            let _ = unsafe { ReleaseCapture() };
            let act = with(|a| {
                let (x, y) = a.dip(lo(lp.0), hi(lp.0));
                let h = a.hits.at(x, y);
                let p = a.pressed.take();
                a.invalidate();
                match h {
                    Some(h) if p == Some(h) => a.activate(h),
                    _ => After::Nothing,
                }
            });
            after(hwnd, act.unwrap_or(After::Nothing));
            LRESULT(0)
        }
        WM_KEYDOWN => {
            let key = VIRTUAL_KEY(wp.0 as u16);
            let act = with(|a| match key {
                VK_RETURN if a.primary_enabled() => a.activate(Hit::Primary),
                VK_ESCAPE => a.close(),
                _ => After::Nothing,
            });
            after(hwnd, act.unwrap_or(After::Nothing));
            LRESULT(0)
        }
        WM_TIMER => {
            with(|a| match wp.0 {
                TIMER_FRAME => {
                    let now = Instant::now();
                    let dt = now.duration_since(a.sample.0).as_secs_f64();
                    if a.screen == Screen::Download && dt >= 0.5 {
                        let done = a.progress.done.load(Ordering::Relaxed);
                        let inst = done.saturating_sub(a.sample.1) as f64 / dt;
                        a.speed = if a.speed == 0.0 {
                            inst
                        } else {
                            a.speed * 0.6 + inst * 0.4
                        };
                        a.sample = (now, done);
                    }
                    a.invalidate();
                }
                TIMER_WATCH => {
                    let closed = !sys::cubby_running();
                    if closed != a.cubby_closed {
                        a.cubby_closed = closed;
                        a.invalidate();
                    }
                }
                _ => {}
            });
            LRESULT(0)
        }
        WM_DOWNLOADED => {
            with(|a| a.downloaded(wp.0));
            LRESULT(0)
        }
        WM_INSTALLED => {
            with(|a| a.installed(wp.0));
            LRESULT(0)
        }
        WM_CLOSE => {
            let act = with(|a| a.close()).unwrap_or(After::Nothing);
            after(hwnd, act);
            LRESULT(0)
        }
        WM_DESTROY => {
            with(|a| a.cleanup());
            unsafe { PostQuitMessage(0) };
            LRESULT(0)
        }
        _ => def(),
    }
}

pub fn run() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let t = flow::texts(sys::language());
        let Ok(gfx) = Gfx::new() else { return };
        let Ok(module) = GetModuleHandleW(None) else {
            return;
        };
        let instance: HINSTANCE = module.into();
        let icon = LoadIconW(Some(instance), PCWSTR(1 as _)).unwrap_or_default();
        let class = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            lpfnWndProc: Some(wndproc),
            hInstance: instance,
            hIcon: icon,
            hIconSm: icon,
            hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
            lpszClassName: w!("CubbySetup"),
            ..Default::default()
        };
        RegisterClassExW(&class);

        // Fare hangi ekrandaysa onun ortasında aç.
        let mut cursor = POINT::default();
        let _ = GetCursorPos(&mut cursor);
        let monitor = MonitorFromPoint(cursor, MONITOR_DEFAULTTOPRIMARY);
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let _ = GetMonitorInfoW(monitor, &mut mi);
        let (mut dx, mut dy) = (96u32, 96u32);
        let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);
        let (pw, ph) = (
            (W * dx as f32 / 96.0).round() as i32,
            (H * dx as f32 / 96.0).round() as i32,
        );
        let work = mi.rcWork;
        let x = work.left + (work.right - work.left - pw) / 2;
        let y = work.top + (work.bottom - work.top - ph) / 2;

        let style = WS_POPUP | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX;
        let Ok(hwnd) = CreateWindowExW(
            WINDOW_EX_STYLE(0),
            w!("CubbySetup"),
            &windows::core::HSTRING::from(t.app),
            style,
            x,
            y,
            pw,
            ph,
            None,
            None,
            Some(instance),
            None,
        ) else {
            return;
        };
        let dpi = GetDpiForWindow(hwnd).max(96);
        let pref = DWMWCP_ROUND;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &pref as *const _ as _,
            4,
        );
        let border: u32 = 0x003a3a3a;
        let _ = DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, &border as *const _ as _, 4);
        let dark: i32 = 1;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark as *const _ as _,
            4,
        );
        let _ = DwmExtendFrameIntoClientArea(
            hwnd,
            &MARGINS {
                cxLeftWidth: 0,
                cxRightWidth: 0,
                cyTopHeight: 1,
                cyBottomHeight: 0,
            },
        );

        APP.with(|a| {
            *a.borrow_mut() = Some(App {
                hwnd,
                gfx,
                rt: None,
                dpi,
                t,
                screen: Screen::Start,
                location: sys::location(),
                hits: Hits::default(),
                hover: None,
                pressed: None,
                tracking: false,
                generation: 0,
                progress: Arc::new(Progress::default()),
                slot: Arc::new(Mutex::new(None)),
                fetched: None,
                started: Instant::now(),
                speed: 0.0,
                sample: (Instant::now(), 0),
                cubby_closed: false,
            })
        });
        // Boyutu pencerenin gerçek DPI'ına göre yeniden ver; çerçeve hesabı da yenilensin.
        let (pw, ph) = (
            (W * dpi as f32 / 96.0).round() as i32,
            (H * dpi as f32 / 96.0).round() as i32,
        );
        let _ = SetWindowPos(hwnd, None, x, y, pw, ph, SWP_NOZORDER | SWP_FRAMECHANGED);
        let _ = ShowWindow(hwnd, SW_SHOW);
        let _ = SetForegroundWindow(hwnd);

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        APP.with(|a| a.borrow_mut().take());
    }
}

/// Hata ayıklama: altı ekranı (Türkçe ve İngilizce) 2× PNG olarak yazar.
#[cfg(debug_assertions)]
pub fn render_screens(dir: &std::path::Path) -> Result<()> {
    use windows::Win32::Graphics::Imaging::*;
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        std::fs::create_dir_all(dir).map_err(|_| windows::core::Error::empty())?;
        let gfx = Gfx::new()?;
        let wic: IWICImagingFactory =
            CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)?;
        let (pw, ph) = ((W * 2.0) as u32, (H * 2.0) as u32);
        let shots: [(Screen, &str, Option<f32>, bool); 6] = [
            (Screen::Start, "1-basla", None, false),
            (Screen::Download, "2-indiriliyor", Some(0.63), false),
            (Screen::Install, "3-kuruluyor", None, false),
            (Screen::Done, "4-hazir", None, false),
            (Screen::Failed(Problem::Offline), "5-hata", None, false),
            (Screen::Waiting, "6-cubby-acik", None, false),
        ];
        for (lang, t) in [("tr", &flow::TR), ("en", &flow::EN)] {
            for (screen, name, fraction, closed) in shots {
                let bitmap =
                    wic.CreateBitmap(pw, ph, &GUID_WICPixelFormat32bppPBGRA, WICBitmapCacheOnLoad)?;
                let props = D2D1_RENDER_TARGET_PROPERTIES {
                    pixelFormat: D2D1_PIXEL_FORMAT {
                        format: windows::Win32::Graphics::Dxgi::Common::DXGI_FORMAT_B8G8R8A8_UNORM,
                        alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED,
                    },
                    dpiX: 192.0,
                    dpiY: 192.0,
                    ..Default::default()
                };
                let rt = gfx.d2d.CreateWicBitmapRenderTarget(&bitmap, &props)?;
                let (done, total) = (4_300_000u64, 6_815_744u64);
                let meta = if fraction.is_some() {
                    (flow::progress(done, total, t), flow::speed(2_411_725.0, t))
                } else {
                    Default::default()
                };
                let view = View {
                    t,
                    screen,
                    location: "C:\\Users\\Mehmet\\AppData\\Local\\Cubby",
                    fraction,
                    meta,
                    phase: 0.55,
                    hover: None,
                    pressed: None,
                    cubby_closed: closed,
                };
                rt.BeginDraw();
                gfx.draw(&rt, &view)?;
                rt.EndDraw(None, None)?;

                let path = dir.join(format!("{lang}-{name}.png"));
                let stream = wic.CreateStream()?;
                stream.InitializeFromFilename(
                    &windows::core::HSTRING::from(path.as_os_str()),
                    GENERIC_WRITE.0,
                )?;
                let enc = wic.CreateEncoder(&GUID_ContainerFormatPng, std::ptr::null())?;
                enc.Initialize(&stream, WICBitmapEncoderNoCache)?;
                let mut frame = None;
                enc.CreateNewFrame(&mut frame, std::ptr::null_mut())?;
                let frame = frame.ok_or_else(windows::core::Error::empty)?;
                frame.Initialize(None)?;
                frame.SetSize(pw, ph)?;
                let mut fmt = GUID_WICPixelFormat32bppPBGRA;
                frame.SetPixelFormat(&mut fmt)?;
                frame.WriteSource(&bitmap, std::ptr::null())?;
                frame.Commit()?;
                enc.Commit()?;
            }
        }
    }
    Ok(())
}
