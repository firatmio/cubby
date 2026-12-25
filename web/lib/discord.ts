/**
 * Cubby Discord botu: `POST /api/discord` (vercel.json → `/api/peek?discord=1`). Discord her komutu ve
 * düğmeyi imzalı bir istekle buraya gönderir, cevap aynı yanıtta döner. Bot sürekli çalışmaz, sunucuda
 * izni yoktur ve sitede gizli anahtarı tutulmaz; imza Discord'un verdiği açık anahtarla doğrulanır.
 *
 * Discord en çok 3 saniye bekler: hesap veritabanına gidilmez, sürüm bilgisi geç gelirse onsuz cevaplanır.
 */

import { normalizeCode } from "./code.js";
import {
  GUILD_ID,
  WORLD_CHANNELS,
  cardEnd,
  downloadMessage,
  helpMessage,
  isTopic,
  notice,
  versionMessage,
  worldCard,
  worldPreview,
  wrongChannel,
  type Message,
} from "./discord-ui.js";
import { error, json } from "./http.js";
import type { Lang } from "./i18n.js";
import type { InvitePreview } from "./preview.js";
import type { LatestRelease } from "./release.js";
import { LOOKUP_RULES, type Window } from "./store.js";

/** Uygulamanın açık anahtarı (Developer Portal › General Information › Public Key); gizli değil. */
export const PUBLIC_KEY = "efa4f55f82a334f089c8841dcbf4c76b7d6af3de93cd4cd70cfb368a54931ffe";

const MAX_BODY = 64 * 1024;
const RELEASE_WAIT_MS = 1800;
/** Yenile düğmesi, kart başına. */
const REFRESH_RULES: [number, Window][] = [[6, "1 m"]];

export interface Deps {
  publicKey: string;
  origin: string;
  /** Unix saniye. */
  now: number;
  preview: (code: string) => Promise<InvitePreview | null>;
  release: () => Promise<LatestRelease | null>;
  limit: (name: string, key: string, rules: [number, Window][]) => Promise<boolean>;
  /** Anahtar ilk kez görülüyorsa true (bir saat hatırlanır). */
  once: (key: string) => Promise<boolean>;
}

interface Interaction {
  type: number;
  guild_id?: string;
  channel_id?: string;
  channel?: { parent_id?: string | null };
  locale?: string;
  member?: { user?: { id?: string } };
  message?: { id?: string };
  data?: { name?: string; custom_id?: string; options?: { name: string; value?: unknown }[] };
}

const fromHex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

export async function verifySignature(publicKey: string, signature: string | null, timestamp: string | null, body: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/i.test(publicKey) || !signature || !timestamp || !/^[0-9a-f]{128}$/i.test(signature)) return false;
  try {
    const key = await crypto.subtle.importKey("raw", fromHex(publicKey), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, fromHex(signature), new TextEncoder().encode(timestamp + body));
  } catch {
    return false;
  }
}

/** Yazılan kod ya da yapıştırılan bağlantı (`src/lib/inviteCode.ts` ile aynı biçimler). */
export function codeFrom(input: string): string | null {
  const s = input.trim();
  const m = s.match(/\/join\/([A-Za-z0-9-]{6,7})(?:[/?#]|$)/) ?? s.match(/[?&](?:code|c)=([A-Za-z0-9-]{6,7})(?:&|#|$)/);
  return normalizeCode(m ? m[1] : s);
}

const reply = (data: Message) => ({ type: 4, data });
/** Düğmenin bulunduğu mesajı değiştirir. */
const replace = (data: Message) => ({ type: 7, data });

const within = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export async function handleDiscord(req: Request, deps: Deps): Promise<Response> {
  const body = await req.text().catch(() => "");
  const ok = await verifySignature(deps.publicKey, req.headers.get("x-signature-ed25519"), req.headers.get("x-signature-timestamp"), body);
  if (!ok) return error("bad_signature", 401);
  if (body.length > MAX_BODY) return error("too_large", 413);
  let i: Interaction;
  try {
    i = JSON.parse(body) as Interaction;
  } catch {
    return error("bad_request", 400);
  }
  if (i.type === 1) return json({ type: 1 });

  const lang: Lang = i.locale?.startsWith("tr") ? "tr" : "en";
  const user = i.member?.user?.id;
  if (i.guild_id !== GUILD_ID || !user) return json(reply(notice(lang, "onlyHere")));
  try {
    if (i.type === 2) return json(reply(await command(i, lang, user, deps)));
    if (i.type === 3) return json(await press(i, lang, user, deps));
  } catch (e) {
    console.error("discord", e instanceof Error ? e.message : e);
    return json(reply(notice(lang, "failed")));
  }
  return error("bad_request", 400);
}

async function command(i: Interaction, lang: Lang, user: string, deps: Deps): Promise<Message> {
  const option = (name: string) => i.data?.options?.find((o) => o.name === name)?.value;
  const open = option("public") === true;
  switch (i.data?.name) {
    case "download":
      return downloadMessage(lang, open, await within(deps.release(), RELEASE_WAIT_MS), deps.origin);
    case "version":
      return versionMessage(lang, open, await within(deps.release(), RELEASE_WAIT_MS), deps.origin);
    case "help": {
      const topic = option("topic");
      return isTopic(topic) ? helpMessage(lang, open, topic) : notice(lang, "failed");
    }
    case "world": {
      if (!inWorldChannel(i)) return wrongChannel(lang);
      const code = codeFrom(String(option("code") ?? ""));
      if (!code) return notice(lang, "badCode");
      if (!(await deps.limit("discord-lookup", user, LOOKUP_RULES))) return notice(lang, "tooMany");
      const p = await deps.preview(code);
      return p ? worldPreview(lang, p, { code, origin: deps.origin, now: deps.now }) : notice(lang, "notFound");
    }
    default:
      return notice(lang, "failed");
  }
}

const inWorldChannel = (i: Interaction) =>
  [i.channel_id, i.channel?.parent_id].some((c) => !!c && WORLD_CHANNELS.includes(c));

async function press(i: Interaction, lang: Lang, user: string, deps: Deps): Promise<{ type: number; data: Message }> {
  // Paylaşılmış kart, kim basarsa bassın paylaşanın dilinde kalır.
  const [action, rawCode, sharer = "", rawLang] = (i.data?.custom_id ?? "").split(":");
  const code = normalizeCode(rawCode);
  const messageId = i.message?.id;
  if (!code || !messageId) return reply(notice(lang, "failed"));
  const cardLang: Lang = rawLang === "en" ? "en" : "tr";
  const o = { code, origin: deps.origin, now: deps.now };

  if (action === "remove") return user === sharer ? replace(cardEnd(cardLang, "removed")) : reply(notice(lang, "notYours"));

  if (action === "refresh") {
    if (!(await deps.limit("discord-refresh", messageId, REFRESH_RULES))) return reply(notice(lang, "tooMany"));
    const p = await deps.preview(code);
    return replace(p ? worldCard(cardLang, p, o, sharer) : cardEnd(cardLang, "gone"));
  }

  if (action === "share") {
    if (!inWorldChannel(i)) return reply(wrongChannel(lang));
    if (!(await deps.limit("discord-lookup", user, LOOKUP_RULES))) return reply(notice(lang, "tooMany"));
    const p = await deps.preview(code);
    if (!p) return reply(notice(lang, "notFound"));
    if (!(await deps.once(`discord:shared:${messageId}`))) return reply(notice(lang, "already"));
    return reply(worldCard(lang, p, o, user));
  }
  return reply(notice(lang, "failed"));
}
