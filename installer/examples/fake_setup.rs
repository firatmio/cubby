//! Uçtan uca deneme için sahte Cubby kurulumu: argümanlarını `%TEMP%\cubby-fake-setup.log`'a yazar,
//! `CUBBY_FAKE_WAIT` saniye (yoksa 3) bekler ve `CUBBY_FAKE_EXIT` (yoksa 0) koduyla çıkar. Hiçbir şey kurmaz.
//! Gerçek NSIS kurulumu gibi penceresiz (konsol açmaz).

#![windows_subsystem = "windows"]

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let log = std::env::temp_dir().join("cubby-fake-setup.log");
    let _ = std::fs::write(log, args.join(" "));
    let wait = std::env::var("CUBBY_FAKE_WAIT")
        .ok()
        .and_then(|c| c.parse().ok())
        .unwrap_or(3);
    std::thread::sleep(std::time::Duration::from_secs(wait));
    let code = std::env::var("CUBBY_FAKE_EXIT")
        .ok()
        .and_then(|c| c.parse().ok())
        .unwrap_or(0);
    std::process::exit(code);
}
