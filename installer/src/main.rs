//! Cubby indirici kurulumu (`CubbySetup.exe`).
//!
//! Sitede hep aynı dosya durur, böylece Windows SmartScreen itibarı tek dosyada birikir. Çalışınca
//! sitenin `/api/latest` ucundan son sürümü öğrenir, kurulumu Cubby'nin GitHub sürümlerinden indirir,
//! güncelleyicinin açık anahtarıyla imzasını doğrular ve kurulumu başlatır. Doğrulanmamış dosya asla
//! çalıştırılmaz.
//!
//! Bu dosya değiştikçe itibar sıfırlanır: davranış sabit, ayarlar gömülü (`core.rs`).

#![cfg_attr(not(test), windows_subsystem = "windows")]

mod core;

fn main() {
    #[cfg(windows)]
    win::run();
}

#[cfg(windows)]
mod win {
    use crate::core::{self, Latest, Problem, Texts};
    use std::fs::{File, OpenOptions};
    use std::io::{Read, Write};
    use std::os::windows::fs::OpenOptionsExt;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicBool, AtomicU8, AtomicU64, Ordering};
    use std::sync::{Arc, Mutex};
    use std::time::Duration;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, S_FALSE, S_OK, WPARAM};
    use windows_sys::Win32::Globalization::GetUserDefaultUILanguage;
    use windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ;
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::Controls::*;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{IDCANCEL, SW_SHOWNORMAL, SendMessageW};
    use windows_sys::core::{HRESULT, PCWSTR};

    const RETRY: i32 = 100;
    const STAGE_ASK: u8 = 0;
    const STAGE_DOWNLOAD: u8 = 1;
    const STAGE_VERIFY: u8 = 2;

    #[derive(Debug, Clone, Copy)]
    enum Fail {
        Offline,
        Server,
        Signature,
        Launch,
        Cancelled,
    }

    /// İndirme işçisi ile ilerleme penceresinin ortak durumu.
    struct State {
        stage: AtomicU8,
        done: AtomicU64,
        total: AtomicU64,
        finished: AtomicBool,
        cancel: AtomicBool,
        result: Mutex<Option<Result<(PathBuf, File), Fail>>>,
        texts: &'static Texts,
        /// Pencerede gösterilen aşama (değişince metin yenilenir).
        shown: AtomicU8,
        marquee: AtomicBool,
    }

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(Some(0)).collect()
    }

    /// Hata ayıklama derlemesinde yerel bir uçla denenebilir; yayın derlemesinde adresler sabittir.
    fn endpoints() -> (String, String) {
        #[cfg(debug_assertions)]
        if let Ok(e) = std::env::var("CUBBY_SETUP_ENDPOINT") {
            return (
                e,
                std::env::var("CUBBY_SETUP_ALLOW").unwrap_or_else(|_| core::ALLOWED_PREFIX.into()),
            );
        }
        (core::ENDPOINT.into(), core::ALLOWED_PREFIX.into())
    }

    fn net(e: ureq::Error) -> Fail {
        match e {
            ureq::Error::StatusCode(_) => Fail::Server,
            _ => Fail::Offline,
        }
    }

    /// Son sürümü sorar, indirir, doğrular ve kilitli (salt okunur paylaşımlı) bir dosyaya yazar.
    fn work(st: &State) -> Result<(PathBuf, File), Fail> {
        let (endpoint, allowed) = endpoints();
        let config = ureq::Agent::config_builder()
            .timeout_connect(Some(Duration::from_secs(15)))
            .timeout_recv_response(Some(Duration::from_secs(30)))
            .user_agent("CubbySetup/1")
            .build();
        let agent: ureq::Agent = config.into();

        let body = agent
            .get(&endpoint)
            .call()
            .map_err(net)?
            .body_mut()
            .with_config()
            .limit(64 * 1024)
            .read_to_string()
            .map_err(|_| Fail::Offline)?;
        let latest: Latest = core::parse_latest(&body, &allowed).map_err(|_| Fail::Server)?;

        st.stage.store(STAGE_DOWNLOAD, Ordering::Relaxed);
        let mut resp = agent.get(&latest.url).call().map_err(net)?;
        let total = resp
            .headers()
            .get("content-length")
            .and_then(|v| v.to_str().ok()?.parse::<u64>().ok())
            .unwrap_or(latest.size);
        if total > core::MAX_SIZE {
            return Err(Fail::Server);
        }
        st.total.store(total, Ordering::Relaxed);
        let mut reader = resp.body_mut().with_config().limit(core::MAX_SIZE).reader();
        let mut data = Vec::with_capacity(total as usize);
        let mut buf = vec![0u8; 64 * 1024];
        loop {
            if st.cancel.load(Ordering::Relaxed) {
                return Err(Fail::Cancelled);
            }
            let n = reader.read(&mut buf).map_err(|_| Fail::Offline)?;
            if n == 0 {
                break;
            }
            data.extend_from_slice(&buf[..n]);
            st.done.store(data.len() as u64, Ordering::Relaxed);
        }

        st.stage.store(STAGE_VERIFY, Ordering::Relaxed);
        core::verify(&data, &latest.signature, core::PUBKEY).map_err(|p| match p {
            Problem::BadSignature => Fail::Signature,
            Problem::BadResponse => Fail::Server,
        })?;

        // Yaz, sonra başkalarının yazamayacağı şekilde aç ve okunanın doğrulananla aynı olduğunu gör:
        // doğrulama ile çalıştırma arasında dosya değiştirilemez.
        let path = std::env::temp_dir().join(core::file_name(&latest));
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
                return Err(std::io::Error::other("değişti"));
            }
            Ok(locked)
        };
        let locked = write().map_err(|_| {
            let _ = std::fs::remove_file(&path);
            Fail::Launch
        })?;
        Ok((path, locked))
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
                let stage = st.stage.load(Ordering::Relaxed);
                if stage != st.shown.swap(stage, Ordering::Relaxed) {
                    let t = st.texts;
                    let text = wide(match stage {
                        STAGE_ASK => t.asking,
                        STAGE_DOWNLOAD => t.downloading,
                        _ => t.verifying,
                    });
                    send(
                        TDM_SET_ELEMENT_TEXT,
                        TDE_MAIN_INSTRUCTION as usize,
                        text.as_ptr() as isize,
                    );
                }
                let total = st.total.load(Ordering::Relaxed);
                let show_bar = stage == STAGE_DOWNLOAD && total > 0;
                if show_bar == st.marquee.load(Ordering::Relaxed) {
                    st.marquee.store(!show_bar, Ordering::Relaxed);
                    send(TDM_SET_MARQUEE_PROGRESS_BAR, (!show_bar) as usize, 0);
                    send(TDM_SET_PROGRESS_BAR_MARQUEE, (!show_bar) as usize, 0);
                }
                if show_bar {
                    let pct = (st.done.load(Ordering::Relaxed) * 100 / total).min(100);
                    send(TDM_SET_PROGRESS_BAR_POS, pct as usize, 0);
                }
            }
            TDN_BUTTON_CLICKED
                if wparam as i32 == IDCANCEL && !st.finished.load(Ordering::Relaxed) =>
            {
                st.cancel.store(true, Ordering::Relaxed);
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
            open(core::FULL_URL);
            return S_FALSE;
        }
        S_OK
    }

    fn open(target: &str) -> bool {
        let verb = wide("open");
        let file = wide(target);
        let r = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                verb.as_ptr(),
                file.as_ptr(),
                std::ptr::null(),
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

    /// İlerleme penceresi; işçi bitince kapanır ve sonucunu döner.
    fn download(texts: &'static Texts) -> Result<(PathBuf, File), Fail> {
        let st = Arc::new(State {
            stage: AtomicU8::new(STAGE_ASK),
            done: AtomicU64::new(0),
            total: AtomicU64::new(0),
            finished: AtomicBool::new(false),
            cancel: AtomicBool::new(false),
            result: Mutex::new(None),
            texts,
            shown: AtomicU8::new(STAGE_ASK),
            marquee: AtomicBool::new(false),
        });
        let worker = {
            let st = st.clone();
            std::thread::spawn(move || {
                let r = work(&st);
                *st.result.lock().unwrap() = Some(r);
                st.finished.store(true, Ordering::Relaxed);
            })
        };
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
        let hr = unsafe {
            TaskDialogIndirect(
                &c,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        #[cfg(debug_assertions)]
        eprintln!("ilerleme penceresi: {hr:#x}");
        st.cancel
            .store(!st.finished.load(Ordering::Relaxed), Ordering::Relaxed);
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
                Ok((path, locked)) => {
                    // Kurulum kendi ekranıyla açılır; gerekirse yönetici iznini kendisi ister.
                    let ok = open(&path.to_string_lossy());
                    drop(locked);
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
