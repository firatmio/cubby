//! Avatar için skin: dosyadan ya da premium bir Minecraft adından (o anki skin kopyalanır, sonra
//! değişmez). Sunucu aynı kuralı denetler (`web/lib/png.ts`).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::error::{AppError, AppResult};

pub const MAX_BYTES: usize = 16 * 1024;

/// PNG, 64×64 ya da 64×32, en çok 16 KB.
pub fn is_skin_png(b: &[u8]) -> bool {
    const SIG: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    if b.len() < 33 || b.len() > MAX_BYTES || b[..8] != SIG || &b[12..16] != b"IHDR" {
        return false;
    }
    let w = u32::from_be_bytes([b[16], b[17], b[18], b[19]]);
    let h = u32::from_be_bytes([b[20], b[21], b[22], b[23]]);
    w == 64 && (h == 64 || h == 32)
}

fn bad_skin() -> AppError {
    AppError::msg(format!(
        "[BAD_SKIN] {}",
        tx!(
            "Skin 64×64 (ya da 64×32) bir PNG olmalı, en çok 16 KB.",
            "The skin must be a 64×64 (or 64×32) PNG, at most 16 KB."
        )
    ))
}

/// Yüklemeye hazır: base64 ve SHA-256 (hex).
pub fn prepare(png: &[u8]) -> AppResult<(String, String)> {
    if !is_skin_png(png) {
        return Err(bad_skin());
    }
    Ok((STANDARD.encode(png), hex::encode(Sha256::digest(png))))
}

#[derive(Deserialize)]
struct SessionProfile {
    properties: Vec<Property>,
}

#[derive(Deserialize)]
struct Property {
    name: String,
    value: String,
}

#[derive(Deserialize)]
struct Textures {
    textures: TextureSet,
}

#[derive(Deserialize)]
struct TextureSet {
    #[serde(rename = "SKIN")]
    skin: Option<Texture>,
}

#[derive(Deserialize)]
struct Texture {
    url: String,
}

/// Premium adın şu anki skin'i (PNG baytları).
pub async fn from_premium_name(http: &reqwest::Client, name: &str) -> AppResult<Vec<u8>> {
    let profile = crate::players::lookup_premium(http, name).await?;
    let id = profile.uuid.replace('-', "");
    let session: SessionProfile = http
        .get(format!(
            "https://sessionserver.mojang.com/session/minecraft/profile/{id}"
        ))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let textures = session
        .properties
        .iter()
        .find(|p| p.name == "textures")
        .and_then(|p| STANDARD.decode(&p.value).ok())
        .and_then(|b| serde_json::from_slice::<Textures>(&b).ok());
    let Some(url) = textures.and_then(|t| t.textures.skin).map(|s| s.url) else {
        return Err(AppError::msg(format!(
            "[NO_SKIN] {}",
            tx!(
                "\"{name}\" hesabının özel bir skin'i yok.",
                "\"{name}\" doesn't have a custom skin."
            )
        )));
    };
    // Mojang yalnız kendi doku sunucusundan adres verir; başka adrese gidilmez.
    let url = url.replace("http://", "https://");
    if !url.starts_with("https://textures.minecraft.net/") {
        return Err(bad_skin());
    }
    let bytes = http
        .get(url)
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;
    if !is_skin_png(&bytes) {
        return Err(bad_skin());
    }
    Ok(bytes.to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(w: u32, h: u32) -> Vec<u8> {
        let mut b = vec![0u8; 100];
        b[..16].copy_from_slice(&[
            0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, b'I', b'H', b'D', b'R',
        ]);
        b[16..20].copy_from_slice(&w.to_be_bytes());
        b[20..24].copy_from_slice(&h.to_be_bytes());
        b
    }

    #[test]
    fn skin_rules() {
        assert!(is_skin_png(&png(64, 64)));
        assert!(is_skin_png(&png(64, 32)));
        assert!(!is_skin_png(&png(128, 128)));
        assert!(!is_skin_png(b"not a png at all, definitely not one"));
        let (b64, hash) = prepare(&png(64, 64)).unwrap();
        assert!(!b64.is_empty());
        assert_eq!(hash.len(), 64);
    }

    #[tokio::test]
    #[ignore]
    async fn live_premium_skin() {
        let b = from_premium_name(&reqwest::Client::new(), "jeb_")
            .await
            .unwrap();
        assert!(is_skin_png(&b));
    }
}
