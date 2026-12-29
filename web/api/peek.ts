/**
 * GET /api/peek?code=… → {invite: InvitePreview}: sitedeki Katıl sayfası yazılan kodun dünyasını
 * gösterir. Kod tahmini için kullanılmasın diye davet sayfasıyla aynı sınır.
 * POST /api/discord (vercel.json → `?discord=1`): Discord botunun komutları (`lib/discord.ts`); 12 işlev
 * sınırı yüzünden burada, davet özetini zaten bu işlev veriyor.
 * /api/youtube (vercel.json → `?youtube=1`): yeni video haberi ve günlük iş (`lib/youtube.ts`); aynı sınır yüzünden burada.
 * /merhaba.png (vercel.json → `?hello=1`): Discord'a yeni gelen için karşılama kartı (`lib/hello.ts`); aynı sınır.
 */

import { waitUntil } from "@vercel/functions";
import { BIRD_CODE, BIRD_PATH } from "../lib/bird.js";
import { db } from "../lib/db.js";
import { accountData } from "../lib/discord-account.js";
import { PUBLIC_KEY, finishReply, handleDiscord } from "../lib/discord.js";
import { statusLine } from "../lib/html.js";
import { helloResponse } from "../lib/hello.js";
import { error, json, originOf } from "../lib/http.js";
import { codeOf } from "../lib/owned.js";
import { loadPreview } from "../lib/preview.js";
import { latestRelease } from "../lib/release.js";
import { LOOKUP_RULES, allowed, allowedKey, redis } from "../lib/store.js";
import { viewerOf } from "../lib/viewer.js";
import { confirmSubscription, handleDaily, handlePing, type Deps as YoutubeDeps } from "../lib/youtube.js";

const youtubeDeps = (req: Request): YoutubeDeps => ({
  webhook: process.env.DISCORD_NEWS_WEBHOOK,
  cronSecret: process.env.CRON_SECRET,
  callback: "https://cubby.quacomes.com/api/youtube",
  fetch,
  claim: async (id) => (await redis().set(`yt:${id}`, 1, { nx: true })) === "OK",
  release: async (id) => void (await redis().del(`yt:${id}`)),
  limit: () => allowed(req, "youtube", [[30, "1 m"]]),
});

export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  if (q.has("youtube")) return q.has("daily") ? handleDaily(req, youtubeDeps(req)) : confirmSubscription(q);
  if (q.has("hello")) return (await allowed(req, "hello", [[120, "1 m"]])) ? helloResponse(q) : new Response(null, { status: 429 });
  const code = codeOf(req);
  if (!code) return error("not_found", 404);
  if (code === BIRD_CODE) return json({ code, go: BIRD_PATH });
  if (!(await allowed(req, "lookup", LOOKUP_RULES))) return error("rate_limited", 429);
  const invite = await loadPreview(code, { viewer: await viewerOf(req) });
  if (!invite) return error("not_found", 404);
  // Durum satırı iki dilde hazır gelir; Katıl kartı dili değişince yenisini seçer.
  const line = { tr: statusLine("tr", invite.status, invite.shared, invite.mine), en: statusLine("en", invite.status, invite.shared, invite.mine) };
  return json({ code, invite: { ...invite, line } });
}

export async function POST(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  if (q.has("youtube")) return handlePing(req, youtubeDeps(req));
  if (!q.has("discord")) return error("not_found", 404);
  return handleDiscord(req, {
    publicKey: PUBLIC_KEY,
    origin: originOf(req),
    now: Math.floor(Date.now() / 1000),
    preview: (code) => loadPreview(code, { profile: false }),
    release: latestRelease,
    limit: allowedKey,
    once: async (key) => (await redis().set(key, 1, { nx: true, ex: 3600 })) === "OK",
    account: accountData(db(), redis()),
    background: waitUntil,
    finish: finishReply,
  });
}
