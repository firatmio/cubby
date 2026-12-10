/**
 * Cubby hesabı. Hobby planında fonksiyon sayısı sınırlı: hesapla ilgili her şey bu dosyada.
 *
 * - POST /api/account {payload, sig, png?}: uygulamanın işlemleri, cihazın iroh anahtarıyla imzalı
 *   (`lib/signed.ts`); eylemler `lib/account-api.ts`'te.
 * - POST /api/account?op=…: webdeki formlar (`lib/web-account.ts`).
 * - GET: webdeki sayfalar (`/login`, `/account`, `/link/KOD`, `/auth/…`; vercel.json) ve
 *   `/avatar/<hesap>/<sürüm>` (`lib/avatar.ts`).
 */

import { ACCOUNT_ACTIONS, POLL_ACTIONS, runAction } from "../lib/account-api.js";
import { avatarResponse } from "../lib/avatar.js";
import { db } from "../lib/db.js";
import { error, json, readJson } from "../lib/http.js";
import { rememberLang } from "../lib/i18n.js";
import { verifyPayload } from "../lib/signed.js";
import { ACCOUNT_RULES, FRIEND_RULES, STATUS_RULES, WRITE_RULES, allowed, allowedKey, redis } from "../lib/store.js";
import { webGet, webPost } from "../lib/web-account.js";

const now = () => Math.floor(Date.now() / 1000);

export async function POST(req: Request): Promise<Response> {
  const op = new URL(req.url).searchParams.get("op");
  if (op) return webPost(req, op);
  // Skin (16 KB) base64'le ~22 KB.
  const body = await readJson(req, 24 * 1024);
  const p = await verifyPayload(body, now());
  if (typeof p === "string") return error(p, p === "bad_request" ? 400 : 401);
  if (!(ACCOUNT_ACTIONS as readonly string[]).includes(p.action)) return error("bad_request", 400);
  // Arkadaş listesi ve durum dakikada birkaç kez gelir: diğer işlemlerin sınırını tüketmesin.
  const poll = POLL_ACTIONS.includes(p.action);
  if (!(await allowed(req, poll ? "account-poll" : "account", poll ? STATUS_RULES : ACCOUNT_RULES))) {
    return error("rate_limited", 429);
  }
  if (!(await redis().set(`nonce:account:${p.nonce}`, 1, { nx: true, ex: 600 }))) return error("replayed", 401);
  // Kozmetik (al, giy): saatte 60; arkadaşlık istekleri ve davetler daha sıkı.
  const limit = (name: string, key: string) => allowedKey(name, key, name === "cosmetics" ? WRITE_RULES : FRIEND_RULES);
  const r = await runAction(p, body!, { db: db(), kv: redis(), limit });
  return json(r.body, r.status);
}

export async function GET(req: Request): Promise<Response> {
  const op = new URL(req.url).searchParams.get("op");
  if (op === "avatar") return avatarResponse(req);
  // `?lang=` ile seçilen dil sonraki sayfalarda (form gönderimleri dahil) da geçerli olsun.
  return rememberLang(req, await webGet(req, op));
}
