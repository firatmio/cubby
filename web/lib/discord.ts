/**
 * Cubby Discord botu: `POST /api/discord` (vercel.json → `/api/peek?discord=1`). Discord her komutu ve
 * düğmeyi imzalı bir istekle buraya gönderir, cevap aynı yanıtta döner. Bot sürekli çalışmaz, sunucuda
 * izni yoktur ve sitede gizli anahtarı tutulmaz; imza Discord'un verdiği açık anahtarla doğrulanır.
 *
 * Discord en çok 3 saniye bekler: sürüm bilgisi geç gelirse onsuz cevaplanır. Hesap komutları
 * (`/bağla`, `/profil`, …) veritabanına gider; önce "düşünüyor" denir, cevap arkadan aynı mesaja yazılır.
 */

import { BIRD_CODE } from "./bird.js";
import { normalizeCode } from "./code.js";
import type { AccountData } from "./discord-account.js";
import {
  APP_ID,
  GUILD_ID,
  EPHEMERAL,
  WORLD_CHANNELS,
  cardEnd,
  creditsMessage,
  downloadMessage,
  helpMessage,
  isTopic,
  linkMessage,
  notice,
  profileCard,
  questsMessage,
  versionMessage,
  worldCard,
  worldPreview,
  worldsMessage,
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
  account: AccountData;
  /** Yanıttan sonra sürecek iş. */
  background: (work: Promise<void>) => void;
  /** Ertelenen cevabı yazar; `token` etkileşimin kendi belirteci (15 dakika geçerli). */
  finish: (token: string, message: Message) => Promise<void>;
}

interface Interaction {
  type: number;
  token?: string;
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

/** Hesaba bakan komutlar; herkese açık cevap yalnız `/profil`de var. */
const ACCOUNT_COMMANDS = ["link", "profile", "myworlds", "quests", "credits"];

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
    if (i.type === 2 && i.token && ACCOUNT_COMMANDS.includes(i.data?.name ?? "")) {
      const token = i.token;
      const open = i.data?.name === "profile" && optionOf(i, "public") === true;
      deps.background(
        accountCommand(i, lang, user, open, deps)
          .catch((e) => {
            console.error("discord", e instanceof Error ? e.message : e);
            return notice(lang, "failed");
          })
          .then((m) => deps.finish(token, m))
          .catch((e) => console.error("discord finish", e instanceof Error ? e.message : e)),
      );
      return json({ type: 5, data: { flags: open ? 0 : EPHEMERAL } });
    }
    if (i.type === 2) return json(reply(await command(i, lang, user, deps)));
    if (i.type === 3) return json(await press(i, lang, user, deps));
  } catch (e) {
    console.error("discord", e instanceof Error ? e.message : e);
    return json(reply(notice(lang, "failed")));
  }
  return error("bad_request", 400);
}

const optionOf = (i: Interaction, name: string) => i.data?.options?.find((o) => o.name === name)?.value;

/** Ertelenen cevabı Discord'a yazar. Belirteç adreste olduğu için hiçbir yere yazdırılmaz. */
export async function finishReply(token: string, message: Message, http: typeof fetch = fetch): Promise<void> {
  const res = await http(`https://discord.com/api/v10/webhooks/${APP_ID}/${encodeURIComponent(token)}/messages/@original`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    // Görünürlük "düşünüyor" cevabında belirlendi; düzenlemede yalnız biçim bayrağı gönderilir.
    body: JSON.stringify({ ...message, flags: message.flags & ~EPHEMERAL }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) throw new Error(`reply ${res?.status ?? "network"}`);
}

async function accountCommand(i: Interaction, lang: Lang, user: string, open: boolean, deps: Deps): Promise<Message> {
  if (!(await deps.limit("discord-account", user, LOOKUP_RULES))) return notice(lang, "tooMany");
  const me = await deps.account.linked(user);
  const name = i.data?.name;
  if (name === "link") return linkMessage(lang, me, deps.origin);
  if (!me) return linkMessage(lang, null, deps.origin);
  switch (name) {
    case "profile": {
      const person = optionOf(i, "person");
      const other = typeof person === "string" && person !== user;
      const account = other ? await deps.account.linked(person) : me;
      if (!account) return notice(lang, "otherNotLinked");
      // Gizli profil yalnız sahibine, yalnız kendisi görecekse tam okunur.
      const p = await deps.account.profile(account.handle, !other && !open);
      if (p === "limited") return notice(lang, "tooMany");
      if (p.kind === "private") return notice(lang, other ? "otherPrivate" : "ownPrivate");
      if (p.kind !== "public") return notice(lang, "failed");
      return profileCard(lang, open, { ...p, worlds: p.worlds.length }, deps.origin);
    }
    case "myworlds":
      return worldsMessage(lang, await deps.account.worlds(me));
    case "quests":
      return questsMessage(lang, await deps.account.credits(me));
    case "credits":
      return creditsMessage(lang, await deps.account.credits(me));
  }
  return notice(lang, "failed");
}

async function command(i: Interaction, lang: Lang, user: string, deps: Deps): Promise<Message> {
  const option = (name: string) => optionOf(i, name);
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
      if (code === BIRD_CODE) return notice(lang, "bird");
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
