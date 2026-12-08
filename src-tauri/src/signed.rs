//! Davet sunucusuna imzalı istekler (ortak dünya, hesap): gövde `{payload, sig}`. İmzalanan,
//! `payload` metninin baytlarının kendisi; anahtar cihazın iroh anahtarı (Ed25519). Sunucu tarafı
//! `web/lib/signed.ts`.

use serde_json::{Value, json};

use crate::p2p::P2p;

pub fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// 16 bayt, hex: aynı istek ikinci kez kabul edilmez.
pub fn nonce() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

/// İmzalanacak metin: ortak alanlar (`v`, `action`, `device`, `t`, `nonce`) ve `fields`.
pub fn payload(action: &str, device: &str, t: u64, nonce: &str, fields: &Value) -> String {
    let mut v = json!({ "v": 1, "action": action, "device": device, "t": t, "nonce": nonce });
    if let (Some(obj), Some(extra)) = (v.as_object_mut(), fields.as_object()) {
        obj.extend(extra.clone());
    }
    v.to_string()
}

/// `{payload, sig}` gövdesi.
pub fn envelope(p2p: &P2p, action: &str, fields: &Value) -> Value {
    let text = payload(action, &p2p.id(), now_secs(), &nonce(), fields);
    let sig = hex::encode(p2p.sign(text.as_bytes()));
    json!({ "payload": text, "sig": sig })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn payload_has_common_fields() {
        let p = payload("account.me", "ab", 7, "cd", &json!({ "handle": "x" }));
        let v: Value = serde_json::from_str(&p).unwrap();
        assert_eq!(v["v"], 1);
        assert_eq!(v["action"], "account.me");
        assert_eq!(v["device"], "ab");
        assert_eq!(v["t"], 7);
        assert_eq!(v["nonce"], "cd");
        assert_eq!(v["handle"], "x");
    }
}
