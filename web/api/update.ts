/**
 * Güncelleme ve kurulum uçları (Vercel'in ücretsiz planındaki 12 işlev sınırı yüzünden tek işlevde):
 *
 * - GET /api/update?channel=stable|beta&target=…&arch=…&current=… — Cubby'nin güncelleme ucu. Kanalın
 *   en yeni sürümü `current`'tan yeniyse Tauri'nin beklediği JSON'u, değilse 204 döner.
 * - GET /api/latest (vercel.json → `?what=latest`) — arayüzlü kurulumun (`CubbySetupUI.exe`) sorduğu:
 *   sitenin sunduğu son Cubby sürümünün (önce kararlı, yoksa deneme) kurulum adresi, imzası, boyutu.
 * - GET /api/setup-ui (vercel.json → `?what=ui`) — sabit indiricinin (`CubbySetup.exe`) sorduğu:
 *   `installer` sürümündeki `CubbySetupUI.exe`'nin adresi, imzası ve boyutu.
 *
 * Kurulumlar imzayı güncelleme anahtarıyla doğrulamadan dosyayı çalıştırmaz. Yanıtlar CDN'de 5 dk
 * önbelleklenir (GitHub hız sınırına takılmasın).
 */

import { github } from "../lib/release.js";
import {
  REPO,
  SETUP_TAG,
  compareVersions,
  fetchSigText,
  fetchSignature,
  latestBody,
  latestInstallerRelease,
  pickRelease,
  setupUiAssets,
  setupUiBody,
  updateBody,
  type Channel,
  type GhRelease,
} from "../lib/update.js";

const CACHE = "public, s-maxage=300, stale-while-revalidate=600";

const failed = () => new Response(null, { status: 502, headers: { "cache-control": "no-store" } });
const noUpdate = () => new Response(null, { status: 204, headers: { "cache-control": CACHE } });
const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": CACHE },
  });

async function ghJson<T>(path: string): Promise<T | null> {
  try {
    const res = await github(`https://api.github.com/repos/${REPO}/${path}`);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function setupUi(): Promise<Response> {
  const release = await ghJson<GhRelease>(`releases/tags/${SETUP_TAG}`);
  const assets = release && setupUiAssets(release);
  if (!assets) return failed();
  const signature = await fetchSigText(assets.sig);
  return signature === null ? failed() : json(setupUiBody(assets.exe, signature));
}

async function latest(): Promise<Response> {
  const releases = await ghJson<GhRelease[]>("releases?per_page=30");
  const release = releases && latestInstallerRelease(releases);
  if (!release) return failed();
  const signature = await fetchSignature(release);
  return signature === null ? failed() : json(latestBody(release, signature));
}

async function update(q: URLSearchParams): Promise<Response> {
  const channel: Channel = q.get("channel") === "beta" ? "beta" : "stable";
  const current = q.get("current") ?? "";
  // Şimdilik yalnız Windows x64 derleniyor.
  if (q.get("target") !== "windows" || (q.get("arch") ?? "x86_64") !== "x86_64") return noUpdate();

  const releases = await ghJson<GhRelease[]>("releases?per_page=30");
  if (!releases) return failed();
  const release = pickRelease(releases, channel);
  if (!release || compareVersions(release.tag_name, current) <= 0) return noUpdate();

  const signature = await fetchSignature(release);
  return signature === null ? failed() : json(updateBody(release, signature));
}

export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const what = q.get("what");
  if (what === "ui") return setupUi();
  if (what === "latest") return latest();
  return update(q);
}
