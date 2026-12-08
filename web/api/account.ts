/**
 * POST /api/account {payload, sig, png?}: uygulamanın Cubby hesabı işlemleri, cihazın iroh anahtarıyla
 * imzalı (`lib/signed.ts`). Eylemler `lib/account-api.ts`'te.
 * GET /api/avatar (→ `?op=avatar`): yüklenen skin (`lib/avatar.ts`).
 * Hobby planında fonksiyon sayısı sınırlı: hesapla ilgili uçlar bu dosyada toplanır.
 */

import { ACCOUNT_ACTIONS, runAction } from "../lib/account-api.js";
import { avatarResponse } from "../lib/avatar.js";
import { db } from "../lib/db.js";
import { error, json, readJson } from "../lib/http.js";
import { verifyPayload } from "../lib/signed.js";
import { ACCOUNT_RULES, allowed, redis } from "../lib/store.js";

const now = () => Math.floor(Date.now() / 1000);

export async function POST(req: Request): Promise<Response> {
  if (!(await allowed(req, "account", ACCOUNT_RULES))) return error("rate_limited", 429);
  // Skin (16 KB) base64'le ~22 KB.
  const body = await readJson(req, 24 * 1024);
  const p = await verifyPayload(body, now());
  if (typeof p === "string") return error(p, p === "bad_request" ? 400 : 401);
  if (!(ACCOUNT_ACTIONS as readonly string[]).includes(p.action)) return error("bad_request", 400);
  if (!(await redis().set(`nonce:account:${p.nonce}`, 1, { nx: true, ex: 600 }))) return error("replayed", 401);
  const r = await runAction(p, body!, { db: db(), kv: redis() });
  return json(r.body, r.status);
}

export async function GET(req: Request): Promise<Response> {
  if (new URL(req.url).searchParams.get("op") === "avatar") return avatarResponse(req);
  return error("not_found", 404);
}
