//! Deneme için sahte NSIS kaldırıcısı: argümanlarını `FAKE_LOG`'a yazar, kendi klasöründeki Cubby
//! dosyalarını siler, `FAKE_CODE` (varsayılan 0) ile çıkar. Gerçek Cubby'ye dokunmadan
//! `CubbyUninstall.exe`'yi uçtan uca denemek için.

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(log) = std::env::var_os("FAKE_LOG") {
        let _ = std::fs::write(log, args.join(" "));
    }
    let code: i32 = std::env::var("FAKE_CODE")
        .ok()
        .and_then(|c| c.parse().ok())
        .unwrap_or(0);
    if code == 0
        && let Some(dir) = std::env::current_exe()
            .ok()
            .and_then(|e| e.parent().map(|p| p.to_path_buf()))
    {
        for f in ["Cubby.exe", "CubbyUninstall.exe"] {
            let _ = std::fs::remove_file(dir.join(f));
        }
    }
    std::process::exit(code);
}
