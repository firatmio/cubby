/**
 * GET /api/latest — sabit indiricinin (`CubbySetup.exe`) sorduğu uç: sitenin sunduğu son sürümün
 * (`latestFrom` ile aynı seçim: önce kararlı, yoksa deneme) kurulum adresi, minisign imzası ve boyutu.
 * İndirici imzayı doğrulamadan kurulumu çalıştırmaz. CDN'de 5 dk önbelleklenir.
 */

import { github } from "../lib/release.js";
import { REPO, fetchSignature, latestBody, latestInstallerRelease, type GhRelease } from "../lib/update.js";

const CACHE = "public, s-maxage=300, stale-while-revalidate=600";

const failed = () => new Response(null, { status: 502, headers: { "cache-control": "no-store" } });

export async function GET(): Promise<Response> {
  let releases: GhRelease[];
  try {
    const res = await github(`https://api.github.com/repos/${REPO}/releases?per_page=30`);
    if (!res.ok) return failed();
    releases = (await res.json()) as GhRelease[];
  } catch {
    return failed();
  }
  const release = latestInstallerRelease(releases);
  if (!release) return failed();

  const signature = await fetchSignature(release);
  if (signature === null) return failed();
  return new Response(JSON.stringify(latestBody(release, signature)), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": CACHE },
  });
}
