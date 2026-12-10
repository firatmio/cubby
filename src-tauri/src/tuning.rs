//! Sunucu ayarlarına Cubby'nin bir kez yaptığı dokunuşlar: var olan dünyalar yeni varsayılanları
//! ilk açılışta alır, sonra kullanıcının seçimine bir daha karışılmaz.

use std::path::Path;

use crate::error::AppResult;
use crate::properties::Properties;

/// Dünyanın meta klasöründe: bu sürümün dokunuşları yapıldı.
const MARK: &str = "tuned-1";

/// Yeni ve var olan dünyalarda aynı varsayılanlar.
///
/// `sync-chunk-writes=false`: Minecraft'ın varsayılanında otomatik kayıt diske yazılana kadar
/// bekler; Windows'ta bu oyunda kısa takılmalar demek. Bedeli: elektrik ani kesilirse son birkaç
/// saniyelik değişiklik kaybolabilir.
pub fn set_defaults(props: &mut Properties) {
    props.set("sync-chunk-writes", "false");
}

/// Açılıştan önce: bu dünyada daha önce yapılmadıysa varsayılanları uygular. Kullanıcı sonradan
/// Tüm ayarlar'dan değiştirirse işaret durduğu için ona dokunulmaz.
pub fn apply_once(meta: &Path, server_dir: &Path) -> AppResult<()> {
    let mark = meta.join(MARK);
    if mark.exists() {
        return Ok(());
    }
    let mut props = Properties::load(server_dir)?;
    // Yalnız Minecraft'ın varsayılanı (ya da hiç yazılmamışsa); başka bir seçim olduğu gibi kalır.
    if props.get_bool("sync-chunk-writes").unwrap_or(true) {
        set_defaults(&mut props);
        props.save(server_dir)?;
    }
    std::fs::create_dir_all(meta)?;
    std::fs::write(&mark, b"")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dirs(name: &str) -> (std::path::PathBuf, std::path::PathBuf) {
        let root = std::env::temp_dir().join(format!("cubby-tuning-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (meta, server) = (root.join("meta"), root.join("server"));
        std::fs::create_dir_all(&server).unwrap();
        (meta, server)
    }

    fn value(server: &Path) -> Option<String> {
        Properties::load(server).unwrap().get("sync-chunk-writes").map(str::to_string)
    }

    #[test]
    fn default_true_becomes_false_once() {
        let (meta, server) = dirs("true");
        std::fs::write(server.join("server.properties"), "motd=x\nsync-chunk-writes=true\n").unwrap();
        apply_once(&meta, &server).unwrap();
        assert_eq!(value(&server).as_deref(), Some("false"));
        // Kullanıcı geri açarsa ikinci açılışta dokunulmaz.
        std::fs::write(server.join("server.properties"), "motd=x\nsync-chunk-writes=true\n").unwrap();
        apply_once(&meta, &server).unwrap();
        assert_eq!(value(&server).as_deref(), Some("true"));
    }

    #[test]
    fn missing_file_gets_default() {
        let (meta, server) = dirs("missing");
        apply_once(&meta, &server).unwrap();
        assert_eq!(value(&server).as_deref(), Some("false"));
        assert!(meta.join(MARK).exists());
    }
}
