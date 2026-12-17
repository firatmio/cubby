//! Günlüklü dosya taşıma: iş başlamadan planı yazar, bitince siler. Arada elektrik kesilir ya da
//! Cubby kapanırsa açılışta [`finish_pending`] kalanı tamamlar (her adım tekrarlanabilir).

use std::path::PathBuf;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::error::AppResult;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Move {
    pub from: PathBuf,
    pub to: PathBuf,
}

impl Move {
    pub fn new(from: impl Into<PathBuf>, to: impl Into<PathBuf>) -> Self {
        Self {
            from: from.into(),
            to: to.into(),
        }
    }
}

static DIR: OnceLock<PathBuf> = OnceLock::new();

/// Günlüğün yeri (`<app_data>/doctor`); kurulmadıysa (testler) taşımalar günlüksüz yapılır.
pub fn set_dir(dir: PathBuf) {
    let _ = DIR.set(dir);
}

fn pending_dir() -> Option<PathBuf> {
    DIR.get().map(|d| d.join("pending"))
}

/// Taşımaları sırayla yapar; önce günlüğe yazar.
pub fn apply(moves: &[Move]) -> AppResult<()> {
    if moves.is_empty() {
        return Ok(());
    }
    let entry = match pending_dir() {
        Some(d) => {
            std::fs::create_dir_all(&d)?;
            let p = d.join(format!("{}.json", uuid::Uuid::new_v4()));
            std::fs::write(&p, serde_json::to_vec(moves)?)?;
            Some(p)
        }
        None => None,
    };
    for m in moves {
        step(m)?;
    }
    if let Some(p) = entry {
        let _ = std::fs::remove_file(p);
    }
    Ok(())
}

/// Tek adım, tekrarlanabilir: kaynak yoksa yapılmış sayılır; hedef doluysa hiçbir şeyin üstüne
/// yazılmaz (kaynak yerinde kalır).
fn step(m: &Move) -> AppResult<()> {
    if !m.from.exists() || m.to.exists() {
        return Ok(());
    }
    if let Some(parent) = m.to.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::rename(&m.from, &m.to)?;
    Ok(())
}

/// Geri alma: ters sırayla, ters yönde.
pub fn reverse(moves: &[Move]) -> Vec<Move> {
    moves
        .iter()
        .rev()
        .map(|m| Move::new(m.to.clone(), m.from.clone()))
        .collect()
}

/// Açılışta: yarıda kalmış taşımaları tamamlar; dönen: kaç iş.
pub fn finish_pending() -> usize {
    pending_dir().map(|d| finish_in(&d)).unwrap_or(0)
}

fn finish_in(dir: &std::path::Path) -> usize {
    let mut done = 0;
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = e.path();
        let Ok(moves) = std::fs::read(&path)
            .map_err(drop)
            .and_then(|b| serde_json::from_slice::<Vec<Move>>(&b).map_err(drop))
        else {
            // Yarım yazılmış günlük: iş hiç başlamamıştı.
            let _ = std::fs::remove_file(&path);
            continue;
        };
        if moves.iter().all(|m| step(m).is_ok()) {
            let _ = std::fs::remove_file(&path);
            done += 1;
        }
    }
    done
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("cubby-doctor-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// Elektrik ikinci taşımadan önce kesildi: açılışta kalan tamamlanır, ilki yeniden yapılmaz.
    #[test]
    fn interrupted_moves_finish_on_start() {
        let d = tmp("pending");
        std::fs::write(d.join("a.jar"), b"a").unwrap();
        std::fs::write(d.join("b.jar"), b"b").unwrap();
        let moves = vec![
            Move::new(d.join("a.jar"), d.join("aside/a.jar")),
            Move::new(d.join("b.jar"), d.join("aside/b.jar")),
        ];
        // Günlük yazıldı, yalnız ilk adım yapıldı.
        let pending = d.join("doctor/pending");
        std::fs::create_dir_all(&pending).unwrap();
        std::fs::write(pending.join("x.json"), serde_json::to_vec(&moves).unwrap()).unwrap();
        step(&moves[0]).unwrap();
        assert_eq!(finish_in(&pending), 1);
        assert_eq!(
            std::fs::read_dir(&pending).unwrap().count(),
            0,
            "günlük silindi"
        );
        assert!(d.join("aside/a.jar").is_file() && d.join("aside/b.jar").is_file());
        assert!(!d.join("a.jar").exists() && !d.join("b.jar").exists());
        // Geri alma ters yönde.
        for m in reverse(&moves) {
            step(&m).unwrap();
        }
        assert!(d.join("a.jar").is_file() && d.join("b.jar").is_file());
    }

    #[test]
    fn never_overwrites() {
        let d = tmp("over");
        std::fs::write(d.join("a.jar"), b"new").unwrap();
        std::fs::create_dir_all(d.join("aside")).unwrap();
        std::fs::write(d.join("aside/a.jar"), b"old").unwrap();
        step(&Move::new(d.join("a.jar"), d.join("aside/a.jar"))).unwrap();
        assert_eq!(std::fs::read(d.join("aside/a.jar")).unwrap(), b"old");
        assert!(d.join("a.jar").is_file());
    }
}
