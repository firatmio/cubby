//! Cubby kurulumunun iki aşaması için ortak kod: uçlar ve açık anahtar, yanıt denetimi, imza
//! doğrulama (`core`), indirip doğrulayarak kilitli dosyaya yazma (`fetch`).

pub mod core;
#[cfg(windows)]
pub mod fetch;
