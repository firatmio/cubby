//! Her dünyaya kendi örneğini (instance) açan launcher'lar: Prism, CurseForge, Modrinth App. Oyun
//! klasörü `.minecraft` değil örneğin kendisidir; Minecraft'ı ve mod altyapısını launcher kendisi
//! kurar, Cubby yalnız örneği, modları ve sunucu listesini hazırlar.

use std::path::PathBuf;

pub use super::prism::InstanceSpec;
use super::{Launcher, curseforge, modrinth_app, prism};
use crate::error::AppResult;

#[derive(Debug, Clone)]
pub enum Bridge {
    Prism(prism::PrismInstall),
    CurseForge(curseforge::CurseForgeInstall),
    Modrinth(modrinth_app::ModrinthInstall),
}

impl Bridge {
    pub fn launcher(&self) -> Launcher {
        match self {
            Bridge::Prism(_) => Launcher::Prism,
            Bridge::CurseForge(_) => Launcher::CurseForge,
            Bridge::Modrinth(_) => Launcher::ModrinthApp,
        }
    }

    /// Bulunan launcher'ın gösterilecek yeri: exe'si, yoksa veri klasörü.
    pub fn found_at(&self) -> PathBuf {
        match self {
            Bridge::Prism(p) => p.exe.clone().unwrap_or_else(|| p.data_dir.clone()),
            Bridge::CurseForge(c) => c.exe.clone().unwrap_or_else(|| c.root.clone()),
            Bridge::Modrinth(m) => m.exe.clone().unwrap_or_else(|| m.data_dir.clone()),
        }
    }

    /// Dünyanın oyun klasörü (örneğin içi).
    pub fn game_dir(&self, dir: &str) -> PathBuf {
        match self {
            Bridge::Prism(p) => prism::game_dir(p, dir),
            Bridge::CurseForge(c) => curseforge::game_dir(c, dir),
            Bridge::Modrinth(m) => modrinth_app::game_dir(m, dir),
        }
    }

    /// Örneklerin bulunduğu klasör (sürüm dosyaları bu diskte).
    pub fn instances_root(&self) -> PathBuf {
        match self {
            Bridge::Prism(p) => p.instances.clone(),
            Bridge::CurseForge(c) => c.instances.clone(),
            Bridge::Modrinth(m) => m.data_dir.join("profiles"),
        }
    }

    /// Örneği hazırlar. Dönen: (oyun klasörü, açarken kullanılacak kimlik).
    pub fn prepare(&self, dir: &str, spec: &InstanceSpec) -> AppResult<(PathBuf, String)> {
        match self {
            Bridge::Prism(p) => prism::prepare(p, dir, spec),
            Bridge::CurseForge(c) => curseforge::prepare(c, dir, spec),
            Bridge::Modrinth(m) => modrinth_app::prepare(m, dir, spec),
        }
    }

    /// Oyunu açar (Prism ve CurseForge doğrudan örneği başlatır; Modrinth App öne gelir ya da
    /// örneği içe alır).
    pub fn launch(&self, id: &str) -> bool {
        match self {
            Bridge::Prism(p) => prism::launch(p, id),
            Bridge::CurseForge(_) => curseforge::launch(id),
            Bridge::Modrinth(m) => modrinth_app::launch(m, id),
        }
    }

    /// Dünya silindi ya da artık katılınmıyor.
    pub fn forget(&self, dir: &str) {
        match self {
            Bridge::Prism(p) => prism::forget(p, dir),
            Bridge::CurseForge(c) => curseforge::forget(c, dir),
            Bridge::Modrinth(m) => modrinth_app::forget(m, dir),
        }
    }

    /// Oyun açılınca dünyaya kendisi bağlanıyor mu (Prism'in ayarıyla)? Diğerlerinde bunu oyun
    /// içi Cubby yapar; o yoksa dünya sunucu listesinde hazır bekler.
    pub fn joins_itself(&self) -> bool {
        matches!(self, Bridge::Prism(_))
    }
}
