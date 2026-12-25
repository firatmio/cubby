/**
 * GET /avatar/<hesap>/<sürüm> (vercel.json → /api/account?op=avatar&id=…&v=…): hesabın yüklediği skin (PNG). Hazır kafalar `/heads/preset-N.png`.
 * GET /face/<hesap>/<sürüm>: aynı skin'in yalnız yüzü (Discord kartı için). Hazır kafaların yüzü `/heads/face-N.png`.
 * Adres sürümle değiştiği için uzun süre önbellekte kalabilir.
 */

import { skinOf, type Account } from "./accounts.js";
import { db } from "./db.js";
import { facePng } from "./face.js";
import { PRESETS } from "./handle.js";
import { decodeBase64 } from "./meta.js";
import { LOOKUP_RULES, allowed } from "./store.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function avatarResponse(req: Request): Promise<Response> {
  if (!(await allowed(req, "avatar", LOOKUP_RULES))) return new Response(null, { status: 429 });
  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const b64 = await skinOf(db(), id);
  const skin = b64 ? decodeBase64(b64) : null;
  const png = skin && q.has("face") ? facePng(skin) : skin;
  if (!png) return new Response(null, { status: 404 });
  return new Response(png as BodyInit, {
    headers: {
      "content-type": "image/png",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "access-control-allow-origin": "*",
    },
  });
}

export const presetUrl = (n: number) => `/heads/preset-${n}.png`;

/** Hesabın avatarının adresi (göreli): hazır kafa ya da yüklenen skin. */
export function avatarUrl(a: Pick<Account, "id" | "avatar" | "avatarVersion">): string {
  if (a.avatar === "skin") return `/avatar/${a.id}/${a.avatarVersion}`;
  const n = Number(a.avatar.split(":")[1] ?? 0);
  return presetUrl(Number.isInteger(n) && n >= 0 && n < PRESETS ? n : 0);
}

/** Yüzün kendisi (skin dokusu değil): Discord gibi kırpamayan yerler için. */
export const faceUrl = (a: Pick<Account, "id" | "avatar" | "avatarVersion">): string =>
  avatarUrl(a).replace(/^\/avatar\//, "/face/").replace("/preset-", "/face-");
