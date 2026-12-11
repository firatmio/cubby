//! 1. aşama: `CubbySetup.exe`, sitedeki sabit dosya.
//!
//! Windows SmartScreen'in itibarı bu dosyada birikir; dosya değişirse sıfırlanır. Bu yüzden olabildiğince
//! sade: arayüzlü kurulum programını (`CubbySetupUI.exe`, 2. aşama) sitenin `/api/setup-ui` ucundan
//! öğrenir, Cubby'nin GitHub sürümlerinden indirir, güncelleyicinin açık anahtarıyla doğrular ve
//! çalıştırır. Kurulumla ilgili her karar 2. aşamada; o, imzalı olduğu sürece istenildiği kadar değişir.
//!
//! Hızlı bağlantıda hiç pencere görünmez. İndirme 1,5 sn'yi geçerse Windows'un sade ilerleme penceresi,
//! hata olursa da hata penceresi açılır.

#![cfg_attr(not(test), windows_subsystem = "windows")]

fn main() {
    #[cfg(windows)]
    win::run();
}

#[cfg(windows)]
mod win {
    use cubby_setup::core::{self, Texts};
    use cubby_setup::fetch::{self, Fail, Fetched, Progress, Target};
    use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{HWND, LPARAM, S_FALSE, S_OK, WPARAM};
    use windows_sys::Win32::Globalization::GetUserDefaultUILanguage;
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::Controls::*;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{IDCANCEL, SW_SHOWNORMAL, SendMessageW};
    use windows_sys::core::{HRESULT, PCWSTR};

    const RETRY: i32 = 100;
    /// Bu süreden kısa süren indirmelerde pencere hiç açılmaz.
    const QUIET: Duration = Duration::from_millis(1500);

    struct State {
        progress: Progress,
        finished: AtomicBool,
        result: Mutex<Option<Result<Fetched, Fail>>>,
        texts: &'static Texts,
        shown: AtomicU8,
        marquee: AtomicBool,
    }

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(Some(0)).collect()
    }

    unsafe extern "system" fn progress_cb(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        _: LPARAM,
        data: isize,
    ) -> HRESULT {
        let st = unsafe { &*(data as *const State) };
        let send = |m: TASKDIALOG_MESSAGES, w: usize, l: isize| unsafe {
            SendMessageW(hwnd, m as u32, w, l)
        };
        match msg as TASKDIALOG_NOTIFICATIONS {
            TDN_CREATED => {
                send(TDM_SET_PROGRESS_BAR_MARQUEE, 1, 0);
                st.marquee.store(true, Ordering::Relaxed);
            }
            TDN_TIMER => {
                if st.finished.load(Ordering::Relaxed) {
                    send(TDM_CLICK_BUTTON, IDCANCEL as usize, 0);
                    return S_OK;
                }
                let stage = st.progress.stage.load(Ordering::Relaxed);
                if stage != st.shown.swap(stage, Ordering::Relaxed) {
                    let t = st.texts;
                    let text = wide(match stage {
                        fetch::STAGE_ASK => t.asking,
                        fetch::STAGE_DOWNLOAD => t.downloading,
                        _ => t.verifying,
                    });
                    send(
                        TDM_SET_ELEMENT_TEXT,
                        TDE_MAIN_INSTRUCTION as usize,
                        text.as_ptr() as isize,
                    );
                }
                let total = st.progress.total.load(Ordering::Relaxed);
                let show_bar = stage == fetch::STAGE_DOWNLOAD && total > 0;
                if show_bar == st.marquee.load(Ordering::Relaxed) {
                    st.marquee.store(!show_bar, Ordering::Relaxed);
                    send(TDM_SET_MARQUEE_PROGRESS_BAR, (!show_bar) as usize, 0);
                    send(TDM_SET_PROGRESS_BAR_MARQUEE, (!show_bar) as usize, 0);
                }
                if show_bar {
                    let pct = (st.progress.done.load(Ordering::Relaxed) * 100 / total).min(100);
                    send(TDM_SET_PROGRESS_BAR_POS, pct as usize, 0);
                }
            }
            TDN_BUTTON_CLICKED
                if wparam as i32 == IDCANCEL && !st.finished.load(Ordering::Relaxed) =>
            {
                st.progress.cancel.store(true, Ordering::Relaxed);
            }
            _ => {}
        }
        S_OK
    }

    unsafe extern "system" fn error_cb(
        _: HWND,
        msg: u32,
        _: WPARAM,
        _: LPARAM,
        _: isize,
    ) -> HRESULT {
        if msg as TASKDIALOG_NOTIFICATIONS == TDN_HYPERLINK_CLICKED {
            open(core::FULL_URL, None);
            return S_FALSE;
        }
        S_OK
    }

    fn open(target: &str, args: Option<&str>) -> bool {
        let verb = wide("open");
        let file = wide(target);
        let params = args.map(wide);
        let p = params.as_ref().map_or(std::ptr::null(), |p| p.as_ptr());
        let r = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                verb.as_ptr(),
                file.as_ptr(),
                p,
                std::ptr::null(),
                SW_SHOWNORMAL,
            )
        };
        r as isize > 32
    }

    fn base_config(title: &[u16]) -> TASKDIALOGCONFIG {
        let mut c: TASKDIALOGCONFIG = unsafe { std::mem::zeroed() };
        c.cbSize = std::mem::size_of::<TASKDIALOGCONFIG>() as u32;
        c.hInstance = unsafe { GetModuleHandleW(std::ptr::null()) };
        c.pszWindowTitle = title.as_ptr();
        c.cxWidth = 260;
        c
    }

    /// İndirir; 1,5 sn'de bitmezse ilerleme penceresi açılır.
    fn download(texts: &'static Texts) -> Result<Fetched, Fail> {
        let st = Arc::new(State {
            progress: Progress::default(),
            finished: AtomicBool::new(false),
            result: Mutex::new(None),
            texts,
            shown: AtomicU8::new(fetch::STAGE_ASK),
            marquee: AtomicBool::new(false),
        });
        let worker = {
            let st = st.clone();
            std::thread::spawn(move || {
                let r = fetch::fetch(&Target::setup_ui(), &st.progress);
                *st.result.lock().unwrap() = Some(r);
                st.finished.store(true, Ordering::Relaxed);
            })
        };
        let start = Instant::now();
        while start.elapsed() < QUIET && !st.finished.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(25));
        }
        if !st.finished.load(Ordering::Relaxed) {
            let title = wide(texts.title);
            let heading = wide(texts.asking);
            let mut c = base_config(&title);
            c.dwFlags = TDF_SHOW_MARQUEE_PROGRESS_BAR
                | TDF_CALLBACK_TIMER
                | TDF_ALLOW_DIALOG_CANCELLATION
                | TDF_POSITION_RELATIVE_TO_WINDOW;
            c.dwCommonButtons = TDCBF_CANCEL_BUTTON;
            c.Anonymous1.pszMainIcon = 1 as PCWSTR; // uygulamanın simgesi (installer.rc)
            c.pszMainInstruction = heading.as_ptr();
            c.pfCallback = Some(progress_cb);
            c.lpCallbackData = Arc::as_ptr(&st) as isize;
            unsafe {
                TaskDialogIndirect(
                    &c,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                )
            };
            if !st.finished.load(Ordering::Relaxed) {
                st.progress.cancel.store(true, Ordering::Relaxed);
            }
        }
        let _ = worker.join();
        st.result
            .lock()
            .unwrap()
            .take()
            .unwrap_or(Err(Fail::Cancelled))
    }

    /// Hata penceresi; "Tekrar dene"ye basılırsa true.
    fn error(texts: &'static Texts, fail: Fail) -> bool {
        let title = wide(texts.title);
        let text = wide(match fail {
            Fail::Offline => texts.offline,
            Fail::Server => texts.server,
            Fail::Signature => texts.bad_signature,
            Fail::Launch | Fail::Cancelled => texts.launch_failed,
        });
        let footer = wide(texts.full_link);
        let retry = wide(texts.retry);
        let buttons = [TASKDIALOG_BUTTON {
            nButtonID: RETRY,
            pszButtonText: retry.as_ptr(),
        }];
        let mut c = base_config(&title);
        c.dwFlags = TDF_ENABLE_HYPERLINKS | TDF_ALLOW_DIALOG_CANCELLATION;
        c.dwCommonButtons = TDCBF_CLOSE_BUTTON;
        c.Anonymous1.pszMainIcon = TD_ERROR_ICON;
        c.pszMainInstruction = text.as_ptr();
        c.pszFooter = footer.as_ptr();
        c.cButtons = 1;
        c.pButtons = buttons.as_ptr();
        c.nDefaultButton = RETRY;
        c.pfCallback = Some(error_cb);
        let mut pressed = 0i32;
        unsafe { TaskDialogIndirect(&c, &mut pressed, std::ptr::null_mut(), std::ptr::null_mut()) };
        pressed == RETRY
    }

    pub fn run() {
        let texts = core::texts(unsafe { GetUserDefaultUILanguage() });
        loop {
            match download(texts) {
                Ok(f) => {
                    // 2. aşama açılınca bu program kapanır; dosya o çalışırken kilitli kalır.
                    let ok = open(&f.path.to_string_lossy(), Some("--from-setup"));
                    drop(f);
                    if ok || !error(texts, Fail::Launch) {
                        return;
                    }
                }
                Err(Fail::Cancelled) => return,
                Err(fail) => {
                    if !error(texts, fail) {
                        return;
                    }
                }
            }
        }
    }
}
