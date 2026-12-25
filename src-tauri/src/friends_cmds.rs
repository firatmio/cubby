//! Arkadaşların arayüz komutları (`friends::*` döngüsünün yanında). İstekten sonra liste hemen
//! yeniden alınır, arayüz güncel görünümü döner.

use std::collections::BTreeMap;
use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

use crate::commands::AppState;
use crate::error::{AppError, AppResult};
use crate::friends::{self, FriendsView, Person};
use crate::identity::AccountCache;
use crate::instance;
use crate::p2p::P2p;
use crate::paths;

/// Hangi işte: aynı sunucu kodu işe göre farklı anlatılır.
#[derive(Clone, Copy)]
enum Op {
    Request,
    Answer,
    Invite,
    Other,
}

/// Sunucunun arkadaşlık kodları (`[NOT_FOUND] …`) → okunur metin; kod korunur.
fn explain(op: Op, e: AppError) -> AppError {
    let s = e.to_string();
    let Some(code) = s
        .strip_prefix('[')
        .and_then(|r| r.split_once(']'))
        .map(|(c, _)| c)
    else {
        return e;
    };
    let text = match (code, op) {
        ("NOT_FOUND", Op::Request) => tx!(
            "Bu adla bir Cubby hesabı yok.",
            "There's no Cubby account with that name."
        ),
        ("NOT_FOUND", Op::Invite) => tx!("Arkadaşın bulunamadı.", "Couldn't find your friend."),
        ("NOT_FOUND", _) => tx!("Bu istek artık yok.", "This request is gone."),
        ("SELF", _) => tx!(
            "Kendine istek gönderemezsin.",
            "You can't send a request to yourself."
        ),
        ("ALREADY", _) => tx!(
            "Zaten arkadaşsınız ya da isteğin bekliyor.",
            "You're already friends, or your request is waiting."
        ),
        ("TOO_MANY", _) => tx!(
            "Arkadaş ya da bekleyen istek sınırına ulaştın.",
            "You've reached the limit for friends or pending requests."
        ),
        ("FORBIDDEN", _) => tx!(
            "Bu dünyanın davet kodu artık senin değil. Davet panelinden yeni kod al.",
            "This world's invite code isn't yours anymore. Get a new code from the invite panel."
        ),
        ("NOT_FRIEND", _) => tx!(
            "Yalnız arkadaşlarını davet edebilirsin.",
            "You can only invite your friends."
        ),
        _ => return e,
    };
    AppError::msg(format!("[{code}] {text}"))
}

async fn call(app: &AppHandle, op: Op, action: &str, fields: Value) -> AppResult<Value> {
    let http = app.state::<AppState>().http.clone();
    let p2p = app.state::<Arc<P2p>>().inner().clone();
    crate::identity::call(&http, &p2p, action, fields, None)
        .await
        .map_err(|e| explain(op, e))
}

/// `refresh`: sunucudan şimdi al (yoksa döngünün son aldığı).
#[tauri::command]
pub async fn friends_view(app: AppHandle, refresh: bool) -> AppResult<FriendsView> {
    if refresh {
        return friends::poll(&app).await;
    }
    Ok(app.state::<friends::Friends>().view())
}

/// `@ad` ile istek. Karşı taraf zaten istemişse arkadaş olunur: `accepted`, yoksa `sent`.
#[tauri::command]
pub async fn friend_request(app: AppHandle, handle: String) -> AppResult<String> {
    let handle = handle.trim().trim_start_matches('@').to_lowercase();
    let v = call(
        &app,
        Op::Request,
        "friends.request",
        json!({ "handle": handle }),
    )
    .await?;
    let _ = friends::poll(&app).await;
    Ok(v["status"].as_str().unwrap_or("sent").to_string())
}

async fn answer(app: &AppHandle, action: &str, account: String) -> AppResult<FriendsView> {
    call(app, Op::Answer, action, json!({ "account": account })).await?;
    friends::poll(app).await
}

#[tauri::command]
pub async fn friend_accept(app: AppHandle, account: String) -> AppResult<FriendsView> {
    answer(&app, "friends.accept", account).await
}

#[tauri::command]
pub async fn friend_decline(app: AppHandle, account: String) -> AppResult<FriendsView> {
    answer(&app, "friends.decline", account).await
}

/// Gönderdiğin isteği geri al.
#[tauri::command]
pub async fn friend_cancel(app: AppHandle, account: String) -> AppResult<FriendsView> {
    answer(&app, "friends.cancel", account).await
}

#[tauri::command]
pub async fn friend_remove(app: AppHandle, account: String) -> AppResult<FriendsView> {
    answer(&app, "friends.remove", account).await
}

/// Arkadaşı dünyana çağırır: dünyanın kısa koduyla (yoksa önce alınır, davet panelindeki gibi).
#[tauri::command]
pub async fn friend_invite(app: AppHandle, account: String, instance_id: String) -> AppResult<()> {
    let mut short = crate::invite_live::current_short(&instance::get(&app, &instance_id)?);
    if short.is_none() {
        crate::join_cmds::invite_for(&app, &instance_id, false).await?;
        short = crate::invite_live::current_short(&instance::get(&app, &instance_id)?);
    }
    let Some(short) = short else {
        return Err(AppError::msg(format!(
            "[OFFLINE] {}",
            tx!(
                "Dünyanın davet kodu alınamadı. İnternet bağlantını kontrol edip tekrar dene.",
                "Couldn't get the world's invite code. Check your connection and try again."
            )
        )));
    };
    call(
        &app,
        Op::Invite,
        "friends.invite",
        json!({ "to": account, "code": short.code, "owner": short.owner }),
    )
    .await?;
    Ok(())
}

/// Gelen daveti kapatır.
#[tauri::command]
pub async fn friend_dismiss(app: AppHandle, id: String) -> AppResult<FriendsView> {
    call(&app, Op::Other, "friends.dismiss", json!({ "id": id })).await?;
    friends::poll(&app).await
}

/// Dünyalarına davetle girmiş cihazlar, en son girenler önce (en çok 100).
fn seen_devices(app: &AppHandle) -> Vec<String> {
    let mut last: BTreeMap<String, u64> = BTreeMap::new();
    for inst in instance::list(app) {
        let Ok(dir) = paths::instance_dir(app, &inst.id) else {
            continue;
        };
        let ids = crate::players_guard::load(&dir.join(crate::sessions::META_DIR));
        for (device, seen) in ids.seen {
            let d = device.to_ascii_lowercase();
            if d.len() != 64 || !d.bytes().all(|b| b.is_ascii_hexdigit()) {
                continue;
            }
            let e = last.entry(d).or_insert(0);
            *e = (*e).max(seen.last);
        }
    }
    let mut devices: Vec<(String, u64)> = last.into_iter().collect();
    devices.sort_by_key(|d| std::cmp::Reverse(d.1));
    devices.into_iter().take(100).map(|(d, _)| d).collect()
}

/// "Dünyana gelenler": dünyalarına girmiş, hesabı olan ve henüz arkadaşın olmayanlar.
#[tauri::command]
pub async fn friend_suggestions(app: AppHandle) -> AppResult<Vec<Person>> {
    let devices = seen_devices(&app);
    if devices.is_empty() {
        return Ok(Vec::new());
    }
    let v = call(
        &app,
        Op::Other,
        "friends.suggest",
        json!({ "devices": devices }),
    )
    .await?;
    Ok(serde_json::from_value(v["suggestions"].clone()).unwrap_or_default())
}

/// Paylaşılabilir arkadaş bağlantısı: `<web>/u/ad/add`. `/@ad` değil: Discord `@ad` kısmını etiket sanıp bağlantıyı bozuyor.
#[tauri::command]
pub fn friends_link(app: AppHandle) -> AppResult<String> {
    let account = app.state::<AccountCache>().get().account.ok_or_else(|| {
        AppError::msg(format!(
            "[NO_ACCOUNT] {}",
            tx!(
                "Bu bilgisayar bir hesaba bağlı değil.",
                "This computer isn't linked to an account."
            )
        ))
    })?;
    Ok(format!(
        "{}/u/{}/add",
        crate::short_invite::web(),
        account.handle
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explains_friend_codes_by_operation() {
        crate::i18n::set_lang(crate::i18n::Lang::En);
        let raw = || AppError::msg("[NOT_FOUND] The Cubby server refused the request (404).");
        assert_eq!(
            explain(Op::Request, raw()).to_string(),
            "[NOT_FOUND] There's no Cubby account with that name."
        );
        assert_eq!(
            explain(Op::Answer, raw()).to_string(),
            "[NOT_FOUND] This request is gone."
        );
        // Bilinmeyen ve kodsuz hatalar olduğu gibi kalır.
        let other = AppError::msg("[RATE_LIMITED] Too many attempts.");
        assert_eq!(
            explain(Op::Request, other).to_string(),
            "[RATE_LIMITED] Too many attempts."
        );
        assert_eq!(explain(Op::Other, AppError::msg("x")).to_string(), "x");
    }
}
