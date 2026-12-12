//! Kurulum ve kaldırma pencerelerinin ortak, saf kısmı: bir ekranı tarif eden `Scene` ve parçaları.
//! Çizim (`ui::draw`) bunu olduğu gibi çizer; ekranların hangi parçaları göstereceğini her programın kendi
//! akışı (`flow.rs`) belirler. Pencere ve Windows yok; bu yüzden her yerde derlenir ve test edilir.

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Icon {
    Logo,
    Check,
    Error,
    Wait,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Primary,
    Ghost,
    /// Geri alınamayan iş (kaldırma): kırmızı.
    Danger,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Button {
    pub label: &'static str,
    pub kind: Kind,
    pub enabled: bool,
}

impl Button {
    pub const fn new(label: &'static str, kind: Kind, enabled: bool) -> Self {
        Button {
            label,
            kind,
            enabled,
        }
    }
}

/// İlerleme çubuğu.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Bar {
    /// Oran (0..1).
    Fraction(f32),
    /// Süresi bilinmeyen iş: çubukta bir parça akar.
    Indeterminate,
}

/// Onay kutusu.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Check {
    pub label: &'static str,
    pub checked: bool,
}

/// Bir karede çizilecek ekran.
#[derive(Clone, PartialEq, Debug)]
pub struct Scene {
    /// Başlık çubuğundaki ad.
    pub app: &'static str,
    pub icon: Icon,
    pub title: &'static str,
    pub text: Option<&'static str>,
    /// Metin uyarı (kırmızı) olarak çizilir.
    pub text_danger: bool,
    pub check: Option<Check>,
    pub bar: Option<Bar>,
    /// Çubuğun altında solda ve sağda (ör. "4,1 / 6,5 MB", "2,3 MB/sn").
    pub meta: (String, String),
    /// Sağ alttaki düğme.
    pub primary: Option<Button>,
    /// Ana düğmenin solundaki ikinci düğme (ör. "Vazgeç").
    pub secondary: Option<Button>,
    /// Sol alttaki bağlantı (varsa bilgi yazısının yerine).
    pub link: Option<&'static str>,
    /// Sol alttaki soluk bilgi yazısı (sığmazsa üç noktayla kısalır).
    pub info: Option<String>,
    /// × açık mı (iş yarıda kesilirse bozulacaksa kapalı).
    pub closable: bool,
}

impl Scene {
    pub fn new(app: &'static str, icon: Icon, title: &'static str) -> Self {
        Scene {
            app,
            icon,
            title,
            text: None,
            text_danger: false,
            check: None,
            bar: None,
            meta: Default::default(),
            primary: None,
            secondary: None,
            link: None,
            info: None,
            closable: true,
        }
    }
}

/// Windows arayüz dili Türkçe mi (`GetUserDefaultUILanguage`).
pub fn is_turkish(lang_id: u16) -> bool {
    lang_id & 0x3ff == 0x1f
}

/// Kayıt defterindeki `InstallLocation` tırnaklı yazılıyor: `"C:\...\Cubby"`.
pub fn install_location(raw: &str) -> String {
    raw.trim()
        .trim_matches('"')
        .trim_end_matches('\\')
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn location_from_registry() {
        assert_eq!(
            install_location("\"C:\\Users\\Mehmet\\AppData\\Local\\Cubby\""),
            "C:\\Users\\Mehmet\\AppData\\Local\\Cubby"
        );
        assert_eq!(install_location("C:\\Cubby\\ "), "C:\\Cubby");
    }

    #[test]
    fn language() {
        assert!(is_turkish(0x041f));
        assert!(!is_turkish(0x0409));
        assert!(!is_turkish(0x0407));
    }
}
