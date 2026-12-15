//! Modrinth API v2 (anahtarsız). Yalnız kullanılan alanlar; uç noktalar 2026-10-10'da canlı doğrulandı.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::error::{AppError, AppResult};
use crate::loaders::LoaderKind;

const API: &str = "https://api.modrinth.com/v2";
pub const PAGE: u32 = 20;

/// Modrinth'te bu sunucu türünün dosyalarını çalıştırabilen loader'lar.
pub fn loaders_for(kind: LoaderKind) -> &'static [&'static str] {
    match kind {
        LoaderKind::Fabric => &["fabric"],
        LoaderKind::Paper => &["paper", "bukkit", "spigot", "purpur"],
        LoaderKind::NeoForge => &["neoforge"],
        LoaderKind::Forge => &["forge"],
        // Quilt, Fabric modlarını da çalıştırır.
        LoaderKind::Quilt => &["quilt", "fabric"],
        LoaderKind::Vanilla => &[],
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Required,
    Optional,
    Unsupported,
    #[serde(other)]
    Unknown,
}

/// Oyuncunun (istemcinin) bu moda ihtiyacı. Modrinth'in `environment` alanından.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ClientNeed {
    /// Oyuncuda da kurulu olmalı, yoksa giremez (yeni blok/eşya ekleyen modlar).
    Required,
    /// Sunucuda tek başına çalışır ama bazı özellikleri (ekranlar, tuşlar) oyuncuda da kuruluysa görünür.
    Recommended,
    /// Yalnız sunucuda yeterli.
    None,
    /// Yalnız oyuncuda çalışır; sunucuya kurmak işe yaramaz.
    ClientOnly,
    Unknown,
}

pub fn client_need(environment: &[String], client_side: Side) -> ClientNeed {
    let has = |v: &str| environment.iter().any(|e| e == v);
    if has("client_and_server") || client_side == Side::Required && !has("client_only") {
        ClientNeed::Required
    } else if has("client_only") || has("client_only_server_optional") || has("singleplayer_only") {
        ClientNeed::ClientOnly
    } else if has("client_or_server_prefers_both") || has("server_only_client_optional") {
        ClientNeed::Recommended
    } else if has("server_only")
        || has("dedicated_server_only")
        || has("client_or_server")
        || client_side == Side::Unsupported
    {
        ClientNeed::None
    } else {
        ClientNeed::Unknown
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sort {
    Relevance,
    Downloads,
    Updated,
}

impl Sort {
    fn index(self) -> &'static str {
        match self {
            Self::Relevance => "relevance",
            Self::Downloads => "downloads",
            Self::Updated => "updated",
        }
    }
}

/// Keşfet'teki içerik türleri. Modlar sunucuya, paketler oyuncunun Minecraft'ına ya da dünyaya kurulur.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ContentKind {
    Mod,
    ResourcePack,
    Shader,
    DataPack,
    /// Mod paketi (`.mrpack`): bir dünyaya kurulmaz, yeni dünya olarak kurulur.
    Modpack,
}

impl ContentKind {
    /// Modrinth'te sürümlerin yükleyicileri (sürüm sorgusu ve güncelleme kontrolü için).
    pub fn loaders(self, world: LoaderKind) -> &'static [&'static str] {
        match self {
            Self::Mod => loaders_for(world),
            Self::ResourcePack => &["minecraft"],
            Self::Shader => &["iris", "optifine"],
            Self::DataPack => &["datapack"],
            Self::Modpack => &["fabric", "forge", "neoforge", "quilt"],
        }
    }

    /// İndirilecek dosyanın uzantısı.
    pub fn ext(self) -> &'static str {
        match self {
            Self::Mod => "jar",
            Self::Modpack => "mrpack",
            _ => "zip",
        }
    }
}

/// Kategori filtresi: `adventure,worldgen` tek bir VEYA grubu olur (biri yeterli);
/// `!library` gibi ünlemliler ayrı gruplarda dışlanır (`categories!=library`).
fn category_groups(c: &str) -> Vec<Vec<String>> {
    let mut any = Vec::new();
    let mut groups = Vec::new();
    for c in c.split(',').map(str::trim).filter(|c| !c.is_empty()) {
        match c.strip_prefix('!') {
            Some(not) => groups.push(vec![format!("categories!={not}")]),
            None => any.push(format!("categories:{c}")),
        }
    }
    if !any.is_empty() {
        groups.insert(0, any);
    }
    groups
}

/// Sürüm filtresi: `26.3` ya da geniş aramada `26.3,26.3.1` (biri yeterli).
fn version_group(mc: &str) -> Vec<String> {
    mc.split(',')
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(|v| format!("versions:{v}"))
        .collect()
}

/// Aynı sürüm ailesinin yayımlanmış öbür yamaları (`26.3` → `26.3.1`, `26.3.2`; `1.21.4` →
/// `1.21.5`…). `all`: Modrinth'in bildiği sürümler. Dünyanın kendi sürümü başta.
pub fn version_family(mc: &str, all: &[String]) -> Vec<String> {
    let family = |v: &str| -> Option<String> {
        let parts: Vec<&str> = v.split('.').collect();
        if parts.iter().any(|p| p.parse::<u32>().is_err()) {
            return None;
        }
        // Yeni numaralar (26.x): ilk iki parça; eski (1.x.y): ilk iki parça da aynı aileyi verir.
        (parts.len() >= 2).then(|| format!("{}.{}", parts[0], parts[1]))
    };
    let Some(mine) = family(mc) else {
        return vec![mc.to_string()];
    };
    let mut out = vec![mc.to_string()];
    for v in all {
        if v != mc && family(v).as_deref() == Some(mine.as_str()) {
            out.push(v.clone());
        }
    }
    out
}

/// Paketlerin arama filtresi: türü ve sürümü uyan projeler (+ kategori).
pub fn content_facets(
    content: ContentKind,
    world: LoaderKind,
    mc: &str,
    category: Option<&str>,
) -> String {
    let mut groups: Vec<Vec<String>> = match content {
        ContentKind::Mod => return facets(world, mc, category),
        ContentKind::ResourcePack => vec![vec!["project_type:resourcepack".into()]],
        ContentKind::Shader => vec![
            vec!["project_type:shader".into()],
            // Iris, OptiFine biçimli paketleri de çalıştırır.
            vec!["categories:iris".into(), "categories:optifine".into()],
        ],
        ContentKind::DataPack => vec![vec!["project_type:datapack".into()]],
        ContentKind::Modpack => return modpack_facets(category),
    };
    groups.push(version_group(mc));
    if let Some(c) = category {
        groups.extend(category_groups(c));
    }
    serde_json::to_string(&groups).expect("facet serileştirilemedi")
}

/// Mod paketleri: sunucuda çalışabilen ve Cubby'nin kurabildiği altyapılardan olanlar.
/// Sürüm filtresi yok; paket kendi sürümüyle yeni bir dünya olarak kurulur.
fn modpack_facets(category: Option<&str>) -> String {
    let mut groups: Vec<Vec<String>> = vec![
        vec!["project_type:modpack".into()],
        vec!["server_side:required".into(), "server_side:optional".into()],
        ContentKind::Modpack
            .loaders(LoaderKind::Vanilla)
            .iter()
            .map(|l| format!("categories:{l}"))
            .collect(),
    ];
    if let Some(c) = category {
        groups.extend(category_groups(c));
    }
    serde_json::to_string(&groups).expect("facet serileştirilemedi")
}

/// Arama filtresi: türüne ve sürümüne uyan projeler. Sunucu tarafı filtrelenmez: yalnız oyuncuda
/// çalışan modlar (Sodium, mini haritalar) da çıkar ve oyuncunun Minecraft'ına kurulur.
pub fn facets(kind: LoaderKind, mc: &str, category: Option<&str>) -> String {
    let mut groups = vec![
        loaders_for(kind)
            .iter()
            .map(|l| format!("categories:{l}"))
            .collect::<Vec<_>>(),
        version_group(mc),
    ];
    if let Some(c) = category {
        groups.extend(category_groups(c));
    }
    // Mod paketleri de aynı loader kategorilerini taşır; yalnız tek tek modlar/eklentiler gelsin.
    groups.push(vec![
        if kind == LoaderKind::Paper {
            "project_type:plugin"
        } else {
            "project_type:mod"
        }
        .into(),
    ]);
    serde_json::to_string(&groups).expect("facet serileştirilemedi")
}

#[derive(Debug, Clone, Deserialize)]
pub struct SearchHit {
    pub project_id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    pub downloads: u64,
    pub icon_url: Option<String>,
    pub client_side: Side,
    #[serde(default)]
    pub environment: Vec<String>,
    /// Öne çıkan galeri görseli (kartın büyük resmi).
    #[serde(default)]
    pub featured_gallery: Option<String>,
    /// Modrinth kategorileri (altyapılar dahil); `library` kütüphaneleri ayırır.
    #[serde(default)]
    pub categories: Vec<String>,
    /// İkondan çıkarılan baskın renk (RGB tamsayı).
    #[serde(default)]
    pub color: Option<u32>,
    #[serde(default)]
    pub author: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GalleryItem {
    pub url: String,
    /// Sıkıştırılmamış asıl görsel (tam ekran görüntüleyici için).
    #[serde(default)]
    pub raw_url: Option<String>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub featured: bool,
    #[serde(default)]
    pub ordering: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SearchResult {
    pub hits: Vec<SearchHit>,
    pub total_hits: u64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct License {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Project {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    #[serde(default)]
    pub body: String,
    pub downloads: u64,
    pub icon_url: Option<String>,
    pub client_side: Side,
    #[serde(default)]
    pub environment: Vec<String>,
    pub license: Option<License>,
    #[serde(default)]
    pub gallery: Vec<GalleryItem>,
    #[serde(default)]
    pub categories: Vec<String>,
    /// Son güncelleme (ISO 8601).
    #[serde(default)]
    pub updated: Option<String>,
    #[serde(default)]
    pub source_url: Option<String>,
    #[serde(default)]
    pub wiki_url: Option<String>,
    #[serde(default)]
    pub discord_url: Option<String>,
    #[serde(default)]
    pub issues_url: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DependencyType {
    Required,
    Optional,
    Incompatible,
    Embedded,
    #[serde(other)]
    Unknown,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Dependency {
    pub version_id: Option<String>,
    pub project_id: Option<String>,
    pub dependency_type: DependencyType,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Hashes {
    pub sha1: String,
    pub sha512: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct VersionFile {
    pub url: String,
    pub filename: String,
    pub primary: bool,
    pub hashes: Hashes,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VersionType {
    // Sıra önemli: küçük olan daha kararlı.
    Release,
    Beta,
    Alpha,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Version {
    pub id: String,
    pub project_id: String,
    pub version_number: String,
    pub version_type: VersionType,
    pub date_published: String,
    #[serde(default)]
    pub dependencies: Vec<Dependency>,
    pub files: Vec<VersionFile>,
    #[serde(default)]
    pub loaders: Vec<String>,
    #[serde(default)]
    pub game_versions: Vec<String>,
}

pub struct Modrinth<'a> {
    http: &'a reqwest::Client,
}

fn api_error(e: reqwest::Error) -> AppError {
    AppError::msg(tx!(
        "Modrinth'e ulaşılamadı: {e}",
        "Couldn't reach Modrinth: {e}"
    ))
}

impl<'a> Modrinth<'a> {
    pub fn new(http: &'a reqwest::Client) -> Self {
        Self { http }
    }

    async fn get<T: for<'de> Deserialize<'de>>(
        &self,
        path: &str,
        query: &[(&str, String)],
    ) -> AppResult<T> {
        self.http
            .get(format!("{API}{path}"))
            .query(query)
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(api_error)?
            .json()
            .await
            .map_err(api_error)
    }

    async fn post<T: for<'de> Deserialize<'de>>(
        &self,
        path: &str,
        body: serde_json::Value,
    ) -> AppResult<T> {
        self.http
            .post(format!("{API}{path}"))
            .json(&body)
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(api_error)?
            .json()
            .await
            .map_err(api_error)
    }

    pub async fn search(
        &self,
        kind: LoaderKind,
        mc: &str,
        query: &str,
        category: Option<&str>,
        sort: Sort,
        offset: u32,
    ) -> AppResult<SearchResult> {
        self.search_content(ContentKind::Mod, kind, mc, query, category, sort, offset)
            .await
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn search_content(
        &self,
        content: ContentKind,
        kind: LoaderKind,
        mc: &str,
        query: &str,
        category: Option<&str>,
        sort: Sort,
        offset: u32,
    ) -> AppResult<SearchResult> {
        self.get(
            "/search",
            &[
                ("query", query.to_string()),
                ("facets", content_facets(content, kind, mc, category)),
                ("index", sort.index().to_string()),
                ("offset", offset.to_string()),
                ("limit", PAGE.to_string()),
            ],
        )
        .await
    }

    /// Modrinth'in bildiği yayımlanmış Minecraft sürümleri (yeniden eskiye).
    pub async fn release_versions(&self) -> AppResult<Vec<String>> {
        #[derive(Deserialize)]
        struct Tag {
            version: String,
            version_type: String,
        }
        let tags: Vec<Tag> = self.get("/tag/game_version", &[]).await?;
        Ok(tags
            .into_iter()
            .filter(|t| t.version_type == "release")
            .map(|t| t.version)
            .collect())
    }

    pub async fn project(&self, id: &str) -> AppResult<Project> {
        self.get(&format!("/project/{}", encode(id)), &[]).await
    }

    pub async fn projects(&self, ids: &[String]) -> AppResult<Vec<Project>> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        self.get(
            "/projects",
            &[("ids", serde_json::to_string(ids).unwrap_or_default())],
        )
        .await
    }

    pub async fn versions(&self, ids: &[String]) -> AppResult<Vec<Version>> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        self.get(
            "/versions",
            &[("ids", serde_json::to_string(ids).unwrap_or_default())],
        )
        .await
    }

    pub async fn version(&self, id: &str) -> AppResult<Version> {
        self.get(&format!("/version/{}", encode(id)), &[]).await
    }

    /// Projenin bu tür ve sürüme uyan sürümleri (yeniden eskiye).
    pub async fn project_versions(
        &self,
        id: &str,
        kind: LoaderKind,
        mc: &str,
    ) -> AppResult<Vec<Version>> {
        self.project_versions_for(id, loaders_for(kind), mc).await
    }

    /// Projenin bu yükleyicilerle ve Minecraft sürümüyle uyumlu sürümleri.
    pub async fn project_versions_for(
        &self,
        id: &str,
        loaders: &[&str],
        mc: &str,
    ) -> AppResult<Vec<Version>> {
        let loaders = serde_json::to_string(loaders).unwrap_or_default();
        let versions = serde_json::to_string(&[mc]).unwrap_or_default();
        self.get(
            &format!("/project/{}/version", encode(id)),
            &[("loaders", loaders), ("game_versions", versions)],
        )
        .await
    }

    /// Projenin tüm sürümleri (yeniden eskiye; mod paketleri için).
    pub async fn all_versions(&self, id: &str) -> AppResult<Vec<Version>> {
        self.get(&format!("/project/{}/version", encode(id)), &[])
            .await
    }

    /// sha1 → sürüm (elle atılmış dosyaları tanımak için).
    pub async fn version_files(&self, sha1s: &[String]) -> AppResult<HashMap<String, Version>> {
        if sha1s.is_empty() {
            return Ok(HashMap::new());
        }
        self.post(
            "/version_files",
            json!({ "hashes": sha1s, "algorithm": "sha1" }),
        )
        .await
    }

    /// sha1 → bu tür ve sürüm için en yeni sürüm (güncelleme kontrolü).
    pub async fn latest_for(
        &self,
        sha1s: &[String],
        kind: LoaderKind,
        mc: &str,
    ) -> AppResult<HashMap<String, Version>> {
        self.latest_for_loaders(sha1s, loaders_for(kind), mc).await
    }

    pub async fn latest_for_loaders(
        &self,
        sha1s: &[String],
        loaders: &[&str],
        mc: &str,
    ) -> AppResult<HashMap<String, Version>> {
        if sha1s.is_empty() {
            return Ok(HashMap::new());
        }
        self.post(
            "/version_files/update",
            json!({ "hashes": sha1s, "algorithm": "sha1", "loaders": loaders, "game_versions": [mc] }),
        )
        .await
    }
}

/// Modrinth kimlikleri ve slug'lar yalnız güvenli karakterlerden oluşur; değilse istek yapılmaz.
fn encode(id: &str) -> String {
    if id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        id.to_string()
    } else {
        "_".into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn facets_by_kind() {
        let f: Vec<Vec<String>> =
            serde_json::from_str(&facets(LoaderKind::Paper, "26.3", Some("economy"))).unwrap();
        assert_eq!(
            f[0],
            vec![
                "categories:paper",
                "categories:bukkit",
                "categories:spigot",
                "categories:purpur"
            ]
        );
        assert_eq!(f[1], vec!["versions:26.3"]);
        assert_eq!(f[2], vec!["categories:economy"]);
        assert_eq!(f[3], vec!["project_type:plugin"]);
        let f: Vec<Vec<String>> =
            serde_json::from_str(&facets(LoaderKind::Fabric, "1.21.11", None)).unwrap();
        // Sunucu tarafı filtresi yok: yalnız oyuncuda çalışan modlar da aranır.
        assert_eq!(f.len(), 3);
        assert_eq!(f[0], vec!["categories:fabric"]);
        assert_eq!(f[2], vec!["project_type:mod"]);
        assert!(f.iter().flatten().all(|x| !x.starts_with("server_side")));
        // Geniş arama: birden çok sürüm tek VEYA grubu.
        let f: Vec<Vec<String>> =
            serde_json::from_str(&facets(LoaderKind::Fabric, "26.3,26.3.1", None)).unwrap();
        assert_eq!(f[1], vec!["versions:26.3", "versions:26.3.1"]);
    }

    #[test]
    fn version_family_keeps_patches_of_the_same_line() {
        let all: Vec<String> = [
            "26.4", "26.3.1", "26.3", "26.2", "1.21.11", "1.21.10", "25w14a",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        assert_eq!(version_family("26.3", &all), vec!["26.3", "26.3.1"]);
        assert_eq!(version_family("1.21.11", &all), vec!["1.21.11", "1.21.10"]);
        assert_eq!(version_family("25w14a", &all), vec!["25w14a"]);
    }

    #[test]
    fn several_categories_are_one_or_group() {
        let f: Vec<Vec<String>> = serde_json::from_str(&facets(
            LoaderKind::Fabric,
            "26.3",
            Some("adventure, worldgen,!library"),
        ))
        .unwrap();
        assert_eq!(f[2], vec!["categories:adventure", "categories:worldgen"]);
        assert_eq!(f[3], vec!["categories!=library"]);
    }

    #[test]
    fn gallery_raw_url_is_read() {
        let g: GalleryItem = serde_json::from_str(
            r#"{"url":"https://cdn.modrinth.com/a.webp","raw_url":"https://cdn.modrinth.com/a.png","title":"Köy","featured":true,"ordering":0}"#,
        )
        .unwrap();
        assert_eq!(g.raw_url.as_deref(), Some("https://cdn.modrinth.com/a.png"));
        assert_eq!(g.title.as_deref(), Some("Köy"));
    }

    #[test]
    fn facets_by_content() {
        let f = |c, cat| -> Vec<Vec<String>> {
            serde_json::from_str(&content_facets(c, LoaderKind::Fabric, "1.21.4", cat)).unwrap()
        };
        assert_eq!(
            f(ContentKind::ResourcePack, None)[0],
            vec!["project_type:resourcepack"]
        );
        assert_eq!(
            f(ContentKind::ResourcePack, None)[1],
            vec!["versions:1.21.4"]
        );
        let shader = f(ContentKind::Shader, Some("realistic"));
        assert_eq!(shader[1], vec!["categories:iris", "categories:optifine"]);
        assert_eq!(shader[3], vec!["categories:realistic"]);
        assert_eq!(
            f(ContentKind::DataPack, None)[0],
            vec!["project_type:datapack"]
        );
        // Modlar bugünkü filtreyle aynı.
        assert_eq!(f(ContentKind::Mod, None)[0], vec!["categories:fabric"]);
        assert_eq!(
            ContentKind::Shader.loaders(LoaderKind::Fabric),
            ["iris", "optifine"]
        );
        assert_eq!(
            ContentKind::Mod.loaders(LoaderKind::Quilt),
            ["quilt", "fabric"]
        );
        assert_eq!(ContentKind::DataPack.ext(), "zip");
        // Mod paketleri: sürüm filtresi yok, yalnız sunucuda çalışabilenler.
        let pack = f(ContentKind::Modpack, Some("adventure"));
        assert_eq!(pack[0], vec!["project_type:modpack"]);
        assert_eq!(
            pack[1],
            vec!["server_side:required", "server_side:optional"]
        );
        assert!(pack[2].contains(&"categories:neoforge".to_string()));
        assert_eq!(pack[3], vec!["categories:adventure"]);
        assert!(!pack.iter().flatten().any(|g| g.starts_with("versions:")));
        assert_eq!(ContentKind::Modpack.ext(), "mrpack");
    }

    #[test]
    fn client_need_from_environment() {
        let env = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        // Modrinth'teki gerçek değerler (2026-10-10).
        assert_eq!(
            client_need(&env(&["client_or_server_prefers_both"]), Side::Optional),
            ClientNeed::Recommended
        ); // JEI
        assert_eq!(
            client_need(&env(&["client_and_server"]), Side::Optional),
            ClientNeed::Required
        ); // Farmer's Delight
        assert_eq!(
            client_need(&env(&["server_only"]), Side::Optional),
            ClientNeed::None
        ); // Styled Chat
        assert_eq!(
            client_need(&env(&["client_or_server"]), Side::Optional),
            ClientNeed::None
        ); // FerriteCore
        assert_eq!(
            client_need(&env(&["client_only"]), Side::Required),
            ClientNeed::ClientOnly
        ); // Sodium
        assert_eq!(client_need(&[], Side::Required), ClientNeed::Required);
        assert_eq!(client_need(&[], Side::Optional), ClientNeed::Unknown);
    }

    #[test]
    fn version_type_order() {
        assert!(VersionType::Release < VersionType::Beta && VersionType::Beta < VersionType::Alpha);
    }

    #[test]
    fn unsafe_ids_are_neutralised() {
        assert_eq!(encode("P7dR8mSH"), "P7dR8mSH");
        assert_eq!(encode("fabric-api"), "fabric-api");
        assert_eq!(encode("../x"), "_");
    }

    #[tokio::test]
    #[ignore]
    async fn live_modrinth_search() {
        let http = reqwest::Client::builder()
            .user_agent(crate::consts::USER_AGENT)
            .build()
            .unwrap();
        let m = Modrinth::new(&http);
        let r = m
            .search(
                LoaderKind::Fabric,
                "26.3",
                "lithium",
                None,
                Sort::Relevance,
                0,
            )
            .await
            .unwrap();
        println!(
            "{} sonuç, ilk: {:?}",
            r.total_hits,
            r.hits.first().map(|h| &h.title)
        );
        assert!(r.hits.iter().any(|h| h.slug == "lithium"));
        let v = m
            .project_versions("lithium", LoaderKind::Fabric, "26.3")
            .await
            .unwrap();
        assert!(!v.is_empty());
    }
}
