/**
 * GET /api/setup-ui — sabit indiricinin (`CubbySetup.exe`, 1. aşama) sorduğu uç: `installer` sürümündeki
 * arayüzlü kurulum programının (`CubbySetupUI.exe`, 2. aşama) adresi, minisign imzası ve boyutu.
 * İndirici imzayı güncelleme anahtarıyla doğrulamadan programı çalıştırmaz. CDN'de 5 dk önbelleklenir.
 */

import { github } from "../lib/release.js";
import { REPO, SETUP_TAG, fetchSigText, setupUiAssets, setupUiBody, type GhRelease } from "../lib/update.js";

const CACHE = "public, s-maxage=300, stale-while-revalidate=600";

const failed = () => new Response(null, { status: 502, headers: { "cache-control": "no-store" } });

export async function GET(): Promise<Response> {
  let release: GhRelease;
  try {
    const res = await github(`https://api.github.com/repos/${REPO}/releases/tags/${SETUP_TAG}`);
    if (!res.ok) return failed();
    release = (await res.json()) as GhRelease;
  } catch {
    return failed();
  }
  const assets = setupUiAssets(release);
  if (!assets) return failed();

  const signature = await fetchSigText(assets.sig);
  if (signature === null) return failed();
  return new Response(JSON.stringify(setupUiBody(assets.exe, signature)), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": CACHE },
  });
}
