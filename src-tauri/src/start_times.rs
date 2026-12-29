//! "Başlat ve katıl"ın aşama süreleri: basıldığı andan başlayarak yerel günlüğe (`logs/cubby.log`)
//! yazılır, hiçbir yere gönderilmez. Bekleyişin nerede uzadığı buradan okunur.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Listener};

use crate::server::{EVENT_PLAYERS, EVENT_STATUS};

struct Run {
    began: Instant,
    marked: Vec<&'static str>,
}

static RUNS: LazyLock<Mutex<HashMap<String, Run>>> = LazyLock::new(Default::default);

fn runs() -> MutexGuard<'static, HashMap<String, Run>> {
    RUNS.lock().unwrap_or_else(|e| e.into_inner())
}

/// Düğmeye basıldı.
pub fn begin(id: &str) {
    let run = Run {
        began: Instant::now(),
        marked: Vec::new(),
    };
    runs().insert(id.to_string(), run);
}

/// Aşamanın süresi; ölçülmeyen açılışta ya da aşama önceden yazıldıysa `None`.
fn reached(id: &str, stage: &'static str) -> Option<Duration> {
    let mut runs = runs();
    let run = runs.get_mut(id)?;
    if run.marked.contains(&stage) {
        return None;
    }
    run.marked.push(stage);
    Some(run.began.elapsed())
}

pub fn mark(app: &AppHandle, id: &str, stage: &'static str) {
    if let Some(t) = reached(id, stage) {
        crate::companion::log(app, &format!("açılış: {stage} {:.1} sn", t.as_secs_f32()));
    }
}

#[derive(serde::Deserialize)]
struct Payload {
    id: String,
    #[serde(default)]
    status: String,
    #[serde(default)]
    players: Vec<String>,
}

pub fn install(app: &AppHandle) {
    let handle = app.clone();
    app.listen_any(EVENT_STATUS, move |event| {
        let Ok(p) = serde_json::from_str::<Payload>(event.payload()) else {
            return;
        };
        match p.status.as_str() {
            "running" => mark(&handle, &p.id, "sunucu hazır"),
            "stopped" | "crashed" => {
                runs().remove(&p.id);
            }
            _ => {}
        }
    });
    let handle = app.clone();
    app.listen_any(EVENT_PLAYERS, move |event| {
        let Ok(p) = serde_json::from_str::<Payload>(event.payload()) else {
            return;
        };
        if !p.players.is_empty() {
            mark(&handle, &p.id, "ilk oyuncu dünyada");
            runs().remove(&p.id);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_stage_once_and_only_while_measured() {
        assert_eq!(reached("süre-yok", "a"), None);
        begin("süre-var");
        assert!(reached("süre-var", "a").is_some());
        assert_eq!(reached("süre-var", "a"), None);
        assert!(reached("süre-var", "b").is_some());
        begin("süre-var");
        assert!(reached("süre-var", "a").is_some());
        runs().remove("süre-var");
    }
}
