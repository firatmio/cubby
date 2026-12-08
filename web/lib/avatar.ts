/**
 * GET /avatar/<hesap>/<sürüm> (vercel.json → /api/account?op=avatar&id=…&v=…): hesabın yüklediği skin (PNG). Hazır kafalar `/heads/preset-N.png`.
 * Adres sürümle değiştiği için uzun süre önbellekte kalabilir.
 */

import { skinOf } from "./accounts.js";
import { db } from "./db.js";
import { decodeBase64 } from "./meta.js";
import { LOOKUP_RULES, allowed } from "./store.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function avatarResponse(req: Request): Promise<Response> {
  if (!(await allowed(req, "avatar", LOOKUP_RULES))) return new Response(null, { status: 429 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const b64 = await skinOf(db(), id);
  const png = b64 ? decodeBase64(b64) : null;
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
