//! Windows'tan okunanlar ve başlatılanlar: dil, kurulum yeri, açık Cubby, programı çalıştırıp bekleme.

use std::path::{Path, PathBuf};
use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::Globalization::GetUserDefaultUILanguage;
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_SZ, RegGetValueW};
use windows::Win32::System::Threading::{GetExitCodeProcess, INFINITE, WaitForSingleObject};
use windows::Win32::UI::Shell::{
    SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW, ShellExecuteW,
};
use windows::Win32::UI::WindowsAndMessaging::{SW_HIDE, SW_SHOWNORMAL};
use windows::core::{HSTRING, PCWSTR, w};

const UNINSTALL: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Cubby");

pub fn language() -> u16 {
    unsafe { GetUserDefaultUILanguage() }
}

fn reg(value: PCWSTR) -> Option<String> {
    let mut buf = [0u16; 1024];
    let mut size = (buf.len() * 2) as u32;
    let r = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            UNINSTALL,
            value,
            RRF_RT_REG_SZ,
            None,
            Some(buf.as_mut_ptr().cast()),
            Some(&mut size),
        )
    };
    if r.is_err() {
        return None;
    }
    let n = (size as usize / 2).saturating_sub(1);
    Some(String::from_utf16_lossy(&buf[..n]))
}

/// Cubby kuruluysa yeri, değilse NSIS'in varsayılanı (`%LOCALAPPDATA%\Cubby`).
pub fn location() -> String {
    if let Some(l) = reg(w!("InstallLocation"))
        .map(|r| crate::scene::install_location(&r))
        .filter(|l| !l.is_empty())
    {
        return l;
    }
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_default();
    base.join("Cubby").to_string_lossy().into_owned()
}

/// Kurulu Cubby'nin exe'si.
pub fn cubby_exe() -> Option<PathBuf> {
    let dir = reg(w!("InstallLocation")).map(|r| crate::scene::install_location(&r))?;
    let name = reg(w!("MainBinaryName")).unwrap_or_else(|| "Cubby.exe".into());
    let path = Path::new(&dir).join(name);
    path.is_file().then_some(path)
}

/// `Cubby.exe` çalışıyor mu? (NSIS sessiz kipte onu zorla kapatırdı.)
pub fn cubby_running() -> bool {
    let Ok(snap) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else {
        return false;
    };
    let mut e = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut found = false;
    let mut ok = unsafe { Process32FirstW(snap, &mut e) }.is_ok();
    while ok {
        let n = e
            .szExeFile
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(e.szExeFile.len());
        if String::from_utf16_lossy(&e.szExeFile[..n]).eq_ignore_ascii_case("Cubby.exe") {
            found = true;
            break;
        }
        ok = unsafe { Process32NextW(snap, &mut e) }.is_ok();
    }
    let _ = unsafe { CloseHandle(snap) };
    found
}

/// Dosyayı ya da adresi kabuğa açtırır.
pub fn open(target: &str) -> bool {
    let r = unsafe {
        ShellExecuteW(
            None::<HWND>,
            w!("open"),
            &HSTRING::from(target),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    r.0 as isize > 32
}

/// Programı pencere göstermeden çalıştırır (sessiz kurulum; konsol penceresi de açılmaz), bitmesini
/// bekler, çıkış kodunu döndürür.
pub fn run_hidden(path: &Path, args: &str) -> Option<u32> {
    run_wait(path, args, false)
}

/// Programı çalıştırır, bitmesini bekler, çıkış kodunu döndürür. `show`: penceresi görünsün mü.
pub fn run_wait(path: &Path, args: &str, show: bool) -> Option<u32> {
    let file = HSTRING::from(path.as_os_str());
    let params = HSTRING::from(args);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC,
        lpVerb: w!("open"),
        lpFile: PCWSTR(file.as_ptr()),
        lpParameters: PCWSTR(params.as_ptr()),
        nShow: if show { SW_SHOWNORMAL.0 } else { SW_HIDE.0 },
        ..Default::default()
    };
    unsafe { ShellExecuteExW(&mut info) }.ok()?;
    if info.hProcess.is_invalid() {
        return None;
    }
    let mut code = 0u32;
    unsafe {
        WaitForSingleObject(info.hProcess, INFINITE);
        let ok = GetExitCodeProcess(info.hProcess, &mut code).is_ok();
        let _ = CloseHandle(info.hProcess);
        ok.then_some(code)
    }
}

/// Programı normal pencereyle başlatır, beklemez.
pub fn launch(path: &Path, args: &str) -> bool {
    let r = unsafe {
        ShellExecuteW(
            None::<HWND>,
            w!("open"),
            &HSTRING::from(path.as_os_str()),
            &HSTRING::from(args),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    r.0 as isize > 32
}

/// Bu program kapandıktan birkaç saniye sonra `path`'i siler (geçici kopyanın kendini silmesi için;
/// yeniden başlatmada silme kayıt defterine yazmayı ister, o da yönetici izni gerektirir). Konsol
/// penceresi açılmaz.
pub fn delete_after_exit(path: &Path) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    // Yol tırnak içinde; tırnak yol adında olamaz.
    let p = path.to_string_lossy();
    if p.contains('"') {
        return;
    }
    let script = format!("/d /s /c \"ping -n 4 127.0.0.1 >nul & del /f /q \"{p}\"\"");
    let _ = std::process::Command::new("cmd.exe")
        .raw_arg(script)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}
