//! Cubby Kredisi (CC) ve kozmetikler: bakiye, görevler, alma ve giyme (`credits.me`,
//! `cosmetics.buy`, `cosmetics.equip`; sunucu tarafı `web/lib/credits.ts`).
//!
//! - CC yalnız kazanılır: kupa derecesi, özel rozet, görevler ve arkadaşla doğrulanmış oynama
//!   süresi. Hak edilenler `credits.me` çağrılınca sunucuda yazılır.
//! - Durum değişince arayüze `credits://changed {fresh, state}` gider. `fresh`: son bilinen
//!   defter satırından sonra gelen kazançlar (bildirim için; oynama süresi ve alımlar hariç).
//!   Son bilinen satır `app_data/credits_seen.json`'da: ilk eşitlemede eski kazançlar duyurulmaz.
//! - Yenileme: uygulama sorunca, kupa raporundan sonra ve `friends.list`'teki `creditsAt`
//!   bilinenden farklıysa.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use crate::commands::AppState;
use crate::error::AppResult;
use crate::identity::AccountCache;
use crate::p2p::P2p;

pub const EVENT_CHANGED: &str = "credits://changed";
const SEEN_FILE: &str = "credits_seen.json";
/// Bildirilen kazanç türleri (oynama süresi gün boyu artar, tek tek duyurulmaz). `grant`: etkinlik
/// görevinin ödülü olan eşya (tutarı 0).
const ANNOUNCED: [&str; 4] = ["tier", "special", "quest", "grant"];

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Seen {
    /// Görülen en yeni defter satırı.
    last: u64,
}

pub struct Credits {
    seen_file: PathBuf,
    busy: tokio::sync::Mutex<()>,
}

fn load_seen(path: &Path) -> Option<Seen> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
}

fn has_account(app: &AppHandle) -> bool {
    app.state::<AccountCache>().get().account.is_some()
}

async fn call(app: &AppHandle, action: &str, fields: Value) -> AppResult<Value> {
    let http = app.state::<AppState>().http.clone();
    let p2p = app.state::<Arc<P2p>>().inner().clone();
    crate::identity::call(&http, &p2p, action, fields, None).await
}

/// Durumdaki en yeni defter satırı.
fn last_id(state: &Value) -> u64 {
    state
        .get("recent")
        .and_then(Value::as_array)
        .map(|rows| {
            rows.iter()
                .filter_map(|r| r.get("id").and_then(Value::as_u64))
                .max()
                .unwrap_or(0)
        })
        .unwrap_or(0)
}

/// `before`'dan sonra gelen, duyurulacak kazançlar (eskiden yeniye). İlk eşitlemede (`before`
/// yok) hiçbiri; geçmişe yazılmış (zamanı 0) satırlar da duyurulmaz.
pub fn fresh_rows(before: Option<u64>, state: &Value) -> Vec<Value> {
    let Some(before) = before else {
        return Vec::new();
    };
    let mut rows: Vec<Value> = state
        .get("recent")
        .and_then(Value::as_array)
        .map(|rows| {
            rows.iter()
                .filter(|r| {
                    r.get("id").and_then(Value::as_u64).unwrap_or(0) > before
                        && (r.get("amount").and_then(Value::as_i64).unwrap_or(0) > 0
                            || r.get("reason").and_then(Value::as_str) == Some("grant"))
                        && r.get("at").and_then(Value::as_u64).unwrap_or(0) > 0
                        && r.get("reason")
                            .and_then(Value::as_str)
                            .is_some_and(|x| ANNOUNCED.contains(&x))
                })
                .cloned()
                .collect()
        })
        .unwrap_or_default();
    rows.reverse();
    rows
}

fn on_state(app: &AppHandle, state: &Value) {
    let c = app.state::<Credits>();
    let before = load_seen(&c.seen_file);
    let last = last_id(state).max(before.as_ref().map_or(0, |b| b.last));
    let fresh = fresh_rows(before.as_ref().map(|b| b.last), state);
    if before.as_ref().is_none_or(|b| b.last != last)
        && let Ok(t) = serde_json::to_string(&Seen { last })
    {
        let _ = std::fs::write(&c.seen_file, t);
    }
    // Giyilenler hesabın önbelleğine de yazılır (arayüz olaydan kendisi günceller).
    if let Some(eq) = state
        .get("equipped")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
    {
        let cache = app.state::<AccountCache>();
        let mut view = cache.get();
        if let Some(acc) = view.account.as_mut()
            && acc.equipped != eq
        {
            acc.equipped = eq;
            cache.set(&view);
        }
    }
    let _ = app.emit(EVENT_CHANGED, json!({ "fresh": fresh, "state": state }));
}

async fn refresh(app: &AppHandle) -> AppResult<Value> {
    let c = app.state::<Credits>();
    let _busy = c.busy.lock().await;
    let state = call(app, "credits.me", json!({})).await?;
    on_state(app, &state);
    Ok(state)
}

fn refresh_later(app: &AppHandle) {
    if !has_account(app) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = refresh(&app).await {
            background!("CC durumu alınamadı: {e}");
        }
    });
}

/// Kupa raporu gitti: dereceler ve oynama süresi değişmiş olabilir.
pub fn on_report(app: &AppHandle) {
    refresh_later(app);
}

/// Arkadaş listesindeki `creditsAt` (son defter satırı): bilinenden farklıysa durum çekilir.
pub fn on_friends_at(app: &AppHandle, at: u64) {
    let c = app.state::<Credits>();
    if load_seen(&c.seen_file).is_some_and(|s| s.last == at) {
        return;
    }
    refresh_later(app);
}

pub fn install(app: &AppHandle, app_data: &Path) {
    app.manage(Credits {
        seen_file: app_data.join(SEEN_FILE),
        busy: tokio::sync::Mutex::new(()),
    });
}

// ---- Komutlar ----

/// CC bakiyesi, görevler ve kozmetikler (hesap yoksa null).
#[tauri::command]
pub async fn credits_get(app: AppHandle) -> AppResult<Value> {
    if !has_account(&app) {
        return Ok(Value::Null);
    }
    refresh(&app).await
}

/// Eşyayı alır; yeni durum döner.
#[tauri::command]
pub async fn cosmetics_buy(app: AppHandle, id: String) -> AppResult<Value> {
    let c = app.state::<Credits>();
    let _busy = c.busy.lock().await;
    let state = call(&app, "cosmetics.buy", json!({ "id": id })).await?;
    on_state(&app, &state);
    Ok(state)
}

/// Eşyayı giyer (`id` yoksa o yuva boşalır); yeni durum döner.
#[tauri::command]
pub async fn cosmetics_equip(app: AppHandle, slot: String, id: Option<String>) -> AppResult<Value> {
    let c = app.state::<Credits>();
    let _busy = c.busy.lock().await;
    let state = call(&app, "cosmetics.equip", json!({ "slot": slot, "id": id })).await?;
    on_state(&app, &state);
    Ok(state)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn announces_only_new_earnings_after_first_sync() {
        let state = json!({ "recent": [
            { "id": 9, "amount": 30, "reason": "quest", "ref": "2026-W50:host1", "at": 5 },
            { "id": 8, "amount": -50, "reason": "buy", "ref": "frame.iron", "at": 4 },
            { "id": 7, "amount": 3, "reason": "play", "ref": "2026-12-10", "at": 3 },
            { "id": 6, "amount": 100, "reason": "tier", "ref": "miner:3", "at": 2 },
            { "id": 5, "amount": 50, "reason": "tier", "ref": "miner:2", "at": 0 },
            { "id": 4, "amount": 25, "reason": "tier", "ref": "miner:1", "at": 1 },
        ]});
        assert!(fresh_rows(None, &state).is_empty());
        let refs: Vec<_> = fresh_rows(Some(4), &state)
            .iter()
            .map(|r| r["ref"].as_str().unwrap().to_string())
            .collect();
        assert_eq!(refs, ["miner:3", "2026-W50:host1"]);
        assert!(fresh_rows(Some(9), &state).is_empty());
        assert_eq!(last_id(&state), 9);
    }

    #[test]
    fn announces_event_rewards_with_zero_amount() {
        let state = json!({ "recent": [
            { "id": 3, "amount": 0, "reason": "grant", "ref": "cape.snow", "at": 5 },
            { "id": 2, "amount": 0, "reason": "test", "ref": "x", "at": 4 },
        ]});
        let refs: Vec<_> = fresh_rows(Some(1), &state)
            .iter()
            .map(|r| r["ref"].as_str().unwrap().to_string())
            .collect();
        assert_eq!(refs, ["cape.snow"]);
    }
}
