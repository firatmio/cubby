/**
 * GET /download/windows : sabit küçük indiriciye (`CubbySetup.exe`) yönlendirir; dosya hiç değişmediği
 * için SmartScreen itibarı onda birikir, indirici de son sürümü `/api/latest`'ten alıp kurar.
 * GET /download/windows/full (`?full=1`) : son tam kurulum dosyasına (bulunamazsa sürümler sayfası).
 */

import { DOWNLOAD_URL, INSTALLER_URL } from "../lib/html.js";
import { latestRelease } from "../lib/release.js";

const to = (location: string) => new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });

export async function GET(req: Request): Promise<Response> {
  if (new URL(req.url).searchParams.get("full") !== "1") return to(INSTALLER_URL);
  const latest = await latestRelease();
  return to(latest?.url ?? DOWNLOAD_URL);
}
