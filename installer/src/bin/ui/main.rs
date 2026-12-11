//! 2. aşama: `CubbySetupUI.exe`, Cubby'nin kendi arayüzüyle kurulum.
//!
//! İlk aşama (`CubbySetup.exe`) bu programı indirip imzasını doğrulayarak çalıştırır. Bu program Cubby'nin
//! son sürümünü indirir, aynı anahtarla doğrular, NSIS kurulumunu sessizce (`/S`) çalıştırır ve sonunda
//! Cubby'yi açar. Sitedeki dosya bu değil; bu yüzden istenildiği kadar değişebilir, SmartScreen itibarı
//! etkilenmez.

#![cfg_attr(not(test), windows_subsystem = "windows")]

mod flow;

#[cfg(windows)]
mod draw;
#[cfg(windows)]
mod sys;
#[cfg(windows)]
mod window;

fn main() {
    #[cfg(windows)]
    {
        #[cfg(debug_assertions)]
        {
            let args: Vec<String> = std::env::args().collect();
            if let Some(i) = args.iter().position(|a| a == "--render-screens") {
                let dir = args.get(i + 1).map(String::as_str).unwrap_or(".");
                if let Err(e) = window::render_screens(std::path::Path::new(dir)) {
                    eprintln!("{e:?}");
                    std::process::exit(1);
                }
                return;
            }
        }
        window::run();
    }
}
