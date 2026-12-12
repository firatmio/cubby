//! Cubby kurulumunun iki aşaması için ortak kod: uçlar ve açık anahtar, yanıt denetimi, imza
//! doğrulama (`core`), indirip doğrulayarak kilitli dosyaya yazma (`fetch`). Kurulum ve kaldırma
//! pencereleri için ortak arayüz: ekran tarifi (`scene`), çizim ve pencere (`ui`).

pub mod core;
#[cfg(windows)]
pub mod fetch;
pub mod scene;
#[cfg(windows)]
pub mod ui;
