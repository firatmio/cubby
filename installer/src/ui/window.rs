//! Pencere: kendi başlık çubuğu, düğmeler dışında her yerden sürükleme, DPI, zamanlayıcılar. Ne
//! gösterileceğine ve tıklamalara programın kendisi (`App`) karar verir.

use super::draw::{Gfx, H, Hit, Hits, Pointer, W};
use crate::scene::Scene;
use std::cell::RefCell;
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
use windows::core::PCWSTR;

const WM_MOUSELEAVE: u32 = 0x02a3;
/// Durum bırakıldıktan sonra pencereyi kapatmak için.
const WM_DESTROY_LATER: u32 = WM_APP;
/// Programın kendi iletileri bundan başlar (`Handle::post`).
const WM_USER_BASE: u32 = WM_APP + 16;
const TIMER_FRAME: usize = 1;
/// Programın kendi zamanlayıcıları bundan başlar (`Handle::timer`).
const TIMER_USER_BASE: usize = 100;

/// Pencereye başka iş parçacıklarından da ulaşılabilen tutamak.
#[derive(Clone, Copy, Debug)]
pub struct Handle(isize);

impl Handle {
    fn hwnd(self) -> HWND {
        HWND(self.0 as _)
    }

    /// Programın `message(id, w)` yöntemine ileti gönderir (iş parçacığı güvenli).
    pub fn post(self, id: u32, w: usize) {
        let _ = unsafe { PostMessageW(Some(self.hwnd()), WM_USER_BASE + id, WPARAM(w), LPARAM(0)) };
    }

    /// `ms` aralıkla programın `timer(id)` yöntemini çağırır.
    pub fn timer(self, id: usize, ms: u32) {
        unsafe { SetTimer(Some(self.hwnd()), TIMER_USER_BASE + id, ms, None) };
    }

    pub fn kill_timer(self, id: usize) {
        let _ = unsafe { KillTimer(Some(self.hwnd()), TIMER_USER_BASE + id) };
    }

    pub fn invalidate(self) {
        let _ = unsafe { InvalidateRect(Some(self.hwnd()), None, false) };
    }

    /// Pencereyi kapatır (durum bırakıldıktan sonra).
    pub fn destroy(self) {
        let _ = unsafe { PostMessageW(Some(self.hwnd()), WM_DESTROY_LATER, WPARAM(0), LPARAM(0)) };
    }
}

/// Bir olaydan sonra, program durumu bırakıldıktan sonra yapılacak iş (yeni iletiler doğurabilir;
/// durum o sırada ödünç alınmış olmamalı).
pub enum After {
    Nothing,
    Destroy,
    Then(Box<dyn FnOnce(Handle)>),
}

/// Pencerede çalışan program.
pub trait App {
    /// Şu anki ekran.
    fn scene(&self) -> Scene;
    /// Kare kare çizilmeli mi (ilerleme çubuğu).
    fn animated(&self) -> bool {
        false
    }
    /// Kare zamanlayıcısı (animasyon sürerken ~60/sn).
    fn frame(&mut self) {}
    /// Ana, ikinci düğme, bağlantı ya da onay kutusu tıklandı (× için `close`).
    fn hit(&mut self, hit: Hit) -> After;
    /// × ya da Esc: kapanabilir mi? (Kapanacaksa süren işi de durdurur.)
    fn close(&mut self) -> bool;
    fn timer(&mut self, _id: usize) {}
    fn message(&mut self, _id: u32, _w: usize) -> After {
        After::Nothing
    }
    /// Pencere kapandı.
    fn destroyed(&mut self) {}
}

struct Win {
    hwnd: HWND,
    gfx: Gfx,
    rt: Option<ID2D1HwndRenderTarget>,
    dpi: u32,
    hits: Hits,
    hover: Option<Hit>,
    pressed: Option<Hit>,
    tracking: bool,
    framing: bool,
    started: Instant,
    app: Box<dyn App>,
}

thread_local! {
    static WIN: RefCell<Option<Win>> = const { RefCell::new(None) };
}

/// Pencere durumuna erişim; yeniden girişte (durum zaten ödünçteyse) `None`.
fn with<R>(f: impl FnOnce(&mut Win) -> R) -> Option<R> {
    WIN.with(|a| a.try_borrow_mut().ok().and_then(|mut a| a.as_mut().map(f)))
}

fn lo(l: isize) -> i32 {
    (l & 0xffff) as i16 as i32
}

fn hi(l: isize) -> i32 {
    ((l >> 16) & 0xffff) as i16 as i32
}

impl Win {
    fn scale(&self) -> f32 {
        self.dpi as f32 / 96.0
    }

    fn invalidate(&self) {
        let _ = unsafe { InvalidateRect(Some(self.hwnd), None, false) };
    }

    /// Programın durumu değişmiş olabilir: ekran değiştiyse üzerine gelinen yer sıfırlanır, kare
    /// zamanlayıcısı açılır ya da kapanır, yeniden çizilir.
    fn changed(&mut self, before: &'static str) {
        if self.app.scene().title != before {
            self.hover = None;
            self.pressed = None;
        }
        let animated = self.app.animated();
        if animated != self.framing {
            self.framing = animated;
            unsafe {
                if animated {
                    SetTimer(Some(self.hwnd), TIMER_FRAME, 16, None);
                } else {
                    let _ = KillTimer(Some(self.hwnd), TIMER_FRAME);
                }
            }
        }
        self.invalidate();
    }

    /// Programa bir olay iletir ve sonrasını toparlar.
    fn event<R>(&mut self, f: impl FnOnce(&mut dyn App) -> R) -> R {
        let before = self.app.scene().title;
        let r = f(self.app.as_mut());
        self.changed(before);
        r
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
        let scene = self.app.scene();
        let pointer = Pointer {
            hover: self.hover,
            pressed: self.pressed,
            phase: (self.started.elapsed().as_secs_f32() / 1.6).fract(),
        };
        unsafe { rt.BeginDraw() };
        let hits = self.gfx.draw(&rt, &scene, pointer);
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

    fn activate(&mut self, hit: Hit) -> After {
        match hit {
            Hit::Close => self.close(),
            h => self.event(|a| a.hit(h)),
        }
    }

    fn close(&mut self) -> After {
        if self.event(|a| a.close()) {
            After::Destroy
        } else {
            After::Nothing
        }
    }

    fn primary_enabled(&self) -> bool {
        self.app.scene().primary.is_some_and(|b| b.enabled)
    }
}

fn after(hwnd: HWND, a: After) {
    match a {
        After::Nothing => {}
        After::Destroy => {
            let _ = unsafe { DestroyWindow(hwnd) };
        }
        After::Then(f) => f(Handle(hwnd.0 as isize)),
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
                TIMER_FRAME => a.event(|a| a.frame()),
                id if id >= TIMER_USER_BASE => a.event(|a| a.timer(id - TIMER_USER_BASE)),
                _ => {}
            });
            LRESULT(0)
        }
        WM_DESTROY_LATER => {
            let _ = unsafe { DestroyWindow(hwnd) };
            LRESULT(0)
        }
        m if (WM_USER_BASE..0xC000).contains(&m) => {
            let act = with(|a| a.event(|a| a.message(m - WM_USER_BASE, wp.0)));
            after(hwnd, act.unwrap_or(After::Nothing));
            LRESULT(0)
        }
        WM_CLOSE => {
            let act = with(|a| a.close()).unwrap_or(After::Nothing);
            after(hwnd, act);
            LRESULT(0)
        }
        WM_DESTROY => {
            with(|a| a.app.destroyed());
            unsafe { PostQuitMessage(0) };
            LRESULT(0)
        }
        _ => def(),
    }
}

/// Pencereyi açar ve kapanana kadar ileti döngüsünü çalıştırır. `class`: pencere sınıfının adı,
/// `title`: görev çubuğundaki ad; `make` programı pencerenin tutamağıyla kurar.
pub fn run(class: PCWSTR, title: &str, make: impl FnOnce(Handle) -> Box<dyn App>) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let Ok(gfx) = Gfx::new() else { return };
        let Ok(module) = GetModuleHandleW(None) else {
            return;
        };
        let instance: HINSTANCE = module.into();
        let icon = LoadIconW(Some(instance), PCWSTR(1 as _)).unwrap_or_default();
        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            lpfnWndProc: Some(wndproc),
            hInstance: instance,
            hIcon: icon,
            hIconSm: icon,
            hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
            lpszClassName: class,
            ..Default::default()
        };
        RegisterClassExW(&wc);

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
            class,
            &windows::core::HSTRING::from(title),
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

        let app = make(Handle(hwnd.0 as isize));
        let framing = app.animated();
        if framing {
            SetTimer(Some(hwnd), TIMER_FRAME, 16, None);
        }
        WIN.with(|a| {
            *a.borrow_mut() = Some(Win {
                hwnd,
                gfx,
                rt: None,
                dpi,
                hits: Hits::default(),
                hover: None,
                pressed: None,
                tracking: false,
                framing,
                started: Instant::now(),
                app,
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
        WIN.with(|a| a.borrow_mut().take());
    }
}

/// Hata ayıklama: verilen ekranları 2× PNG olarak `dir/<ad>.png` yazar.
#[cfg(debug_assertions)]
pub fn render_scenes(
    dir: &std::path::Path,
    shots: &[(String, Scene)],
) -> windows::core::Result<()> {
    use windows::Win32::Graphics::Imaging::*;
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        std::fs::create_dir_all(dir).map_err(|_| windows::core::Error::empty())?;
        let gfx = Gfx::new()?;
        let wic: IWICImagingFactory =
            CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)?;
        let (pw, ph) = ((W * 2.0) as u32, (H * 2.0) as u32);
        for (name, scene) in shots {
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
            let pointer = Pointer {
                phase: 0.55,
                ..Default::default()
            };
            rt.BeginDraw();
            gfx.draw(&rt, scene, pointer)?;
            rt.EndDraw(None, None)?;

            let path = dir.join(format!("{name}.png"));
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
    Ok(())
}
