/** Güncelleme ucu için saf işlevler: kanala göre GitHub sürümü seçimi ve semver karşılaştırma. */

export const REPO = "firatmio/cubby";

export interface GhAsset {
  id?: number;
  name: string;
  browser_download_url: string;
  size?: number;
}

export interface GhRelease {
  tag_name: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  assets: GhAsset[];
}

export type Channel = "stable" | "beta";

type Parsed = { core: [number, number, number]; pre: (string | number)[] };

/** `v0.2.0-beta.1` → { core: [0,2,0], pre: ["beta", 1] }; geçersizse null. */
export function parseVersion(v: string): Parsed | null {
  const m = v.trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  const pre = m[4] ? m[4].split(".").map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : [];
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre };
}

/** Semver sırası: a < b → negatif. Ön sürüm, aynı çekirdekli kararlı sürümden küçüktür. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    if (typeof p === "number" && typeof q === "number") return p - q;
    if (typeof p === "number") return -1;
    if (typeof q === "number") return 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

/** Kurulum dosyası ve imzası (Windows x64 NSIS). */
export function installerAssets(r: GhRelease): { exe: GhAsset; sig: GhAsset } | null {
  const exe = r.assets.find((a) => /_x64-setup\.exe$/i.test(a.name));
  const sig = exe && r.assets.find((a) => a.name === `${exe.name}.sig`);
  return exe && sig ? { exe, sig } : null;
}

/** Kanalın en yeni, kurulabilir sürümü: kararlıda pre-release'ler sayılmaz, taslaklar hiç sayılmaz. */
export function pickRelease(releases: GhRelease[], channel: Channel): GhRelease | null {
  return (
    releases
      .filter((r) => !r.draft && (channel === "beta" || !r.prerelease))
      .filter((r) => parseVersion(r.tag_name) && installerAssets(r))
      .sort((a, b) => compareVersions(b.tag_name, a.tag_name))[0] ?? null
  );
}

/** Sitenin sunduğu sürüm: önce kararlı, henüz yoksa deneme (şimdilik hepsi deneme). */
export function latestInstallerRelease(releases: GhRelease[]): GhRelease | null {
  return pickRelease(releases, "stable") ?? pickRelease(releases, "beta");
}

/** Kurulum dosyasının minisign imzası (`.sig` içeriği); inmezse null. */
export async function fetchSignature(r: GhRelease): Promise<string | null> {
  const sig = installerAssets(r)?.sig;
  return sig ? fetchSigText(sig) : null;
}

/** Bir `.sig` ekinin içeriği; inmezse null. */
export async function fetchSigText(sig: GhAsset): Promise<string | null> {
  try {
    const res = await fetch(sig.browser_download_url, { headers: { "user-agent": "cubby-update" } });
    return res.ok ? (await res.text()).trim() : null;
  } catch {
    return null;
  }
}

/** `/api/latest` yanıtı: sabit indirici (`CubbySetup.exe`) bununla gerçek kurulumu indirip doğrular. */
export function latestBody(r: GhRelease, signature: string) {
  const exe = installerAssets(r)!.exe;
  return {
    version: r.tag_name.replace(/^v/i, ""),
    url: exe.browser_download_url,
    signature: signature.trim(),
    size: exe.size ?? 0,
  };
}

/** İndiricinin durduğu sabit GitHub sürümü (`CubbySetup.exe` ve arayüzü). */
export const SETUP_TAG = "installer";
/** 2. aşama: Cubby'nin kendi arayüzüyle kurulum. Güncelleme anahtarıyla imzalı. */
export const SETUP_UI_NAME = "CubbySetupUI.exe";

/** `installer` sürümündeki arayüz programı ve imzası. */
export function setupUiAssets(r: GhRelease): { exe: GhAsset; sig: GhAsset } | null {
  const exe = r.assets.find((a) => a.name === SETUP_UI_NAME);
  const sig = r.assets.find((a) => a.name === `${SETUP_UI_NAME}.sig`);
  return exe && sig ? { exe, sig } : null;
}

/**
 * `/api/setup-ui` yanıtı: sabit indirici bununla arayüz programını indirip doğrular. Sürüm adı ekin
 * kimliği: her yüklemede değişir, geçici dosya adı da böylece eskisiyle karışmaz.
 */
export function setupUiBody(exe: GhAsset, signature: string) {
  return {
    version: `ui-${exe.id ?? 0}`,
    url: exe.browser_download_url,
    signature: signature.trim(),
    size: exe.size ?? 0,
  };
}

/** Tauri güncelleyicisinin beklediği yanıt (dinamik sunucu biçimi). */
export function updateBody(r: GhRelease, signature: string) {
  return {
    version: r.tag_name.replace(/^v/i, ""),
    notes: r.body ?? "",
    pub_date: r.published_at ?? undefined,
    url: installerAssets(r)!.exe.browser_download_url,
    signature: signature.trim(),
  };
}
