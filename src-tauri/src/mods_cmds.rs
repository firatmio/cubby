//! Mod/eklenti mağazası komutları (Modrinth). Ağ işleri burada; saf mantık `mods/`'ta.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Mutex;

use serde::Serialize;
use tauri::http::{Response, StatusCode};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::AppState;
use crate::content::{EXTRAS_DIR, Record};
use crate::error::{AppError, AppResult};
use crate::instance::{self, Instance};
use crate::loaders::LoaderKind;
use crate::modrinth::{ClientNeed, Modrinth, SearchHit, Sort, Version, VersionType, client_need};
use crate::mods::{self, ModRecord, Source};
use crate::paths;
use crate::sessions::META_DIR;

pub const EVENT_PROGRESS: &str = "mods://progress";
const ICON_MAX: usize = 1024 * 1024;
/// Galeri görselleri büyük olabilir; indirilip küçültülür.
const IMAGE_MAX: usize = 16 * 1024 * 1024;
/// Kart görselinin önizleme genişliği (3 sütunlu ızgarada ~2x keskinlik).
const IMAGE_PREVIEW: u32 = 640;
/// Çok uzun açıklamalar paragraf sonundan kırpılır (Markdown/HTML yarım kalıp bozulmasın).
const BODY_MAX: usize = 60_000;
/// Galerinin büyük görseli (önizleme panelinde) bu genişliğe küçültülür.
const GALLERY_PREVIEW: u32 = 1280;
/// Tam ekran görüntüleyicideki görsel (asıl dosyadan, `<kimlik>_<n>f`).
const GALLERY_FULL: u32 = 1920;

/// Aynı anda tek kurulum/güncelleme (dosya yarışlarını önler).
pub(crate) static OPS: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Proje kimliği → ikon adresi (aramadan gelir; `media://modicon/<id>` bunu kullanır).
#[derive(Default)]
pub struct ModIcons(pub Mutex<HashMap<String, String>>);

impl ModIcons {
    pub(crate) fn remember(&self, id: &str, url: Option<&String>) -> Option<String> {
        let url = url?;
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(id.to_string(), url.clone());
        Some(format!("modicon/{id}"))
    }
}

/// Proje kimliği → öne çıkan galeri görseli (`media://modimg/<id>` bunu kullanır).
#[derive(Default)]
pub struct ModImages(pub Mutex<HashMap<String, String>>);

impl ModImages {
    /// `key`: proje kimliği (kart görseli) ya da `<kimlik>_<n>` (galerinin n. resmi).
    fn remember(&self, key: &str, url: Option<&String>) -> Option<String> {
        let url = url.filter(|u| u.starts_with("https://cdn.modrinth.com/"))?;
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(key.to_string(), url.clone());
        Some(format!("modimg/{key}"))
    }
}

struct Ctx {
    inst: Instance,
    meta: PathBuf,
    content: PathBuf,
}

fn ctx(app: &AppHandle, state: &AppState, id: &str) -> AppResult<Ctx> {
    let inst = instance::get(app, id)?;
    let sub = state
        .loaders
        .content_dir(inst.loader)
        .filter(|_| inst.loader != LoaderKind::Vanilla)
        .ok_or_else(|| {
            AppError::msg(tx!(
                "Saf Minecraft dünyalarına mod kurulamaz.",
                "Mods can't be installed on vanilla worlds."
            ))
        })?;
    Ok(Ctx {
        meta: paths::instance_dir(app, id)?.join(META_DIR),
        content: paths::server_dir(app, id)?.join(sub),
        inst,
    })
}

/// Sunucuya ve oyuncuya (yalnız oyuncuda çalışan) kurulu projeler.
fn installed_ids(c: &Ctx) -> HashSet<String> {
    mods::load_records(&c.meta)
        .into_iter()
        .chain(Record::load(&c.meta).own_mods)
        .map(|r| r.project_id)
        .collect()
}

/// Yalnız oyuncuda çalışan mod: sunucuya değil, host'un Minecraft'ına kurulur. Paper'da yok.
fn client_only(c: &Ctx, p: &crate::modrinth::Project) -> bool {
    c.inst.loader.is_modded()
        && client_need(&p.environment, p.client_side) == ClientNeed::ClientOnly
}

pub(crate) struct ModrinthSource<'a> {
    pub(crate) api: Modrinth<'a>,
    pub(crate) kind: LoaderKind,
    pub(crate) mc: &'a str,
}

impl Source for ModrinthSource<'_> {
    async fn pick_for(&self, project_id: &str) -> AppResult<Option<Version>> {
        let versions = self
            .api
            .project_versions(project_id, self.kind, self.mc)
            .await?;
        Ok(mods::pick_version(&versions).cloned())
    }
    async fn version(&self, version_id: &str) -> AppResult<Version> {
        self.api.version(version_id).await
    }
}

// ---- Keşfet ----

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HitView {
    project_id: String,
    slug: String,
    title: String,
    description: String,
    downloads: u64,
    icon: Option<String>,
    author: String,
    /// Kartın büyük görseli (`media` yolu).
    image: Option<String>,
    /// Görsel yokken zemin rengi (`#rrggbb`).
    color: Option<String>,
    client_need: ClientNeed,
    installed: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchView {
    pub(crate) hits: Vec<HitView>,
    pub(crate) total: u64,
    /// Sonraki sayfanın Modrinth offset'i (gösterilen sonuç sayısından bağımsız).
    pub(crate) next_offset: u32,
}

/// Arama sonucundan kutucuk bilgisi; ikon ve görsel `media` yollarına çevrilir.
pub(crate) fn hit_view(
    h: SearchHit,
    installed: bool,
    icons: &ModIcons,
    images: &ModImages,
) -> HitView {
    // Kütüphanelerin ve dil paketlerinin galerisi çoğunlukla ayar ekranı: kartta ikon ve renkli zemin daha iyi durur.
    let library = h.categories.iter().any(|c| c == "library" || c == "locale");
    HitView {
        icon: icons.remember(&h.project_id, h.icon_url.as_ref()),
        image: if library {
            None
        } else {
            images.remember(&h.project_id, h.featured_gallery.as_ref())
        },
        author: h.author,
        color: h.color.map(|c| format!("#{c:06x}")),
        client_need: client_need(&h.environment, h.client_side),
        project_id: h.project_id,
        slug: h.slug,
        title: h.title,
        description: h.description,
        downloads: h.downloads,
        installed,
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn mods_search(
    app: AppHandle,
    state: State<'_, AppState>,
    icons: State<'_, ModIcons>,
    images: State<'_, ModImages>,
    id: String,
    query: String,
    category: Option<String>,
    sort: Sort,
    offset: u32,
    wide: Option<bool>,
) -> AppResult<SearchView> {
    let c = ctx(&app, &state, &id)?;
    let installed = installed_ids(&c);
    let api = Modrinth::new(&state.http);
    // Geniş arama: aynı sürüm ailesinin öbür yamaları da (kullanıcı isterse).
    let mc = if wide == Some(true) {
        let all = api.release_versions().await.unwrap_or_default();
        crate::modrinth::version_family(&c.inst.mc_version, &all).join(",")
    } else {
        c.inst.mc_version.clone()
    };
    let r = api
        .search(
            c.inst.loader,
            &mc,
            query.trim(),
            category.as_deref(),
            sort,
            offset,
        )
        .await?;
    Ok(SearchView {
        total: r.total_hits,
        next_offset: offset + crate::modrinth::PAGE,
        hits: r
            .hits
            .into_iter()
            .map(|h| {
                let i = installed.contains(&h.project_id);
                hit_view(h, i, &icons, &images)
            })
            .collect(),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Named {
    pub(crate) project_id: String,
    pub(crate) title: String,
}

/// Önizleme panelinin hızlı parçası: tek istek (proje), galeri ve açıklama.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InfoView {
    project_id: String,
    title: String,
    description: String,
    /// Modrinth açıklaması (Markdown, içinde HTML olabilir).
    body: String,
    downloads: u64,
    license: Option<String>,
    url: String,
    icon: Option<String>,
    /// Galeri resimleri (`media` yolları), öne çıkan önce.
    gallery: Vec<String>,
    /// Aynı resimlerin tam boyu (tam ekran görüntüleyici); `gallery` ile aynı sırada.
    gallery_full: Vec<String>,
    /// Resimlerin Modrinth'teki başlıkları (yoksa boş).
    captions: Vec<String>,
    /// Altyapı adları çıkarılmış kategoriler.
    categories: Vec<String>,
    /// Son güncelleme (ISO 8601).
    updated: Option<String>,
    links: Vec<LinkView>,
    client_need: ClientNeed,
    installed: bool,
}

/// Projenin dış bağlantısı: `source`, `wiki`, `discord`, `issues`.
#[derive(Serialize)]
pub struct LinkView {
    kind: &'static str,
    url: String,
}

/// Kategori sayılmayan altyapı ve biçim etiketleri.
const NOT_CATEGORIES: &[&str] = &[
    "fabric",
    "forge",
    "neoforge",
    "quilt",
    "liteloader",
    "rift",
    "babric",
    "bta-babric",
    "java-agent",
    "legacy-fabric",
    "modloader",
    "nilloader",
    "ornithe",
    "bukkit",
    "spigot",
    "paper",
    "purpur",
    "folia",
    "sponge",
    "bungeecord",
    "velocity",
    "waterfall",
    "minecraft",
    "datapack",
    "iris",
    "optifine",
    "canvas",
    "vanilla",
];

/// Önizleme panelinin yavaş parçası: sürüm ve bağımlılık çözümü (birkaç istek).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanView {
    pub(crate) version_number: Option<String>,
    pub(crate) unstable: bool,
    /// Birlikte kurulacak bağımlılıklar.
    pub(crate) with: Vec<Named>,
    pub(crate) missing: Vec<Named>,
    pub(crate) conflicts: Vec<Named>,
    /// Kurulamıyorsa neden.
    pub(crate) error: Option<String>,
}

pub(crate) async fn names(api: &Modrinth<'_>, ids: Vec<String>) -> Vec<Named> {
    let projects = api.projects(&ids).await.unwrap_or_default();
    ids.into_iter()
        .map(|id| Named {
            title: projects
                .iter()
                .find(|p| p.id == id)
                .map_or_else(|| id.clone(), |p| p.title.clone()),
            project_id: id,
        })
        .collect()
}

/// En fazla `max` bayt; mümkünse son paragraf sonundan, değilse karakter sınırından kırpar.
fn clip_body(mut body: String, max: usize) -> String {
    if body.len() <= max {
        return body;
    }
    let mut cut = (0..=max)
        .rev()
        .find(|i| body.is_char_boundary(*i))
        .unwrap_or(0);
    if let Some(p) = body[..cut].rfind("\n\n") {
        cut = p;
    }
    body.truncate(cut);
    body.push_str("\n\n…");
    body
}

#[tauri::command]
pub async fn mods_project(
    app: AppHandle,
    state: State<'_, AppState>,
    icons: State<'_, ModIcons>,
    images: State<'_, ModImages>,
    id: String,
    project_id: String,
) -> AppResult<InfoView> {
    let c = ctx(&app, &state, &id)?;
    let installed: HashSet<String> = mods::load_records(&c.meta)
        .into_iter()
        .map(|r| r.project_id)
        .collect();
    project_info(&state.http, &icons, &images, &project_id, &installed).await
}

/// Önizlemenin hızlı parçası (modlar ve paketler için ortak).
pub(crate) async fn project_info(
    http: &reqwest::Client,
    icons: &ModIcons,
    images: &ModImages,
    project_id: &str,
    installed: &HashSet<String>,
) -> AppResult<InfoView> {
    let p = Modrinth::new(http).project(project_id).await?;
    let installed = installed.contains(&p.id);
    let mut shots = p.gallery.clone();
    // Öne çıkan önce, sonra Modrinth'teki sıra.
    shots.sort_by_key(|g| (!g.featured, g.ordering));
    let mut gallery = Vec::new();
    let mut gallery_full = Vec::new();
    let mut captions = Vec::new();
    for (n, g) in shots.iter().take(8).enumerate() {
        let Some(small) = images.remember(&format!("{}_{n}", p.id), Some(&g.url)) else {
            continue;
        };
        let raw = g.raw_url.as_ref().unwrap_or(&g.url);
        gallery_full.push(
            images
                .remember(&format!("{}_{n}f", p.id), Some(raw))
                .unwrap_or_else(|| small.clone()),
        );
        gallery.push(small);
        captions.push(g.title.clone().unwrap_or_default());
    }
    let links = [
        ("source", &p.source_url),
        ("wiki", &p.wiki_url),
        ("discord", &p.discord_url),
        ("issues", &p.issues_url),
    ]
    .into_iter()
    .filter_map(|(kind, url)| {
        let url = url.as_ref()?.trim();
        url.starts_with("https://").then(|| LinkView {
            kind,
            url: url.to_string(),
        })
    })
    .collect();
    let categories = p
        .categories
        .iter()
        .filter(|c| !NOT_CATEGORIES.contains(&c.as_str()))
        .cloned()
        .collect();
    Ok(InfoView {
        icon: icons.remember(&p.id, p.icon_url.as_ref()),
        url: format!("https://modrinth.com/project/{}", p.slug),
        license: p
            .license
            .map(|l| if l.name.is_empty() { l.id } else { l.name }),
        body: clip_body(p.body, BODY_MAX),
        client_need: client_need(&p.environment, p.client_side),
        project_id: p.id,
        title: p.title,
        description: p.description,
        downloads: p.downloads,
        gallery,
        gallery_full,
        captions,
        categories,
        updated: p.updated,
        links,
        installed,
    })
}

#[tauri::command]
pub async fn mods_plan(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    project_id: String,
) -> AppResult<PlanView> {
    let c = ctx(&app, &state, &id)?;
    let api = Modrinth::new(&state.http);
    let installed: HashSet<String> = mods::load_records(&c.meta)
        .into_iter()
        .map(|r| r.project_id)
        .collect();
    let src = ModrinthSource {
        api: Modrinth::new(&state.http),
        kind: c.inst.loader,
        mc: &c.inst.mc_version,
    };
    let (plan, error) = match mods::resolve(&src, &project_id, &installed).await {
        Ok(plan) => (Some(plan), None),
        Err(e) => (None, Some(e.to_string())),
    };
    let root = plan.as_ref().and_then(|pl| pl.install.first());
    let pick = |f: fn(&mods::Plan) -> Vec<String>| plan.as_ref().map(f).unwrap_or_default();
    Ok(PlanView {
        version_number: root.map(|r| r.version.version_number.clone()),
        unstable: root.is_some_and(|r| r.version.version_type != VersionType::Release),
        with: names(
            &api,
            pick(|pl| {
                pl.install
                    .iter()
                    .skip(1)
                    .map(|x| x.version.project_id.clone())
                    .collect()
            }),
        )
        .await,
        missing: names(&api, pick(|pl| pl.missing.clone())).await,
        conflicts: names(&api, pick(|pl| pl.conflicts.clone())).await,
        error,
    })
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ProgressPayload<'a> {
    id: &'a str,
    title: &'a str,
    downloaded: u64,
    total: Option<u64>,
}

#[tauri::command]
pub async fn mods_install(
    app: AppHandle,
    state: State<'_, AppState>,
    icons: State<'_, ModIcons>,
    id: String,
    project_id: String,
) -> AppResult<Vec<InstalledView>> {
    let _guard = OPS.lock().await;
    let c = ctx(&app, &state, &id)?;
    let project = Modrinth::new(&state.http).project(&project_id).await?;
    if client_only(&c, &project) {
        install_own(&app, &state, &c, &id, &project_id).await?;
        crate::client_cmds::spawn_sync(&app, &id);
        return installed_view(&app, &state, &icons, &id, false).await;
    }
    let mut records = mods::reconcile(mods::load_records(&c.meta), &mods::scan(&c.content));
    let mut installed: HashSet<String> = records.iter().map(|r| r.project_id.clone()).collect();
    installed.extend(
        Record::load(&c.meta)
            .own_mods
            .into_iter()
            .map(|r| r.project_id),
    );
    let src = ModrinthSource {
        api: Modrinth::new(&state.http),
        kind: c.inst.loader,
        mc: &c.inst.mc_version,
    };
    let plan = mods::resolve(&src, &project_id, &installed).await?;
    if !plan.conflicts.is_empty() {
        let list: Vec<String> = names(&src.api, plan.conflicts.clone())
            .await
            .into_iter()
            .map(|n| n.title)
            .collect();
        return Err(AppError::msg(tx!(
            "Bu mod kurulu olan şununla uyumsuz: {}. Önce onu kaldır.",
            "This mod is incompatible with an installed one: {}. Remove that first.",
            list.join(", ")
        )));
    }

    let titles = names(
        &src.api,
        plan.install
            .iter()
            .map(|p| p.version.project_id.clone())
            .collect(),
    )
    .await;
    for (pick, named) in plan.install.iter().zip(&titles) {
        let mut rec = mods::download_into(
            &state.http,
            &c.meta,
            &c.content,
            &pick.version,
            None,
            |downloaded, total| {
                let _ = app.emit(
                    EVENT_PROGRESS,
                    ProgressPayload {
                        id: &id,
                        title: &named.title,
                        downloaded,
                        total,
                    },
                );
            },
        )
        .await?;
        rec.dependency = pick.dependency;
        records.retain(|r| r.file != rec.file && r.project_id != rec.project_id);
        records.push(rec);
        mods::save_records(&c.meta, &records)?;
    }
    crate::client_cmds::spawn_sync(&app, &id);
    installed_view(&app, &state, &icons, &id, false).await
}

/// Yalnız oyuncuda çalışan mod ve bağımlılıkları ekstralara iner, `own_mods`'a yazılır.
/// Sunucuda zaten olan bağımlılık (Fabric API gibi) yeniden indirilmez.
async fn install_own(
    app: &AppHandle,
    state: &AppState,
    c: &Ctx,
    id: &str,
    project_id: &str,
) -> AppResult<()> {
    let installed = installed_ids(c);
    let src = ModrinthSource {
        api: Modrinth::new(&state.http),
        kind: c.inst.loader,
        mc: &c.inst.mc_version,
    };
    let plan = mods::resolve(&src, project_id, &installed).await?;
    if !plan.conflicts.is_empty() {
        let list: Vec<String> = names(&src.api, plan.conflicts.clone())
            .await
            .into_iter()
            .map(|n| n.title)
            .collect();
        return Err(AppError::msg(tx!(
            "Bu mod kurulu olan şununla uyumsuz: {}. Önce onu kaldır.",
            "This mod is incompatible with an installed one: {}. Remove that first.",
            list.join(", ")
        )));
    }
    let titles = names(
        &src.api,
        plan.install
            .iter()
            .map(|p| p.version.project_id.clone())
            .collect(),
    )
    .await;
    let extras = c.meta.join(EXTRAS_DIR);
    let mut record = Record::load(&c.meta);
    for (pick, named) in plan.install.iter().zip(&titles) {
        let old = record
            .own_mods
            .iter()
            .find(|m| m.project_id == pick.version.project_id)
            .map(|m| m.file.clone());
        let mut rec = mods::download_into(
            &state.http,
            &c.meta,
            &extras,
            &pick.version,
            old.as_deref(),
            |downloaded, total| {
                let _ = app.emit(
                    EVENT_PROGRESS,
                    ProgressPayload {
                        id,
                        title: &named.title,
                        downloaded,
                        total,
                    },
                );
            },
        )
        .await?;
        rec.dependency = pick.dependency;
        rec.title = Some(named.title.clone());
        rec.need = Some(ClientNeed::ClientOnly);
        record.own_mods.retain(|m| m.project_id != rec.project_id);
        record.own_mods.push(rec);
        record.save(&c.meta)?;
    }
    Ok(())
}

// ---- Kurulu ----

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledView {
    file: String,
    title: String,
    project_id: Option<String>,
    version_number: Option<String>,
    icon: Option<String>,
    client_need: Option<ClientNeed>,
    dependency: bool,
    /// Modrinth'te tanındı mı (değilse elle eklenmiş).
    known: bool,
    /// Daha yeni bir sürüm varsa numarası.
    update: Option<String>,
    /// Hızlandırıcı kurdu: Performans'tan açılıp kapanır.
    managed: bool,
    /// Yalnız host'un Minecraft'ında (sunucuda yok).
    own: bool,
}

async fn installed_view(
    app: &AppHandle,
    state: &AppState,
    icons: &ModIcons,
    id: &str,
    check_updates: bool,
) -> AppResult<Vec<InstalledView>> {
    let c = ctx(app, state, id)?;
    let api = Modrinth::new(&state.http);
    let files = mods::scan(&c.content);
    let mut records = mods::reconcile(mods::load_records(&c.meta), &files);

    // Kayıtta olmayan dosyaları hash ile tanı.
    let unknown: Vec<String> = files
        .iter()
        .filter(|(_, s)| !records.iter().any(|r| &r.sha1 == s))
        .map(|(_, s)| s.clone())
        .collect();
    if let Ok(found) = api.version_files(&unknown).await {
        for (file, sha1) in &files {
            if let Some(v) = found.get(sha1) {
                records.push(ModRecord {
                    file: file.clone(),
                    sha1: sha1.clone(),
                    project_id: v.project_id.clone(),
                    version_id: v.id.clone(),
                    dependency: false,
                    title: None,
                    need: None,
                    managed: false,
                });
            }
        }
    }
    let ids: Vec<String> = records
        .iter()
        .map(|r| r.project_id.clone())
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    let projects = api.projects(&ids).await.unwrap_or_default();
    // Ad ve oyuncu ihtiyacı kayda yazılır: oyuncuya mod gönderirken ağ gerekmesin.
    for r in records.iter_mut() {
        if let Some(p) = projects.iter().find(|p| p.id == r.project_id) {
            r.title = Some(p.title.clone());
            // Hızlandırıcı'nınkiler yalnız sunucuda kalır; Modrinth'in söylediği arkadaşlara göndermesin.
            r.need = Some(if r.managed {
                ClientNeed::None
            } else {
                client_need(&p.environment, p.client_side)
            });
        }
    }
    let _ = mods::save_records(&c.meta, &records);
    // Yalnız oyuncudaki modlar da aynı istekle güncellemeye bakılır.
    let own: Vec<ModRecord> = Record::load(&c.meta)
        .own_mods
        .into_iter()
        .filter(|m| c.meta.join(EXTRAS_DIR).join(&m.file).is_file())
        .collect();
    let shas: Vec<String> = records.iter().chain(&own).map(|r| r.sha1.clone()).collect();
    let latest = if check_updates {
        api.latest_for(&shas, c.inst.loader, &c.inst.mc_version)
            .await
            .unwrap_or_default()
    } else {
        HashMap::new()
    };
    let vids: Vec<String> = records
        .iter()
        .chain(&own)
        .map(|r| r.version_id.clone())
        .collect();
    let versions = api.versions(&vids).await.unwrap_or_default();

    Ok(files
        .into_iter()
        .map(|(file, sha1)| {
            let rec = records.iter().find(|r| r.sha1 == sha1);
            let project = rec.and_then(|r| projects.iter().find(|p| p.id == r.project_id));
            let update = rec.and_then(|r| newer(r, &latest));
            InstalledView {
                title: project.map_or_else(
                    || file.trim_end_matches(".jar").to_string(),
                    |p| p.title.clone(),
                ),
                icon: project.and_then(|p| icons.remember(&p.id, p.icon_url.as_ref())),
                client_need: if rec.is_some_and(|r| r.managed) {
                    Some(ClientNeed::None)
                } else {
                    project.map(|p| client_need(&p.environment, p.client_side))
                },
                managed: rec.is_some_and(|r| r.managed),
                project_id: rec.map(|r| r.project_id.clone()),
                version_number: rec
                    .and_then(|r| versions.iter().find(|v| v.id == r.version_id))
                    .map(|v| v.version_number.clone()),
                dependency: rec.is_some_and(|r| r.dependency),
                known: rec.is_some(),
                update: update.map(|v| v.version_number.clone()),
                own: false,
                file,
            }
        })
        .chain(own_view(
            &own,
            &projects_of_own(&api, &own).await,
            icons,
            &latest,
            &versions,
        ))
        .collect())
}

async fn projects_of_own(api: &Modrinth<'_>, own: &[ModRecord]) -> Vec<crate::modrinth::Project> {
    let ids: Vec<String> = own.iter().map(|m| m.project_id.clone()).collect();
    api.projects(&ids).await.unwrap_or_default()
}

/// Kayıttaki sürümden farklı (daha yeni) bir uygun sürüm varsa o.
fn newer<'a>(rec: &ModRecord, latest: &'a HashMap<String, Version>) -> Option<&'a Version> {
    latest.get(&rec.sha1).filter(|v| v.id != rec.version_id)
}

/// Oyuncuya kurulu, yalnız oyuncuda çalışan modlar (dosyası ekstralarda olanlar).
fn own_view(
    own: &[ModRecord],
    projects: &[crate::modrinth::Project],
    icons: &ModIcons,
    latest: &HashMap<String, Version>,
    versions: &[Version],
) -> Vec<InstalledView> {
    own.iter()
        .cloned()
        .map(|m| {
            let project = projects.iter().find(|p| p.id == m.project_id);
            InstalledView {
                title: m
                    .title
                    .clone()
                    .unwrap_or_else(|| m.file.trim_end_matches(".jar").to_string()),
                icon: project.and_then(|p| icons.remember(&p.id, p.icon_url.as_ref())),
                client_need: Some(ClientNeed::ClientOnly),
                managed: false,
                project_id: Some(m.project_id.clone()),
                version_number: versions
                    .iter()
                    .find(|v| v.id == m.version_id)
                    .map(|v| v.version_number.clone()),
                dependency: m.dependency,
                known: true,
                update: newer(&m, latest).map(|v| v.version_number.clone()),
                own: true,
                file: m.file,
            }
        })
        .collect()
}

#[tauri::command]
pub async fn mods_installed(
    app: AppHandle,
    state: State<'_, AppState>,
    icons: State<'_, ModIcons>,
    id: String,
) -> AppResult<Vec<InstalledView>> {
    installed_view(&app, &state, &icons, &id, true).await
}

#[tauri::command]
pub async fn mods_remove(
    app: AppHandle,
    state: State<'_, AppState>,
    icons: State<'_, ModIcons>,
    id: String,
    file: String,
) -> AppResult<Vec<InstalledView>> {
    let _guard = OPS.lock().await;
    let c = ctx(&app, &state, &id)?;
    let name = mods::sanitize_filename(&file)
        .ok_or_else(|| AppError::msg(tx!("Geçersiz dosya adı.", "Invalid file name.")))?;
    // Yalnız oyuncudaki mod: ekstralardan ve kayıttan kalkar, eşitleme oyuncudan da siler.
    let mut record = Record::load(&c.meta);
    if record.own_mods.iter().any(|m| m.file == name) {
        let path = c.meta.join(EXTRAS_DIR).join(&name);
        if path.exists() {
            trash::delete(&path)
                .map_err(|e| AppError::msg(tx!("Kaldırılamadı: {e}", "Couldn't remove: {e}")))?;
        }
        record.own_mods.retain(|m| m.file != name);
        record.save(&c.meta)?;
        crate::client_cmds::spawn_sync(&app, &id);
        return installed_view(&app, &state, &icons, &id, false).await;
    }
    let path = c.content.join(&name);
    if path.exists() {
        trash::delete(&path)
            .map_err(|e| AppError::msg(tx!("Kaldırılamadı: {e}", "Couldn't remove: {e}")))?;
    }
    let records: Vec<ModRecord> = mods::load_records(&c.meta)
        .into_iter()
        .filter(|r| r.file != name)
        .collect();
    mods::save_records(&c.meta, &records)?;
    crate::client_cmds::spawn_sync(&app, &id);
    installed_view(&app, &state, &icons, &id, false).await
}

/// Modun daha yeni sürümü varsa `dir`'e eskisinin yerine indirir; yoksa None.
async fn download_newer(
    app: &AppHandle,
    state: &AppState,
    c: &Ctx,
    id: &str,
    rec: &ModRecord,
    dir: &std::path::Path,
) -> AppResult<Option<ModRecord>> {
    let api = Modrinth::new(&state.http);
    let latest = api
        .latest_for(
            std::slice::from_ref(&rec.sha1),
            c.inst.loader,
            &c.inst.mc_version,
        )
        .await?;
    let Some(v) = newer(rec, &latest) else {
        return Ok(None);
    };
    let title = api
        .project(&v.project_id)
        .await
        .map(|p| p.title)
        .unwrap_or_else(|_| rec.file.clone());
    let mut new = mods::download_into(
        &state.http,
        &c.meta,
        dir,
        v,
        Some(&rec.file),
        |downloaded, total| {
            let _ = app.emit(
                EVENT_PROGRESS,
                ProgressPayload {
                    id,
                    title: &title,
                    downloaded,
                    total,
                },
            );
        },
    )
    .await?;
    new.dependency = rec.dependency;
    new.title = Some(title);
    Ok(Some(new))
}

async fn update_one(
    app: &AppHandle,
    state: &AppState,
    c: &Ctx,
    id: &str,
    file: &str,
) -> AppResult<()> {
    let mut records = mods::load_records(&c.meta);
    if let Some(rec) = records.iter().find(|r| r.file == file).cloned() {
        let Some(mut new) = download_newer(app, state, c, id, &rec, &c.content).await? else {
            return Ok(());
        };
        // Hızlandırıcı'nın modu güncellenince de onun kalır (yalnız sunucuda).
        new.managed = rec.managed;
        if rec.managed {
            new.need = Some(ClientNeed::None);
        }
        records.retain(|r| r.file != file && r.file != new.file);
        records.push(new);
        return mods::save_records(&c.meta, &records);
    }
    // Yalnız oyuncudaki mod: ekstralarda güncellenir, eşitleme oyuncuya götürür.
    let mut record = Record::load(&c.meta);
    let rec = record
        .own_mods
        .iter()
        .find(|m| m.file == file)
        .cloned()
        .ok_or_else(|| {
            AppError::msg(tx!(
                "Bu dosya Modrinth'te tanınmadı; elle güncellemen gerekiyor.",
                "Modrinth doesn't recognize this file; you'll need to update it by hand."
            ))
        })?;
    let extras = c.meta.join(EXTRAS_DIR);
    let Some(mut new) = download_newer(app, state, c, id, &rec, &extras).await? else {
        return Ok(());
    };
    new.need = Some(ClientNeed::ClientOnly);
    record
        .own_mods
        .retain(|m| m.file != file && m.file != new.file);
    record.own_mods.push(new);
    record.save(&c.meta)
}

#[tauri::command]
pub async fn mods_update(
    app: AppHandle,
    state: State<'_, AppState>,
    icons: State<'_, ModIcons>,
    id: String,
    file: String,
) -> AppResult<Vec<InstalledView>> {
    let _guard = OPS.lock().await;
    let c = ctx(&app, &state, &id)?;
    update_one(&app, &state, &c, &id, &file).await?;
    crate::client_cmds::spawn_sync(&app, &id);
    installed_view(&app, &state, &icons, &id, true).await
}

#[tauri::command]
pub async fn mods_update_all(
    app: AppHandle,
    state: State<'_, AppState>,
    icons: State<'_, ModIcons>,
    id: String,
) -> AppResult<Vec<InstalledView>> {
    let _guard = OPS.lock().await;
    let c = ctx(&app, &state, &id)?;
    let files: Vec<String> = mods::load_records(&c.meta)
        .into_iter()
        .chain(Record::load(&c.meta).own_mods)
        .map(|r| r.file)
        .collect();
    for f in files {
        update_one(&app, &state, &c, &id, &f).await?;
    }
    crate::client_cmds::spawn_sync(&app, &id);
    installed_view(&app, &state, &icons, &id, true).await
}

// ---- İkonlar (media://modicon/<id>) ----

fn mime(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xFF, 0xD8, 0xFF, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some("image/webp"),
        _ => None,
    }
}

fn image_response(bytes: Vec<u8>) -> Response<Vec<u8>> {
    match mime(&bytes) {
        Some(m) => Response::builder()
            .header("Content-Type", m)
            .header("Cache-Control", "max-age=86400")
            .body(bytes)
            .unwrap(),
        None => not_found(),
    }
}

fn not_found() -> Response<Vec<u8>> {
    Response::builder()
        .status(StatusCode::NOT_FOUND)
        .body(Vec::new())
        .unwrap()
}

pub fn is_icon_path(path: &str) -> Option<String> {
    let id = path.strip_prefix("/modicon/")?;
    (!id.is_empty() && id.len() <= 32 && id.chars().all(|c| c.is_ascii_alphanumeric()))
        .then(|| id.to_string())
}

/// Önbellekte varsa oradan, yoksa Modrinth CDN'inden indirip önbelleğe yazar.
pub async fn icon_response(app: &AppHandle, project_id: &str) -> Response<Vec<u8>> {
    let Ok(dir) = app
        .path()
        .app_data_dir()
        .map(|d| d.join("cache").join("modicons"))
    else {
        return not_found();
    };
    let file = dir.join(project_id);
    if let Ok(bytes) = std::fs::read(&file) {
        return image_response(bytes);
    }
    let url = app
        .state::<ModIcons>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(project_id)
        .cloned();
    let Some(url) = url.filter(|u| u.starts_with("https://cdn.modrinth.com/")) else {
        return not_found();
    };
    let http = app.state::<AppState>().http.clone();
    let Ok(resp) = http
        .get(&url)
        .send()
        .await
        .and_then(|r| r.error_for_status())
    else {
        return not_found();
    };
    if resp.content_length().is_some_and(|l| l as usize > ICON_MAX) {
        return not_found();
    }
    let Ok(bytes) = resp.bytes().await else {
        return not_found();
    };
    if bytes.len() > ICON_MAX || mime(&bytes).is_none() {
        return not_found();
    }
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(&file, &bytes);
    image_response(bytes.to_vec())
}

pub fn is_image_path(path: &str) -> Option<String> {
    let id = path.strip_prefix("/modimg/")?;
    (!id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'))
        .then(|| id.to_string())
}

/// Kartın büyük görseli: önbellekte küçültülmüş JPEG varsa o, yoksa CDN'den indirilip küçültülür.
/// İkinci açılışta diskten anında gelir.
pub async fn gallery_response(app: &AppHandle, project_id: &str) -> Response<Vec<u8>> {
    let Ok(dir) = app
        .path()
        .app_data_dir()
        .map(|d| d.join("cache").join("modimgs"))
    else {
        return not_found();
    };
    let file = dir.join(format!("{project_id}.jpg"));
    if let Ok(bytes) = std::fs::read(&file) {
        return image_response_bytes(bytes);
    }
    let url = app
        .state::<ModImages>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(project_id)
        .cloned();
    let Some(url) = url else {
        return not_found();
    };
    let http = app.state::<AppState>().http.clone();
    let Ok(resp) = http
        .get(&url)
        .send()
        .await
        .and_then(|r| r.error_for_status())
    else {
        return not_found();
    };
    if resp
        .content_length()
        .is_some_and(|l| l as usize > IMAGE_MAX)
    {
        return not_found();
    }
    let Ok(bytes) = resp.bytes().await else {
        return not_found();
    };
    if bytes.len() > IMAGE_MAX {
        return not_found();
    }
    let out = file.clone();
    // Galeri resimleri panelde büyük gösterilir; kart görselleri küçük.
    let max = if project_id
        .rsplit_once('_')
        .is_some_and(|(_, n)| n.ends_with('f'))
    {
        GALLERY_FULL
    } else if project_id.contains('_') {
        GALLERY_PREVIEW
    } else {
        IMAGE_PREVIEW
    };
    let made = tauri::async_runtime::spawn_blocking(move || {
        crate::covers::render_preview(&bytes, &out, max)
    })
    .await;
    match (made, std::fs::read(&file)) {
        (Ok(Ok(())), Ok(bytes)) => image_response_bytes(bytes),
        _ => not_found(),
    }
}

fn image_response_bytes(bytes: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .header("Content-Type", "image/jpeg")
        .header("Cache-Control", "max-age=604800")
        .body(bytes)
        .unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn version(id: &str, number: &str) -> Version {
        serde_json::from_str(&format!(
            r#"{{"id":"{id}","project_id":"minimap","version_number":"{number}","version_type":"release",
            "date_published":"2026-12-01T00:00:00Z","files":[]}}"#
        ))
        .unwrap()
    }

    fn own(file: &str, sha1: &str, version_id: &str) -> ModRecord {
        ModRecord {
            file: file.into(),
            sha1: sha1.into(),
            project_id: "minimap".into(),
            version_id: version_id.into(),
            dependency: false,
            title: Some("Minimap".into()),
            need: Some(ClientNeed::ClientOnly),
            managed: false,
        }
    }

    #[test]
    fn own_mods_show_version_and_update() {
        let old = own("minimap-1.0.jar", "aaa", "v1");
        let fresh = own("other-2.0.jar", "bbb", "w2");
        // Modrinth: eski dosyanın uygun en yenisi v2; diğerininki zaten kurulu olan.
        let latest = HashMap::from([
            ("aaa".to_string(), version("v2", "2.0")),
            ("bbb".to_string(), version("w2", "2.0")),
        ]);
        let versions = vec![version("v1", "1.0"), version("w2", "2.0")];
        let view = own_view(&[old, fresh], &[], &ModIcons::default(), &latest, &versions);
        assert_eq!(view[0].version_number.as_deref(), Some("1.0"));
        assert_eq!(view[0].update.as_deref(), Some("2.0"));
        assert!(view[0].own);
        assert_eq!(view[1].version_number.as_deref(), Some("2.0"));
        assert_eq!(view[1].update, None);
        // Ağ yoksa (boş sonuç) bugünkü gibi boş.
        let offline = own_view(
            &[own("m.jar", "aaa", "v1")],
            &[],
            &ModIcons::default(),
            &HashMap::new(),
            &[],
        );
        assert_eq!(offline[0].update, None);
        assert_eq!(offline[0].version_number, None);
    }

    fn hit(categories: &str) -> SearchHit {
        serde_json::from_str(&format!(
            r#"{{"project_id":"AANobbMI","slug":"x","title":"X","description":"","downloads":1,"icon_url":null,
            "client_side":"optional","featured_gallery":"https://cdn.modrinth.com/data/x.webp","categories":{categories}}}"#
        ))
        .unwrap()
    }

    #[test]
    fn libraries_show_no_card_image() {
        let (icons, images) = (ModIcons::default(), ModImages::default());
        assert!(
            hit_view(hit(r#"["fabric","library"]"#), false, &icons, &images)
                .image
                .is_none()
        );
        assert_eq!(
            hit_view(hit(r#"["fabric","adventure"]"#), false, &icons, &images)
                .image
                .as_deref(),
            Some("modimg/AANobbMI")
        );
    }

    #[test]
    fn image_paths() {
        assert_eq!(
            is_image_path("/modimg/AANobbMI").as_deref(),
            Some("AANobbMI")
        );
        assert!(is_image_path("/modimg/../x").is_none());
        assert!(is_image_path("/modimg/").is_none());
        assert!(is_image_path("/modicon/AANobbMI").is_none());
        assert_eq!(
            is_image_path("/modimg/AANobbMI_2").as_deref(),
            Some("AANobbMI_2")
        );
        assert!(is_image_path("/modimg/a%2Fb").is_none());
        let images = ModImages::default();
        assert_eq!(
            images.remember(
                "a1",
                Some(&"https://cdn.modrinth.com/data/a1/images/x.png".into())
            ),
            Some("modimg/a1".into())
        );
        // Yalnız Modrinth CDN'i: başka adresler kabul edilmez.
        assert_eq!(
            images.remember("a2", Some(&"https://example.com/x.png".into())),
            None
        );
    }

    #[test]
    fn clips_body_at_paragraph() {
        assert_eq!(clip_body("kısa".into(), 100), "kısa");
        let body = "Birinci paragraf.\n\nİkinci paragraf çok uzun bir metin.".to_string();
        let clipped = clip_body(body, 30);
        assert_eq!(clipped, "Birinci paragraf.\n\n…");
        // Paragraf yoksa karakter sınırından (çok baytlı harfin ortasından değil).
        let clipped = clip_body("ğğğğğ".into(), 5);
        assert!(clipped.starts_with("ğğ"));
    }

    #[test]
    fn icon_paths_and_mime() {
        assert_eq!(
            is_icon_path("/modicon/P7dR8mSH").as_deref(),
            Some("P7dR8mSH")
        );
        assert!(is_icon_path("/modicon/../x").is_none());
        assert!(is_icon_path("/modicon/").is_none());
        assert_eq!(mime(&[0x89, b'P', b'N', b'G', 0]), Some("image/png"));
        assert_eq!(mime(b"RIFF\0\0\0\0WEBPVP8"), Some("image/webp"));
        assert_eq!(mime(b"<svg"), None);
    }

    /// Canlı: Chunky (Fabric API ister) geçici klasöre kurulur, hash'ler doğrulanır,
    /// dosyalar Modrinth'te tanınır ve güncelleme kontrolü çalışır.
    #[tokio::test]
    #[ignore]
    async fn live_install_with_dependency() {
        let http = reqwest::Client::builder()
            .user_agent(crate::consts::USER_AGENT)
            .build()
            .unwrap();
        let base = std::env::temp_dir().join(format!("mcsm-modinstall-{}", uuid::Uuid::new_v4()));
        let (meta, content) = (base.join("meta"), base.join("mods"));
        let src = ModrinthSource {
            api: Modrinth::new(&http),
            kind: LoaderKind::Fabric,
            mc: "26.3",
        };
        let plan = mods::resolve(&src, "chunky", &HashSet::new())
            .await
            .unwrap();
        let ids: Vec<_> = plan
            .install
            .iter()
            .map(|p| p.version.project_id.as_str())
            .collect();
        println!("kurulacak: {ids:?}");
        assert!(
            ids.contains(&"P7dR8mSH"),
            "Fabric API bağımlılığı bulunmalı"
        );

        for pick in &plan.install {
            let rec = mods::download_into(&http, &meta, &content, &pick.version, None, |_, _| {})
                .await
                .unwrap();
            println!("kuruldu: {}", rec.file);
        }
        let files = mods::scan(&content);
        assert_eq!(files.len(), plan.install.len());
        let shas: Vec<String> = files.iter().map(|(_, s)| s.clone()).collect();
        let known = src.api.version_files(&shas).await.unwrap();
        assert_eq!(known.len(), files.len());
        let latest = src
            .api
            .latest_for(&shas, LoaderKind::Fabric, "26.3")
            .await
            .unwrap();
        assert_eq!(latest.len(), files.len());
        // Aynı sürümü ikinci kez kurmak indirme yapmadan geçer.
        mods::download_into(
            &http,
            &meta,
            &content,
            &plan.install[0].version,
            None,
            |_, _| panic!("indirmemeli"),
        )
        .await
        .unwrap();
    }

    /// Yalnız oyuncudaki modun eski sürümü: güncellemesi bulunur, yenisi ekstralarda eskisinin yerine iner.
    #[tokio::test]
    #[ignore]
    async fn live_own_mod_update() {
        let http = reqwest::Client::builder()
            .user_agent(crate::consts::USER_AGENT)
            .build()
            .unwrap();
        let api = Modrinth::new(&http);
        let base = std::env::temp_dir().join(format!("mcsm-ownupdate-{}", uuid::Uuid::new_v4()));
        let (meta, extras) = (base.join("meta"), base.join("meta").join(EXTRAS_DIR));
        let versions = api
            .project_versions("xaeros-minimap", LoaderKind::Fabric, "26.3")
            .await
            .unwrap();
        assert!(versions.len() >= 2, "en az iki sürüm gerekli");
        let old = mods::download_into(
            &http,
            &meta,
            &extras,
            versions.last().unwrap(),
            None,
            |_, _| {},
        )
        .await
        .unwrap();
        let latest = api
            .latest_for(std::slice::from_ref(&old.sha1), LoaderKind::Fabric, "26.3")
            .await
            .unwrap();
        let v = newer(&old, &latest).expect("güncelleme bulunmalı");
        println!("{} → {}", old.file, v.version_number);
        let new = mods::download_into(&http, &meta, &extras, v, Some(&old.file), |_, _| {})
            .await
            .unwrap();
        assert!(extras.join(&new.file).is_file());
        if new.file != old.file {
            assert!(!extras.join(&old.file).exists(), "eski dosya kalkmalı");
        }
        let _ = std::fs::remove_dir_all(&base);
    }
}
