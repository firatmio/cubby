//! `CubbyUninstall.exe`: Cubby'nin kendi arayüzüyle kaldırma.
//!
//! Kurulum klasörünün kökünde durur; Windows'un "Uygulamalar" listesi Cubby'yi kaldırırken bunu açar
//! (`src-tauri/windows/hooks.nsh` kayıt defterindeki `UninstallString`'i buna çevirir). Kaldırma işini
//! yine Tauri'nin NSIS kaldırıcısı yapar: arka planda, sessizce (`uninstall.exe /S _?=<klasör>`).
//!
//! Kurulum klasöründen açılınca kendini geçici klasöre kopyalar ve oradan `--dir <klasör>` ile yeniden
//! açılır; yoksa kullanımdaki exe yüzünden klasör silinemezdi.

#![cfg_attr(not(test), windows_subsystem = "windows")]

mod flow;

#[cfg(windows)]
mod app;

fn main() {
    #[cfg(windows)]
    {
        use cubby_setup::ui::{sys, window};
        #[cfg(debug_assertions)]
        let args: Vec<String> = std::env::args().collect();
        #[cfg(debug_assertions)]
        if let Some(i) = args.iter().position(|a| a == "--render-screens") {
            let dir = args.get(i + 1).map(String::as_str).unwrap_or(".");
            if let Err(e) = app::render_screens(std::path::Path::new(dir)) {
                eprintln!("{e:?}");
                std::process::exit(1);
            }
            return;
        }
        let Ok(exe) = std::env::current_exe() else {
            return;
        };
        let exe_dir = exe.parent().map(|p| p.to_path_buf()).unwrap_or_default();
        let cmdline = unsafe { windows::Win32::System::Environment::GetCommandLineW().to_string() }
            .unwrap_or_default();
        let start = flow::start(flow::args_tail(&cmdline), &exe_dir);
        let dir = match start.clone() {
            flow::Start::Forward { dir, args } => {
                let nsis = flow::nsis_uninstaller(&dir);
                let code = sys::run_wait(&nsis, &args, true).unwrap_or(2);
                std::process::exit(code as i32);
            }
            flow::Start::Relaunch { dir } => {
                let temp = std::env::temp_dir().join(flow::temp_copy_name(std::process::id()));
                let copied = std::fs::copy(&exe, &temp).is_ok();
                if copied && sys::launch(&temp, &flow::relaunch_args(&dir)) {
                    return;
                }
                // Kopyalanamadıysa yerinde çalışır: Cubby yine kaldırılır, yalnız klasör kalır.
                dir
            }
            flow::Start::Run { dir } => dir,
        };
        let t = flow::texts(sys::language());
        let temp_copy = matches!(start, flow::Start::Run { .. });
        window::run(windows::core::w!("CubbyUninstall"), t.app, |h| {
            Box::new(app::Uninstall::new(h, t, dir))
        });
        // Geçici kopya: pencere kapandı, program çıkıyor; birkaç saniye sonra kendini sildirir.
        if temp_copy {
            sys::delete_after_exit(&exe);
        }
    }
}
