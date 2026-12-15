//! Windows Güvenlik Duvarı: internete açılan dünyanın portuna gelen TCP izni.
//!
//! Modem portu açsa da (UPnP) Windows gelen bağlantıyı engelleyebilir; özellikle ağ "Ortak"
//! olarak işaretliyse ya da java'nın ilk izin penceresi kapatıldıysa. Kural porta göredir
//! (`Cubby-TCP-<port>`), java'nın yolundan bağımsız; eklemek yönetici izni ister (bir kez UAC).
//! Kural internetten kapatınca silinmez: modemdeki eşleme kalkınca port dışarıdan zaten kapalı,
//! her açıp kapatmada UAC sormak gereksiz olurdu.

/// Kuralın adı; boşluksuz, tırnak gerekmez.
pub fn rule_name(port: u16) -> String {
    format!("Cubby-TCP-{port}")
}

/// Kuralı ekleyen `netsh` argümanları.
pub fn add_args(port: u16) -> String {
    format!(
        "advfirewall firewall add rule name={} dir=in action=allow protocol=TCP localport={port} profile=any",
        rule_name(port)
    )
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FirewallError {
    /// Kullanıcı yönetici izni penceresini kapattı.
    Denied,
    /// netsh çalışmadı ya da kural yine yok.
    Failed,
}

#[cfg(windows)]
mod imp {
    use super::*;
    use tokio::process::Command;

    /// Kural var mı (yönetici izni gerekmez).
    pub async fn has_rule(port: u16) -> bool {
        let mut cmd = Command::new("netsh");
        cmd.args([
            "advfirewall",
            "firewall",
            "show",
            "rule",
            &format!("name={}", rule_name(port)),
        ]);
        crate::util::hide_console(&mut cmd);
        cmd.output().await.is_ok_and(|o| o.status.success())
    }

    /// Kuralı yönetici izniyle ekler (UAC penceresi). Zaten varsa sormaz.
    pub async fn ensure_rule(port: u16) -> Result<(), FirewallError> {
        if has_rule(port).await {
            return Ok(());
        }
        // 1223: ERROR_CANCELLED (kullanıcı UAC'ı reddetti).
        let script = format!(
            "try {{ $p = Start-Process -FilePath netsh -ArgumentList '{}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode }} catch {{ exit 1223 }}",
            add_args(port)
        );
        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-NonInteractive", "-Command", &script]);
        crate::util::hide_console(&mut cmd);
        let code = cmd
            .status()
            .await
            .map_err(|_| FirewallError::Failed)?
            .code();
        if code == Some(1223) {
            return Err(FirewallError::Denied);
        }
        if has_rule(port).await {
            Ok(())
        } else {
            Err(FirewallError::Failed)
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;
    pub async fn has_rule(_port: u16) -> bool {
        true
    }
    pub async fn ensure_rule(_port: u16) -> Result<(), FirewallError> {
        Ok(())
    }
}

pub use imp::{ensure_rule, has_rule};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rule_is_port_scoped_and_quote_free() {
        assert_eq!(rule_name(25565), "Cubby-TCP-25565");
        let a = add_args(25570);
        assert!(a.contains("name=Cubby-TCP-25570"));
        assert!(a.contains("localport=25570"));
        assert!(a.contains("dir=in") && a.contains("protocol=TCP"));
        assert!(!a.contains('\'') && !a.contains('"'));
    }
}
