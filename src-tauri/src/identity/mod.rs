//! Cubby hesabı: profil (`@ad`, görünen ad, avatar) ve hesaba bağlı cihazlar. Hesap cihazın iroh
//! anahtarına bağlıdır; giriş diye bir adım yok, her istek o anahtarla imzalanır (`crate::signed`).
//! Sunucu tarafı `web/api/account.ts`, `web/lib/account-api.ts`.
//!
//! Son görünüm `app_data/account.json`'da önbellekte durur: çevrimdışıyken de ad ve avatar görünsün.

pub mod skin;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::{AppError, AppResult};
use crate::p2p::P2p;
use crate::short_invite::{TIMEOUT, web};

const FILE: &str = "account.json";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub handle: String,
    pub display_name: String,
    /// `preset:<n>` ya da `skin`.
    pub avatar: String,
    pub avatar_version: u32,
    pub profile_public: bool,
    pub created_at: u64,
    /// Web girişi var mı (yoksa "Hesaba çevir" görünür).
    pub has_login: bool,
    /// Seçilen profil kapağı: profilde gösterilen bir dünyanın kısa kodu; yoksa otomatik.
    #[serde(default)]
    pub profile_cover: Option<String>,
    /// Giyilen kozmetikler (`frame`, `color`, `title` → eşya kimliği).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub equipped: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub key: String,
    pub label: String,
    pub added_at: u64,
    pub last_seen: u64,
    /// Bu cihaz.
    #[serde(rename = "self")]
    pub this: bool,
}

/// Arayüze giden görünüm.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    pub account: Option<Account>,
    #[serde(default)]
    pub devices: Vec<Device>,
    /// Sunucuya ulaşılamadı; gösterilen önbellekten.
    #[serde(default, skip_deserializing)]
    pub offline: bool,
    /// Bu cihazdan silinmiş, 30 gün içinde geri getirilebilir hesap (önbelleğe alınmaz).
    #[serde(default, skip_deserializing, skip_serializing_if = "Option::is_none")]
    pub restorable: Option<Restorable>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Restorable {
    pub handle: String,
    pub display_name: String,
    /// saniye
    pub deleted_at: u64,
}

/// Önbellek (`account.json`).
pub struct AccountCache {
    file: PathBuf,
    inner: Mutex<AccountView>,
}

impl AccountCache {
    pub fn load(app_data: &Path) -> Self {
        let file = app_data.join(FILE);
        let inner = std::fs::read(&file)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        Self {
            file,
            inner: Mutex::new(inner),
        }
    }

    pub fn get(&self) -> AccountView {
        self.inner.lock().unwrap().clone()
    }

    /// Yalnız hesap değiştiyse (cihaz listesi ayrıca gelmediyse eskisi kalır).
    pub fn set(&self, v: &AccountView) {
        let mut cur = self.inner.lock().unwrap();
        *cur = v.clone();
        cur.offline = false;
        if let Ok(b) = serde_json::to_vec_pretty(&*cur) {
            let _ = std::fs::write(&self.file, b);
        }
    }
}

/// Sunucunun hata adı → kullanıcıya giden metin (`[KOD] metin`, arayüz kodu ayırır).
fn refusal(code: &str, status: u16) -> AppError {
    let text = match code {
        "handle_taken" => tx!("Bu ad alınmış.", "That name is taken."),
        "handle_reserved" => tx!("Bu ad kullanılamaz.", "That name can't be used."),
        "bad_handle" => tx!(
            "Ad 3–20 karakter olmalı; harf, rakam, _ ve . kullanılabilir.",
            "Names are 3–20 characters: letters, numbers, _ and ."
        ),
        "device_has_account" => tx!(
            "Bu bilgisayar zaten bir hesaba bağlı.",
            "This computer is already linked to an account."
        ),
        "no_account" => tx!(
            "Bu bilgisayar bir hesaba bağlı değil.",
            "This computer isn't linked to an account."
        ),
        "bad_code" => tx!(
            "Kod bulunamadı ya da süresi doldu. Diğer bilgisayarda yeni kod al.",
            "Code not found or expired. Get a new code on the other computer."
        ),
        "too_many" => tx!(
            "Hesaba en çok 10 cihaz bağlanabilir. Önce birini kaldır.",
            "An account can have up to 10 devices. Remove one first."
        ),
        "last_device" => tx!(
            "Bu, hesabın tek cihazı. Kaldırmak yerine hesabı silebilirsin.",
            "This is the account's only device. You can delete the account instead."
        ),
        "bad_skin" => tx!(
            "Skin 64×64 (ya da 64×32) bir PNG olmalı, en çok 16 KB.",
            "The skin must be a 64×64 (or 64×32) PNG, at most 16 KB."
        ),
        "no_skin" => tx!("Önce bir skin yükle.", "Upload a skin first."),
        "poor" => tx!("Yeterli CC'n yok.", "You don't have enough CC."),
        "locked" => tx!(
            "Bunu açmak için önce koşulunu sağla.",
            "Meet its requirement first to unlock this."
        ),
        "owned" => tx!("Bu zaten sende.", "You already have this."),
        "unknown" => tx!(
            "Cubby sunucusu bu eşyayı henüz tanımıyor. Biraz sonra tekrar dene.",
            "The Cubby server doesn't know this item yet. Try again in a bit."
        ),
        "closed" => tx!("Bunun satış süresi bitti.", "This is no longer on sale."),
        "rate_limited" => tx!(
            "Çok fazla deneme oldu. Biraz sonra tekrar dene.",
            "Too many attempts. Try again in a bit."
        ),
        "stale" => tx!(
            "Bilgisayarın saati yanlış görünüyor. Saati düzeltip tekrar dene.",
            "Your computer's clock looks wrong. Fix it and try again."
        ),
        _ => tx!(
            "Cubby sunucusu isteği geri çevirdi ({status}).",
            "The Cubby server refused the request ({status})."
        ),
    };
    AppError::msg(format!("[{}] {text}", code.to_uppercase()))
}

fn unreachable(e: reqwest::Error) -> AppError {
    AppError::msg(format!(
        "[OFFLINE] {}",
        tx!(
            "Cubby sunucusuna ulaşılamadı: {e}",
            "Couldn't reach the Cubby server: {e}"
        )
    ))
}

/// İmzalı hesap isteği; `extra` imzanın dışında gövdeye eklenir (skin PNG'si, imzada özeti var).
pub async fn call(
    http: &reqwest::Client,
    p2p: &P2p,
    action: &str,
    fields: Value,
    extra: Option<(&str, Value)>,
) -> AppResult<Value> {
    let mut body = crate::signed::envelope(p2p, action, &fields);
    if let (Some((k, v)), Some(obj)) = (extra, body.as_object_mut()) {
        obj.insert(k.to_string(), v);
    }
    let resp = http
        .post(format!("{}/api/account", web()))
        .json(&body)
        .timeout(TIMEOUT)
        .send()
        .await
        .map_err(unreachable)?;
    let status = resp.status();
    let bytes = resp.bytes().await.map_err(unreachable)?;
    let v: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    if status.is_success() {
        return Ok(v);
    }
    match v["error"].as_str() {
        Some(code) if !code.is_empty() => Err(refusal(code, status.as_u16())),
        // Gerekçesiz ret (sunucuda hesap uçları yok, sunucu hatası): ulaşılamamış sayılır, önbellek
        // gösterilir.
        _ => Err(AppError::msg(format!(
            "[OFFLINE] {}",
            tx!(
                "Cubby sunucusu şu an hesap isteklerini karşılamıyor ({status}).",
                "The Cubby server isn't handling account requests right now ({status})."
            )
        ))),
    }
}

/// `{account, devices}` yanıtı görünüme; yalnız `{account}` geldiyse cihazlar `prev`'den kalır.
pub fn view_of(v: &Value, prev: &AccountView) -> AppResult<AccountView> {
    let account: Option<Account> = serde_json::from_value(v["account"].clone())?;
    let devices = match v.get("devices") {
        Some(d) => serde_json::from_value(d.clone())?,
        None if account.is_some() => prev.devices.clone(),
        None => Vec::new(),
    };
    let restorable = match v.get("restorable") {
        Some(r) if account.is_none() && !r.is_null() => serde_json::from_value(r.clone()).ok(),
        _ => None,
    };
    Ok(AccountView {
        account,
        devices,
        offline: false,
        restorable,
    })
}

/// Ad uygun mu (yazarken).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HandleCheck {
    pub available: bool,
    pub handle: Option<String>,
    pub reason: Option<String>,
}

pub fn handle_check_of(v: &Value) -> HandleCheck {
    HandleCheck {
        available: v["available"].as_bool().unwrap_or(false),
        handle: v["handle"].as_str().map(String::from),
        reason: v["reason"].as_str().map(String::from),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn view_offers_restore_only_without_account() {
        let r = json!({ "handle": "firat", "displayName": "Fırat", "deletedAt": 7 });
        let v = view_of(
            &json!({ "account": null, "restorable": r }),
            &AccountView::default(),
        )
        .unwrap();
        assert_eq!(v.restorable.unwrap().handle, "firat");
        let v = view_of(&json!({ "account": null }), &AccountView::default()).unwrap();
        assert!(v.restorable.is_none());
        // Önbelleğe yazılan görünümden geri okunmaz (bayat teklif kalmasın).
        let cached = AccountView {
            restorable: Some(Restorable {
                handle: "x".into(),
                display_name: "X".into(),
                deleted_at: 1,
            }),
            ..AccountView::default()
        };
        let back: AccountView =
            serde_json::from_str(&serde_json::to_string(&cached).unwrap()).unwrap();
        assert!(back.restorable.is_none());
    }

    #[test]
    fn view_keeps_devices_when_only_account_comes() {
        let prev = AccountView {
            account: None,
            devices: vec![Device {
                key: "a".into(),
                label: "PC".into(),
                added_at: 1,
                last_seen: 2,
                this: true,
            }],
            offline: false,
            restorable: None,
        };
        let acc = json!({ "id": "x", "handle": "firat", "displayName": "F", "avatar": "preset:0",
            "avatarVersion": 0, "profilePublic": false, "createdAt": 5, "hasLogin": false });
        let v = view_of(&json!({ "account": acc }), &prev).unwrap();
        assert_eq!(v.account.unwrap().handle, "firat");
        assert_eq!(v.devices.len(), 1);
        let gone = view_of(&json!({ "account": null }), &prev).unwrap();
        assert!(gone.account.is_none() && gone.devices.is_empty());
        let full = view_of(
            &json!({ "account": acc, "devices": [{ "key": "b", "label": "L", "addedAt": 1, "lastSeen": 1, "self": false }] }),
            &prev,
        )
        .unwrap();
        assert_eq!(full.devices[0].key, "b");
        assert!(!full.devices[0].this);
    }

    #[test]
    fn refusal_has_code() {
        crate::i18n::set_lang(crate::i18n::Lang::En);
        let e = refusal("handle_taken", 409).to_string();
        assert_eq!(e, "[HANDLE_TAKEN] That name is taken.");
    }

    async fn go(http: &reqwest::Client, p: &P2p, action: &str, fields: Value) -> AppResult<Value> {
        call(http, p, action, fields, None).await
    }

    /// Gerçek sunucuya karşı (ör. `vercel dev`): `CUBBY_JOIN_WEB=http://localhost:3007 cargo test live_account -- --ignored`.
    #[tokio::test]
    #[ignore]
    async fn live_account() {
        let bind = || async {
            let dir = std::env::temp_dir().join(format!("cubby-acct-{}", crate::signed::nonce()));
            std::fs::create_dir_all(&dir).unwrap();
            P2p::bind(&dir).await.unwrap()
        };
        let (a, b) = (bind().await, bind().await);
        let http = reqwest::Client::new();
        assert!(go(&http, &a, "account.me", json!({})).await.unwrap()["account"].is_null());
        let handle = format!("t{}", &a.id()[..8]);
        let created = go(
            &http,
            &a,
            "account.create",
            json!({ "handle": handle, "name": "Test", "avatar": "preset:1", "label": "Masaüstü" }),
        )
        .await
        .unwrap();
        assert_eq!(created["account"]["handle"], handle);
        // Premium addan skin: yüklenir, /avatar/<hesap>/<sürüm> aynı baytları verir.
        let png = skin::from_premium_name(&http, "jeb_").await.unwrap();
        let (b64, hash) = skin::prepare(&png).unwrap();
        let up = call(
            &http,
            &a,
            "account.skin",
            json!({ "sha256": hash, "source": "mojang" }),
            Some(("png", Value::String(b64))),
        )
        .await
        .unwrap();
        assert_eq!(up["account"]["avatar"], "skin");
        let id = up["account"]["id"].as_str().unwrap();
        let served = http
            .get(format!("{}/avatar/{id}/1", web()))
            .send()
            .await
            .unwrap();
        assert_eq!(served.headers()["content-type"], "image/png");
        assert_eq!(served.bytes().await.unwrap().to_vec(), png);

        let taken = go(&http, &b, "handle.check", json!({ "handle": handle }))
            .await
            .unwrap();
        assert_eq!(taken["available"], false);

        // İkinci cihaz: kod alır, birinci onaylar.
        let code = go(&http, &b, "pair.start", json!({ "label": "Masaüstü" }))
            .await
            .unwrap()["code"]
            .as_str()
            .unwrap()
            .to_string();
        assert_eq!(
            go(&http, &b, "pair.status", json!({})).await.unwrap()["status"],
            "pending"
        );
        let approved = go(&http, &a, "pair.approve", json!({ "code": code }))
            .await
            .unwrap();
        assert_eq!(approved["added"], "Masaüstü 2");
        let done = go(&http, &b, "pair.status", json!({})).await.unwrap();
        assert_eq!(done["status"], "done");
        let view = view_of(&done, &AccountView::default()).unwrap();
        assert_eq!(view.account.unwrap().handle, handle);
        assert_eq!(view.devices.len(), 2);
        assert!(view.devices.iter().any(|d| d.this && d.key == b.id()));

        // Webe bağlama: kod alınır, bekler; webdeki "uygulamayla gir"in yanlış kodu reddedilir.
        let link = go(&http, &a, "link.start", json!({ "label": "Masaüstü" }))
            .await
            .unwrap();
        assert_eq!(link["code"].as_str().unwrap().len(), 6);
        assert_eq!(
            go(&http, &a, "link.status", json!({})).await.unwrap()["status"],
            "pending"
        );
        let web_bad = go(&http, &a, "weblogin.approve", json!({ "code": "ZZZZZZ" }))
            .await
            .unwrap_err();
        assert!(web_bad.to_string().starts_with("[BAD_CODE]"));

        // Yanlış kod, ikinci cihaz kendini çıkarır, son cihaz çıkarılamaz, hesap silinir.
        let bad = go(&http, &a, "pair.approve", json!({ "code": "ZZZZZZ" }))
            .await
            .unwrap_err();
        assert!(bad.to_string().starts_with("[BAD_CODE]"));
        let gone = go(
            &http,
            &b,
            "account.device.remove",
            json!({ "target": b.id() }),
        )
        .await
        .unwrap();
        assert!(gone["account"].is_null());
        let last = go(
            &http,
            &a,
            "account.device.remove",
            json!({ "target": a.id() }),
        )
        .await
        .unwrap_err();
        assert!(last.to_string().starts_with("[LAST_DEVICE]"));
        go(&http, &a, "account.delete", json!({})).await.unwrap();
        assert!(go(&http, &a, "account.me", json!({})).await.unwrap()["account"].is_null());
    }
}
