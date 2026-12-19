//! Cubby hesabının arayüz komutları (`profile_*`; `account_*` Microsoft girişine ait).

use std::sync::Arc;

use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager, State};

use crate::commands::AppState;
use crate::error::{AppError, AppResult};
use crate::identity::{self, AccountCache, AccountView, HandleCheck, skin};
use crate::p2p::P2p;
use crate::settings::SettingsStore;

async fn call(
    app: &AppHandle,
    action: &str,
    fields: Value,
    extra: Option<(&str, Value)>,
) -> AppResult<Value> {
    let http = app.state::<AppState>().http.clone();
    let p2p = app.state::<Arc<P2p>>().inner().clone();
    identity::call(&http, &p2p, action, fields, extra).await
}

/// Yanıtı görünüme çevirip önbelleğe yazar.
fn store(app: &AppHandle, v: &Value) -> AppResult<AccountView> {
    let cache = app.state::<AccountCache>();
    let view = identity::view_of(v, &cache.get())?;
    cache.set(&view);
    Ok(view)
}

/// İlk açılış ekranı için: hesap, oyundaki ad (önerilen ad için) ve ekran görüldü mü.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileState {
    #[serde(flatten)]
    pub view: AccountView,
    pub player_name: Option<String>,
    pub prompt_seen: bool,
    /// İlk kullanım tanıtımı görüldü.
    pub tour_seen: bool,
    /// Cubby sunucusunun adresi (yüklenen skin `…/avatar/<hesap>/<sürüm>`'den, hesap sayfası `…/account`).
    pub web: String,
}

/// `refresh`: sunucudan tazele (ulaşılamazsa önbellek, `offline` işaretli). Yoksa yalnız önbellek.
#[tauri::command]
pub async fn profile_view(app: AppHandle, refresh: bool) -> AppResult<ProfileState> {
    let mut view = app.state::<AccountCache>().get();
    if refresh {
        match call(&app, "account.me", json!({}), None).await {
            Ok(v) => view = store(&app, &v)?,
            Err(e) if e.to_string().starts_with("[OFFLINE]") => view.offline = true,
            Err(e) => return Err(e),
        }
    }
    let settings = app.state::<SettingsStore>().get();
    Ok(ProfileState {
        view,
        player_name: crate::invite_live::player_name(&app),
        prompt_seen: settings.account_prompt_seen,
        tour_seen: settings.tour_seen,
        web: crate::short_invite::web(),
    })
}

/// İlk açılış ekranı bir kez gösterilir.
#[tauri::command]
pub fn profile_prompt_seen(settings: State<'_, SettingsStore>) -> AppResult<()> {
    let mut s = settings.get();
    if !s.account_prompt_seen {
        s.account_prompt_seen = true;
        settings.set(s)?;
    }
    Ok(())
}

/// İlk kullanım tanıtımı bir kez kendiliğinden açılır.
#[tauri::command]
pub fn tour_seen(settings: State<'_, SettingsStore>) -> AppResult<()> {
    let mut s = settings.get();
    if !s.tour_seen {
        s.tour_seen = true;
        settings.set(s)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn handle_check(app: AppHandle, handle: String) -> AppResult<HandleCheck> {
    let v = call(&app, "handle.check", json!({ "handle": handle }), None).await?;
    Ok(identity::handle_check_of(&v))
}

#[tauri::command]
pub async fn profile_create(
    app: AppHandle,
    handle: String,
    name: String,
    avatar: String,
    label: String,
) -> AppResult<AccountView> {
    let v = call(
        &app,
        "account.create",
        json!({ "handle": handle, "name": name, "avatar": avatar, "label": label }),
        None,
    )
    .await?;
    let view = store(&app, &v)?;
    // Kısa kodu olan dünyalar yeni hesaba bağlansın.
    crate::invite_live::spawn_meta_all(&app);
    Ok(view)
}

#[tauri::command]
pub async fn profile_update(
    app: AppHandle,
    handle: Option<String>,
    name: Option<String>,
    avatar: Option<String>,
    public: Option<bool>,
    cover: Option<String>,
) -> AppResult<AccountView> {
    let mut fields = serde_json::Map::new();
    if let Some(h) = handle {
        fields.insert("handle".into(), h.into());
    }
    if let Some(n) = name {
        fields.insert("name".into(), n.into());
    }
    if let Some(a) = avatar {
        fields.insert("avatar".into(), a.into());
    }
    if let Some(p) = public {
        fields.insert("public".into(), p.into());
    }
    // "" otomatiğe döndürür.
    if let Some(c) = cover {
        fields.insert("cover".into(), c.into());
    }
    let v = call(&app, "account.update", Value::Object(fields), None).await?;
    store(&app, &v)
}

async fn upload_skin(app: &AppHandle, png: &[u8], source: &str) -> AppResult<AccountView> {
    let (b64, hash) = skin::prepare(png)?;
    let v = call(
        app,
        "account.skin",
        json!({ "sha256": hash, "source": source }),
        Some(("png", Value::String(b64))),
    )
    .await?;
    store(app, &v)
}

/// Hesap açılmadan önce önizleme: dosyadaki ya da premium addaki skin, `data:` adresi olarak.
/// Kurala uymayan dosya ve bulunamayan ad burada hata verir.
#[tauri::command]
pub async fn skin_preview(
    app: AppHandle,
    path: Option<String>,
    name: Option<String>,
) -> AppResult<String> {
    use base64::Engine;
    let png = match (path, name) {
        (Some(p), _) => tokio::fs::read(&p).await?,
        (None, Some(n)) => {
            let http = app.state::<AppState>().http.clone();
            skin::from_premium_name(&http, n.trim()).await?
        }
        (None, None) => return Err(crate::error::AppError::msg("path or name")),
    };
    skin::prepare(&png)?;
    Ok(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&png)
    ))
}

/// Seçilen PNG dosyası avatar olur.
#[tauri::command]
pub async fn profile_skin_file(app: AppHandle, path: String) -> AppResult<AccountView> {
    let png = tokio::fs::read(&path).await?;
    upload_skin(&app, &png, "upload").await
}

/// Premium bir adın şu anki skin'i avatar olur.
#[tauri::command]
pub async fn profile_skin_premium(app: AppHandle, name: String) -> AppResult<AccountView> {
    let http = app.state::<AppState>().http.clone();
    let png = skin::from_premium_name(&http, name.trim()).await?;
    upload_skin(&app, &png, "mojang").await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairStart {
    pub code: String,
    pub expires_in: u64,
}

/// Hesapsız bu cihaz için eşleme kodu (hesaplı cihazda girilir).
#[tauri::command]
pub async fn pair_start(app: AppHandle, label: String) -> AppResult<PairStart> {
    let v = call(&app, "pair.start", json!({ "label": label }), None).await?;
    Ok(PairStart {
        code: v["code"].as_str().unwrap_or_default().to_string(),
        expires_in: v["expiresIn"].as_u64().unwrap_or(600),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairStatus {
    /// `pending`, `done` ya da `expired`.
    pub status: String,
    pub view: Option<AccountView>,
}

#[tauri::command]
pub async fn pair_status(app: AppHandle) -> AppResult<PairStatus> {
    let v = call(&app, "pair.status", json!({}), None).await?;
    let status = v["status"].as_str().unwrap_or("expired").to_string();
    let view = if status == "done" {
        // Bu cihaz bir hesaba katıldı: dünyaları ona bağlansın.
        let view = store(&app, &v)?;
        crate::invite_live::spawn_meta_all(&app);
        Some(view)
    } else {
        None
    };
    Ok(PairStatus { status, view })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairApproved {
    pub view: AccountView,
    /// Eklenen cihazın adı.
    pub added: String,
}

/// Diğer cihazın kodu girilir; o cihaz bu hesaba eklenir.
#[tauri::command]
pub async fn pair_approve(app: AppHandle, code: String) -> AppResult<PairApproved> {
    let v = call(&app, "pair.approve", json!({ "code": code }), None).await?;
    let view = store(&app, &v)?;
    crate::invite_live::spawn_meta_all(&app);
    Ok(PairApproved {
        view,
        added: v["added"].as_str().unwrap_or_default().to_string(),
    })
}

/// Webe bağlama: tarayıcı `url`'i açar; orada kaydolunur ya da girilir. Cihazda hızlı profil varsa
/// girilen yöntem o profile eklenir ("Hesaba çevir").
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkStart {
    pub code: String,
    pub expires_in: u64,
    pub url: String,
}

#[tauri::command]
pub async fn link_start(app: AppHandle, label: String) -> AppResult<LinkStart> {
    let v = call(&app, "link.start", json!({ "label": label }), None).await?;
    let code = v["code"].as_str().unwrap_or_default().to_string();
    Ok(LinkStart {
        url: format!("{}/link/{code}", crate::short_invite::web()),
        code,
        expires_in: v["expiresIn"].as_u64().unwrap_or(600),
    })
}

/// Bağlandı mı (`pair_status` ile aynı biçim).
#[tauri::command]
pub async fn link_status(app: AppHandle) -> AppResult<PairStatus> {
    let v = call(&app, "link.status", json!({}), None).await?;
    let status = v["status"].as_str().unwrap_or("expired").to_string();
    let view = if status == "done" {
        let view = store(&app, &v)?;
        crate::invite_live::spawn_meta_all(&app);
        Some(view)
    } else {
        None
    };
    Ok(PairStatus { status, view })
}

/// Webdeki "Cubby uygulamasıyla gir" kodu onaylanır; o tarayıcı bu hesapla girer. Hesabın adını döner.
/// Onaydan önce: kodu isteyen tarayıcının yaklaşık yeri ve adı (oltalamaya karşı gösterilir).
#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebLoginFrom {
    pub city: Option<String>,
    pub region: Option<String>,
    pub country: Option<String>,
    #[serde(default)]
    pub agent: String,
    /// Kodun istendiği an (ms).
    pub at: Option<f64>,
}

#[tauri::command]
pub async fn weblogin_peek(app: AppHandle, code: String) -> AppResult<WebLoginFrom> {
    let v = call(&app, "weblogin.peek", json!({ "code": code }), None).await?;
    serde_json::from_value(v).map_err(|e| AppError::msg(e.to_string()))
}

#[tauri::command]
pub async fn weblogin_approve(app: AppHandle, code: String) -> AppResult<String> {
    let v = call(&app, "weblogin.approve", json!({ "code": code }), None).await?;
    Ok(v["handle"].as_str().unwrap_or_default().to_string())
}

#[tauri::command]
pub async fn device_rename(
    app: AppHandle,
    target: String,
    label: String,
) -> AppResult<AccountView> {
    let v = call(
        &app,
        "account.device.rename",
        json!({ "target": target, "label": label }),
        None,
    )
    .await?;
    store(&app, &v)
}

/// Cihazı hesaptan çıkarır (bu cihazsa profil bu bilgisayardan gider).
#[tauri::command]
pub async fn device_remove(app: AppHandle, target: String) -> AppResult<AccountView> {
    let v = call(
        &app,
        "account.device.remove",
        json!({ "target": target }),
        None,
    )
    .await?;
    store(&app, &v)
}

/// Bu cihazdan silinmiş hesap (30 gün içinde) her şeyiyle geri gelir.
#[tauri::command]
pub async fn profile_restore(app: AppHandle) -> AppResult<AccountView> {
    let v = call(&app, "account.restore", json!({}), None).await?;
    let view = store(&app, &v)?;
    crate::invite_live::spawn_meta_all(&app);
    Ok(view)
}

/// Hesap silinir; sunucu 30 gün geri getirilebilir bir kopyasını tutar.
#[tauri::command]
pub async fn profile_delete(app: AppHandle) -> AppResult<AccountView> {
    let v = call(&app, "account.delete", json!({}), None).await?;
    let view = store(&app, &v)?;
    crate::invite_live::spawn_meta_all(&app);
    Ok(view)
}
