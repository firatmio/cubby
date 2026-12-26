/**
 * Cubby App kanalında yeni video herkese açılınca Discord'da #announcements'a Cubby adıyla yazar.
 *
 * YouTube'un habercisi (PubSubHubbub) `/api/youtube`'a istek atar. Habere güvenilmez, yalnız "şimdi bak"
 * demektir: duyurulacak videolar YouTube'un kendi akışından okunur, sahte istek kanala bir şey yazdıramaz.
 * Liste dışı video akışta görünmez. Günlük iş (vercel.json › schedules) aboneliği yeniler ve kaçan varsa duyurur.
 */

import { error, json } from "./http.js";

export const CHANNEL_ID = "UCoXaxgRmGN0CxlAgg1BF3VA";
export const TOPIC = `https://www.youtube.com/xml/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const FEED = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const HUB = "https://pubsubhubbub.appspot.com/subscribe";
const MAX_BODY = 64 * 1024;
const TIMEOUT_MS = 8000;

export interface Video {
  id: string;
  title: string;
}

export interface Deps {
  /** #announcements webhook'u (gizli); yoksa hiçbir video duyurulmuş sayılmaz. */
  webhook: string | undefined;
  /** Günlük işin gizli anahtarı (`CRON_SECRET`). */
  cronSecret: string | undefined;
  /** YouTube'un haber göndereceği adres. */
  callback: string;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** Video ilk kez alınıyorsa true; kalıcıdır, aynı video ikinci kez duyurulmaz. */
  claim: (id: string) => Promise<boolean>;
  /** Gönderilemeyen videoyu geri bırakır, sonra yeniden denenir. */
  release: (id: string) => Promise<void>;
  limit: () => Promise<boolean>;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function unescapeXml(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[name] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/** Akıştaki videolar, eskiden yeniye. */
export function videosIn(xml: string): Video[] {
  const videos: Video[] = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = /<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(entry)?.[1];
    const title = /<title>([\s\S]*?)<\/title>/.exec(entry)?.[1];
    if (id && title) videos.push({ id, title: unescapeXml(title).replace(/\s+/g, " ").trim() });
  }
  return videos.reverse();
}

export function videoMessage(v: Video) {
  // Başlık bağlantı metni olur: biçim işaretleri ve köşeli ayraçlar kaçışlanır.
  const title = v.title.replace(/[\\*_~`|[\]()<>#]/g, "\\$&");
  return {
    username: "Cubby",
    allowed_mentions: { parse: [] },
    content: `## New video\n**[${title}](https://www.youtube.com/watch?v=${v.id})**`,
  };
}

/** Akıştaki duyurulmamış videoları duyurur. Akışta olanların kimliklerini döndürür; bir şey ters giderse hata atar. */
async function announceNew(d: Deps): Promise<string[]> {
  if (!d.webhook) throw new Error("webhook yok");
  const res = await d.fetch(FEED, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`akış ${res.status}`);
  const videos = videosIn(await res.text());
  for (const v of videos) {
    if (!(await d.claim(v.id))) continue;
    try {
      const sent = await d.fetch(`${d.webhook}?wait=true`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(videoMessage(v)),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!sent.ok) throw new Error(`Discord ${sent.status}`);
    } catch (e) {
      await d.release(v.id);
      throw e;
    }
  }
  return videos.map((v) => v.id);
}

/** Webhook adresi hata metnine karışabilir; günlüğe yalnız kısa neden yazılır. */
const reason = (e: unknown, d: Deps) => {
  const text = e instanceof Error ? e.message : "bilinmiyor";
  return d.webhook ? text.replaceAll(d.webhook, "…") : text;
};

/** YouTube aboneliği doğrular: yalnız kendi kanalımıza abone oluruz, iptal isteği onaylanmaz. */
export function confirmSubscription(q: URLSearchParams): Response {
  const challenge = q.get("hub.challenge") ?? "";
  if (q.get("hub.mode") !== "subscribe" || q.get("hub.topic") !== TOPIC || !/^[\w.~-]{1,512}$/.test(challenge)) {
    return error("not_found", 404);
  }
  return new Response(challenge, {
    headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store" },
  });
}

/** Yeni video haberi. Akış haberden geç güncellenirse 503: YouTube'un habercisi sonra yeniden dener. */
export async function handlePing(req: Request, d: Deps): Promise<Response> {
  if (!(await d.limit())) return error("rate_limited", 429);
  const body = await req.text();
  if (body.length > MAX_BODY) return error("too_large", 413);
  const told = videosIn(body);
  if (!told.length) return new Response(null, { status: 204 });
  try {
    const listed = await announceNew(d);
    return told.every((v) => listed.includes(v.id)) ? new Response(null, { status: 204 }) : error("not_listed_yet", 503);
  } catch (e) {
    console.error("YouTube duyurusu:", reason(e, d));
    return error("try_later", 503);
  }
}

/** Günlük iş: aboneliği yeniler, kaçan videoyu duyurur. Biri olmazsa öteki yine yapılır. */
export async function handleDaily(req: Request, d: Deps): Promise<Response> {
  if (!d.cronSecret || req.headers.get("authorization") !== `Bearer ${d.cronSecret}`) return error("unauthorized", 401);
  const subscribe = async () => {
    const res = await d.fetch(HUB, {
      method: "POST",
      body: new URLSearchParams({
        "hub.mode": "subscribe",
        "hub.topic": TOPIC,
        "hub.callback": d.callback,
        "hub.verify": "async",
        "hub.lease_seconds": "864000",
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`abonelik ${res.status}`);
  };
  const results = await Promise.allSettled([subscribe(), announceNew(d)]);
  const failed = results.flatMap((r) => (r.status === "rejected" ? [reason(r.reason, d)] : []));
  if (failed.length) console.error("YouTube günlük iş:", failed.join("; "));
  return json({ ok: !failed.length }, failed.length ? 502 : 200);
}
