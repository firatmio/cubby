use std::path::Path;

fn main() {
    companion();
    tauri_build::build()
}

/// Oyun içi Cubby: `bun run build:companion` eşlikçi modun jar'ını `resources/companion/`'a koyduysa
/// uygulamaya gömülür; yoksa özellik kapalı derlenir (Java'sız geliştirme ve testler için).
fn companion() {
    println!("cargo::rustc-check-cfg=cfg(companion_jar)");
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/companion");
    let jar = dir.join("cubby.jar");
    let mc = dir.join("minecraft.txt");
    println!("cargo::rerun-if-changed={}", jar.display());
    println!("cargo::rerun-if-changed={}", mc.display());
    let Ok(version) = std::fs::read_to_string(&mc) else {
        return;
    };
    let version = version.trim();
    if !jar.is_file() || version.is_empty() {
        return;
    }
    // Modun istediği en düşük Fabric yükleyicisi (`fabric.mod.json` › `fabricloader`).
    let props = Path::new(env!("CARGO_MANIFEST_DIR")).join("../companion/gradle.properties");
    println!("cargo::rerun-if-changed={}", props.display());
    let loader = std::fs::read_to_string(&props)
        .ok()
        .and_then(|p| {
            p.lines().find_map(|l| {
                l.strip_prefix("loader_version=")
                    .map(|v| v.trim().to_string())
            })
        })
        .unwrap_or_default();
    println!("cargo::rustc-cfg=companion_jar");
    println!("cargo::rustc-env=CUBBY_COMPANION_LOADER={loader}");
    println!("cargo::rustc-env=CUBBY_COMPANION_JAR={}", jar.display());
    println!("cargo::rustc-env=CUBBY_COMPANION_MC={version}");
}
