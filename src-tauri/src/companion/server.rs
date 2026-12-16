//! Eşlikçi modun konuştuğu HTTP kapısı (`127.0.0.1:<rastgele>`).
//!
//! Her istekte: `Authorization: Bearer <anahtar>`, `X-Cubby-Session: <oturum>`, `Host` yerel adres
//! ve `Origin` yok (tarayıcıdaki bir sayfa kapıya ulaşamasın; DNS yeniden bağlama da `Host` ile kesilir).

use axum::Router;
use axum::body::Body;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use serde::Deserialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use super::{Companion, EVENT_OPEN, on_sessions_changed, token_eq};

type R = Result<Response, StatusCode>;

pub async fn serve(app: AppHandle) -> std::io::Result<()> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await?;
    let port = listener.local_addr()?.port();
    app.state::<Companion>()
        .port
        .store(port, std::sync::atomic::Ordering::Relaxed);
    let router = Router::new()
        .route("/v1/hello", post(hello))
        .route("/v1/bye", post(bye))
        .route("/v1/view", get(view))
        .route("/v1/asset/{key}", get(asset))
        .route("/v1/events", get(events))
        .route("/v1/action", post(action))
        .with_state(app);
    axum::serve(listener, router).await
}

fn check(app: &AppHandle, h: &HeaderMap) -> Result<String, StatusCode> {
    authorize(&app.state::<Companion>(), h)
}

/// İsteğin kapıya ait olduğunu denetler; oturum kimliğini döner.
fn authorize(c: &Companion, h: &HeaderMap) -> Result<String, StatusCode> {
    if h.contains_key(header::ORIGIN) {
        return Err(StatusCode::FORBIDDEN);
    }
    let host = h
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let port = c.port();
    if host != format!("127.0.0.1:{port}") && host != format!("localhost:{port}") {
        return Err(StatusCode::FORBIDDEN);
    }
    let auth = h
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .unwrap_or("");
    if !token_eq(auth, c.token()) {
        return Err(StatusCode::UNAUTHORIZED);
    }
    h.get("x-cubby-session")
        .and_then(|v| v.to_str().ok())
        .filter(|s| !s.is_empty() && s.len() <= 64)
        .map(str::to_string)
        .ok_or(StatusCode::BAD_REQUEST)
}

/// Bilinen oturum (Cubby bu oyun klasörüne yazdı); ana menüde de geçerli.
fn known(app: &AppHandle, h: &HeaderMap) -> Result<(super::WorldRef, bool), StatusCode> {
    let session = check(app, h)?;
    app.state::<Companion>()
        .touch(&session)
        .ok_or(StatusCode::FORBIDDEN)
}

/// Oturum bağlı (mod kendini tanıtmış ve adres tutmuş) olmalı.
fn live(app: &AppHandle, h: &HeaderMap) -> Result<super::WorldRef, StatusCode> {
    match known(app, h)? {
        (world, true) => Ok(world),
        _ => Err(StatusCode::FORBIDDEN),
    }
}

fn json_ok(v: Value) -> Response {
    axum::Json(v).into_response()
}

#[derive(Deserialize)]
struct Hello {
    server: String,
    #[serde(default)]
    player: Option<String>,
}

async fn hello(State(app): State<AppHandle>, h: HeaderMap, axum::Json(b): axum::Json<Hello>) -> R {
    let session = check(&app, &h)?;
    let world = app
        .state::<Companion>()
        .hello(&session, &b.server, b.player);
    on_sessions_changed(&app);
    Ok(json_ok(
        json!({ "active": world.is_some(), "world": world }),
    ))
}

async fn bye(State(app): State<AppHandle>, h: HeaderMap) -> R {
    let session = check(&app, &h)?;
    app.state::<Companion>().bye(&session);
    on_sessions_changed(&app);
    Ok(StatusCode::NO_CONTENT.into_response())
}

async fn view(State(app): State<AppHandle>, h: HeaderMap) -> R {
    known(&app, &h)?;
    match app.state::<Companion>().view() {
        Some(v) => Ok(json_ok(v)),
        // Arayüz henüz hazırlamadı: mod biraz sonra yeniden sorar.
        None => Ok(StatusCode::NO_CONTENT.into_response()),
    }
}

async fn asset(State(app): State<AppHandle>, h: HeaderMap, Path(key): Path<String>) -> R {
    known(&app, &h)?;
    let bytes = app
        .state::<Companion>()
        .asset(&key)
        .ok_or(StatusCode::NOT_FOUND)?;
    Response::builder()
        .header(header::CONTENT_TYPE, "image/png")
        .header(header::CACHE_CONTROL, "no-store")
        .body(Body::from(bytes.as_ref().clone()))
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}

#[derive(Deserialize)]
struct Since {
    #[serde(default)]
    since: u64,
}

/// Uzun yoklama: yeni olay varsa hemen, yoksa en çok `POLL_WAIT` bekleyip döner.
async fn events(State(app): State<AppHandle>, h: HeaderMap, Query(q): Query<Since>) -> R {
    known(&app, &h)?;
    let c = app.state::<Companion>();
    let (seq, list) = c.events_since(q.since);
    if !list.is_empty() {
        return Ok(json_ok(json!({ "seq": seq, "events": list })));
    }
    c.wait().await;
    let (seq, list) = c.events_since(q.since);
    Ok(json_ok(json!({ "seq": seq, "events": list })))
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Action {
    /// Arkadaşı bu dünyaya çağır (yalnız kendi dünyanda).
    Invite { friend: String },
    /// Kozmetik giy (`id` yoksa yuva boşalır).
    Equip { slot: String, id: Option<String> },
    /// Cubby penceresini öne getir (isteğe bağlı sekme).
    Open {
        #[serde(default)]
        tab: Option<String>,
    },
    /// Kaynak paketi ara (oyundaki panelin Keşfet'i; bu dünyanın sürümüne uyanlar).
    PackSearch {
        #[serde(default)]
        query: String,
        #[serde(default)]
        offset: u32,
    },
    /// Kaynak paketini oyuncunun bu dünya için kullandığı oyun klasörüne kur.
    PackInstall {
        #[serde(rename = "projectId")]
        project_id: String,
    },
    /// Cubby'nin kurduğu kaynak paketini kaldır (yalnız Cubby'nin kaydındakiler).
    PackRemove { file: String },
}

/// Keşfet'in kullandığı dünya anahtarı: kendi dünyanda kimlik, arkadaşınınkinde `join:<id>`.
fn content_key(world: &super::WorldRef) -> String {
    if world.kind == "joined" {
        format!("join:{}", world.id)
    } else {
        world.id.clone()
    }
}

async fn pack_search(app: &AppHandle, world: &str, query: &str, offset: u32) -> Value {
    let (hits, total) = match crate::content_cmds::game_pack_search(app, world, query, offset).await
    {
        Ok(r) => r,
        Err(e) => return json!({ "ok": false, "error": e.to_string() }),
    };
    let icons = futures_util::future::join_all(hits.iter().map(|(h, _)| async {
        match &h.icon_url {
            Some(url) => super::icon_asset(app, &h.project_id, url).await,
            None => None,
        }
    }))
    .await;
    let list: Vec<Value> = hits
        .into_iter()
        .zip(icons)
        .map(|((h, installed), icon)| {
            json!({
                "projectId": h.project_id,
                "title": h.title,
                "author": h.author,
                "description": h.description,
                "downloads": h.downloads,
                "installed": installed,
                "icon": icon,
            })
        })
        .collect();
    json!({
        "ok": true,
        "hits": list,
        "total": total,
        "nextOffset": offset + crate::modrinth::PAGE,
    })
}

async fn pack_install(app: &AppHandle, world: &str, project_id: String) -> Value {
    let done = crate::content_cmds::content_install(
        app.clone(),
        app.state(),
        app.state(),
        world.to_string(),
        crate::modrinth::ContentKind::ResourcePack,
        project_id.clone(),
    )
    .await;
    if let Err(e) = done {
        return json!({ "ok": false, "error": e.to_string() });
    }
    match crate::content_cmds::game_pack_file(app, world, &project_id).await {
        Ok(Some(file)) => json!({ "ok": true, "file": file }),
        Ok(None) => json!({ "ok": false, "error": "missing" }),
        Err(e) => json!({ "ok": false, "error": e.to_string() }),
    }
}

async fn pack_remove(app: &AppHandle, world: &str, file: String) -> Value {
    match crate::content_cmds::game_pack_is_cubby(app, world, &file).await {
        Ok(true) => {}
        Ok(false) => return json!({ "ok": false, "error": "not_cubby" }),
        Err(e) => return json!({ "ok": false, "error": e.to_string() }),
    }
    let done = crate::content_cmds::content_remove(
        app.clone(),
        app.state(),
        app.state(),
        world.to_string(),
        crate::modrinth::ContentKind::ResourcePack,
        file,
    )
    .await;
    match done {
        Ok(_) => json!({ "ok": true }),
        Err(e) => json!({ "ok": false, "error": e.to_string() }),
    }
}

async fn action(
    State(app): State<AppHandle>,
    h: HeaderMap,
    axum::Json(a): axum::Json<Action>,
) -> R {
    // Cubby'yi açmak ana menüden de olur (dünyaya girmeden); ötekiler yalnız dünyadayken.
    let world = match a {
        Action::Open { .. } => known(&app, &h)?.0,
        _ => live(&app, &h)?,
    };
    let result = match a {
        Action::Invite { friend } => {
            if world.kind != "own" {
                return Ok(json_ok(json!({ "ok": false, "error": "not_owner" })));
            }
            crate::friends_cmds::friend_invite(app.clone(), friend, world.id)
                .await
                .map(|()| Value::Null)
        }
        Action::Equip { slot, id } => crate::credits::cosmetics_equip(app.clone(), slot, id).await,
        Action::Open { tab } => {
            crate::focus_main(&app);
            let _ = app.emit(EVENT_OPEN, json!({ "tab": tab }));
            Ok(Value::Null)
        }
        // Paket işleri kendi yanıtını (sonuçlar, dosya adı) döner.
        Action::PackSearch { query, offset } => {
            return Ok(json_ok(
                pack_search(&app, &content_key(&world), &query, offset).await,
            ));
        }
        Action::PackInstall { project_id } => {
            return Ok(json_ok(
                pack_install(&app, &content_key(&world), project_id).await,
            ));
        }
        Action::PackRemove { file } => {
            return Ok(json_ok(pack_remove(&app, &content_key(&world), file).await));
        }
    };
    Ok(json_ok(match result {
        Ok(_) => json!({ "ok": true }),
        Err(e) => json!({ "ok": false, "error": e.to_string() }),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    fn gate() -> Companion {
        let c = Companion::new();
        c.port.store(40123, std::sync::atomic::Ordering::Relaxed);
        c
    }

    fn headers(c: &Companion) -> HeaderMap {
        let mut h = HeaderMap::new();
        h.insert(header::HOST, HeaderValue::from_static("127.0.0.1:40123"));
        h.insert(
            header::AUTHORIZATION,
            HeaderValue::from_str(&format!("Bearer {}", c.token())).unwrap(),
        );
        h.insert("x-cubby-session", HeaderValue::from_static("s1"));
        h
    }

    #[test]
    fn pack_actions_parse() {
        let a: Action =
            serde_json::from_str(r#"{"type":"packSearch","query":"faithful"}"#).unwrap();
        assert!(matches!(a, Action::PackSearch { ref query, offset: 0 } if query == "faithful"));
        let a: Action =
            serde_json::from_str(r#"{"type":"packInstall","projectId":"abc"}"#).unwrap();
        assert!(matches!(a, Action::PackInstall { ref project_id } if project_id == "abc"));
        let a: Action = serde_json::from_str(r#"{"type":"packRemove","file":"x.zip"}"#).unwrap();
        assert!(matches!(a, Action::PackRemove { ref file } if file == "x.zip"));
    }

    #[test]
    fn friends_world_uses_the_join_key() {
        let w = |kind: &str| super::super::WorldRef {
            kind: kind.into(),
            id: "abc".into(),
            name: "Ada".into(),
        };
        assert_eq!(content_key(&w("own")), "abc");
        assert_eq!(content_key(&w("joined")), "join:abc");
    }

    #[test]
    fn the_mod_gets_in() {
        let c = gate();
        assert_eq!(authorize(&c, &headers(&c)).as_deref(), Ok("s1"));
        let mut h = headers(&c);
        h.insert(header::HOST, HeaderValue::from_static("localhost:40123"));
        assert!(authorize(&c, &h).is_ok());
    }

    #[test]
    fn without_the_token_no() {
        let c = gate();
        let mut h = headers(&c);
        h.remove(header::AUTHORIZATION);
        assert_eq!(authorize(&c, &h), Err(StatusCode::UNAUTHORIZED));
        h.insert(
            header::AUTHORIZATION,
            HeaderValue::from_static("Bearer nope"),
        );
        assert_eq!(authorize(&c, &h), Err(StatusCode::UNAUTHORIZED));
    }

    #[test]
    fn a_browser_page_is_turned_away() {
        let c = gate();
        let mut h = headers(&c);
        h.insert(
            header::ORIGIN,
            HeaderValue::from_static("https://example.com"),
        );
        assert_eq!(authorize(&c, &h), Err(StatusCode::FORBIDDEN));
        // DNS yeniden bağlama: başka bir ad bu kapıya çözülse bile Host tutmaz.
        let mut h = headers(&c);
        h.insert(header::HOST, HeaderValue::from_static("evil.example:40123"));
        assert_eq!(authorize(&c, &h), Err(StatusCode::FORBIDDEN));
    }

    #[test]
    fn a_session_is_needed() {
        let c = gate();
        let mut h = headers(&c);
        h.remove("x-cubby-session");
        assert_eq!(authorize(&c, &h), Err(StatusCode::BAD_REQUEST));
    }
}
