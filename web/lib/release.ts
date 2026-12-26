/**
 * Son sürüm: indirme düğmesi (sürüm ve boyut) ve `/api/download` yönlendirmesi. GitHub'a her istekte
 * gidilmez; Redis'te 10 dk saklanır.
 */

import { REPO, installerAssets, latestInstallerRelease, type GhRelease } from "./update.js";
import { redis } from "./store.js";

export interface LatestRelease {
  version: string;
  url: string;
  /** Bayt. */
  size: number;
  prerelease: boolean;
  /** Sürüm notları; Redis'teki eski kayıtlarda olmayabilir. */
  notes?: string;
}

const CACHE_KEY = "release:latest";
const CACHE_SECONDS = 10 * 60;

export function github(url: string, timeoutMs?: number): Promise<Response> {
  const headers: Record<string, string> = { "user-agent": "cubby-web", accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return fetch(url, { headers, signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined });
}

/** Önce kararlı sürüm; henüz yoksa deneme sürümü (şimdilik hepsi deneme). */
export function latestFrom(releases: GhRelease[]): LatestRelease | null {
  const r = latestInstallerRelease(releases);
  const exe = r && installerAssets(r)?.exe;
  if (!r || !exe) return null;
  return { version: r.tag_name.replace(/^v/i, ""), url: exe.browser_download_url, size: exe.size ?? 0, prerelease: r.prerelease, notes: r.body ?? "" };
}

export async function latestRelease(): Promise<LatestRelease | null> {
  try {
    const cached = await redis().get<LatestRelease>(CACHE_KEY);
    if (cached) return cached;
  } catch {
    /* Redis yoksa doğrudan GitHub */
  }
  try {
    const res = await github(`https://api.github.com/repos/${REPO}/releases?per_page=30`);
    if (!res.ok) return null;
    const latest = latestFrom((await res.json()) as GhRelease[]);
    if (latest) {
      // Önbelleğe yazamamak (Redis yok ya da hata) bulunan sürümü düşürmemeli.
      try {
        await redis().set(CACHE_KEY, latest, { ex: CACHE_SECONDS });
      } catch {
        /* önbelleksiz devam */
      }
    }
    return latest;
  } catch {
    return null;
  }
}

/** 12 MB gibi; boyut bilinmiyorsa boş. */
export function formatSize(bytes: number): string {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
