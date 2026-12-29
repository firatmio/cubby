/**
 * GET /merhaba.png?n=<kullanıcı adı>&a=<fotoğraf adresi>: Discord sunucusuna yeni gelen için karşılama kartı.
 * Adresi Carl-bot doldurur (`{user(name)}`, `{user(avatar)}`). Fotoğraf yalnız Discord'un kendi adresinden
 * alınır; gelmezse yeşil blok boş kalır, ad uygun değilse yalnız "Merhaba" yazar. Kart her durumda çıkar.
 */

import { BACKGROUND, GLYPHS, METRICS } from "./hello-art.js";
import { decodePng, encodePng, type Image } from "./png.js";

const PHOTO = { x: 126, y: 126, side: 148, radius: 44 };
const TEXT = { x: 360, baseline: 212, max: 780, px: 84 };
/** Harf şeridi: harfin solundaki boşluk ve yazı çizgisinin yeri. */
const STRIP = { pad: 6, baseline: 84 };
const WHITE = [0xf4, 0xf5, 0xf2];
const GREEN = [0x7f, 0xd4, 0x5c];
const MAX_BYTES = 1024 * 1024;

const load = (b64: string): Image => decodePng(Buffer.from(b64, "base64"), 4096)!;
let art: { bg: Image; glyphs: Image } | null = null;
const parts = () => (art ??= { bg: load(BACKGROUND), glyphs: load(GLYPHS) });

/** Discord kullanıcı adı (küçük harf, rakam, nokta, alt çizgi); değilse null. */
export const helloName = (n: string | null): string | null => (n && /^[a-z0-9._]{2,32}$/.test(n) ? n : null);

/** Discord fotoğrafının küçük, hareketsiz PNG adresi; başka adreste null (istek başka yere gitmesin). */
export function photoUrl(a: string | null): string | null {
  const m = /^https:\/\/cdn\.discordapp\.com\/((?:guilds\/\d+\/users\/\d+\/)?avatars\/(?:\d+\/)?(?:a_)?[0-9a-f]{32}|embed\/avatars\/\d{1,2})\.(?:png|webp|gif|jpe?g)(?:\?|$)/.exec(a ?? "");
  return m && `https://cdn.discordapp.com/${m[1]}.png?size=256`;
}

/** Dikdörtgenin ortalaması (küçültürken) `ch` kanalı. */
function area(im: Image, x0: number, y0: number, x1: number, y1: number, ch: number): number {
  let sum = 0;
  let weight = 0;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(im.h, y1); y++)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(im.w, x1); x++) {
      const w = (Math.min(x + 1, x1) - Math.max(x, x0)) * (Math.min(y + 1, y1) - Math.max(y, y0));
      sum += im.px[(y * im.w + x) * 4 + ch] * w;
      weight += w;
    }
  return weight ? sum / weight : 0;
}

export function helloCard(name: string | null, photo: Image | null): Uint8Array {
  const { bg, glyphs } = parts();
  const { w, h } = bg;
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) rgb.set(bg.px.subarray(i * 4, i * 4 + 3), i * 3);
  const mix = (x: number, y: number, c: readonly number[], a: number) => {
    const o = (y * w + x) * 3;
    for (let k = 0; k < 3; k++) rgb[o + k] = Math.round(rgb[o + k] * (1 - a) + c[k] * a);
  };

  if (photo) {
    const { side, radius } = PHOTO;
    const [sx, sy] = [photo.w / side, photo.h / side];
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        // Yuvarlak köşe: köşe merkezine uzaklık.
        const dx = Math.max(radius - x - 0.5, x + 0.5 - (side - radius), 0);
        const dy = Math.max(radius - y - 0.5, y + 0.5 - (side - radius), 0);
        const edge = Math.min(1, Math.max(0, radius - Math.hypot(dx, dy) + 0.5));
        if (!edge) continue;
        const c = [0, 1, 2, 3].map((k) => area(photo, x * sx, y * sy, (x + 1) * sx, (y + 1) * sy, k));
        mix(PHOTO.x + x, PHOTO.y + y, c, (edge * c[3]) / 255);
      }
  }

  const hello = name ? "Merhaba, " : "Merhaba";
  const text = [...hello, ...(name ?? "")].map((c, i) => ({ c, color: i < hello.length ? WHITE : GREEN }));
  const advance = (c: string) => (c === " " ? TEXT.px * 0.24 : METRICS[c][0]);
  const total = text.reduce((n, t) => n + advance(t.c), 0);
  const k = Math.min(1, TEXT.max / total);
  let pen = TEXT.x;
  for (const { c, color } of text) {
    if (c !== " ") {
      const [, width, from] = METRICS[c];
      const left = pen - STRIP.pad * k;
      const top = TEXT.baseline - STRIP.baseline * k;
      for (let y = Math.floor(top); y < top + glyphs.h * k; y++)
        for (let x = Math.floor(left); x < left + width * k; x++) {
          const x0 = Math.max(0, (x - left) / k);
          const x1 = Math.min(width, (x + 1 - left) / k);
          if (x1 <= x0) continue;
          const a = area(glyphs, from + x0, (y - top) / k, from + x1, (y + 1 - top) / k, 0);
          if (a) mix(x, y, color, a / 255);
        }
    }
    pen += advance(c) * k;
  }
  return encodePng(w, h, rgb);
}

async function loadPhoto(url: string, http: typeof fetch): Promise<Image | null> {
  try {
    const r = await http(url, { signal: AbortSignal.timeout(3000), redirect: "error" });
    if (!r.ok || Number(r.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
    const b = new Uint8Array(await r.arrayBuffer());
    return b.length > MAX_BYTES ? null : decodePng(b, 512);
  } catch {
    return null;
  }
}

export async function helloResponse(q: URLSearchParams, http: typeof fetch = fetch): Promise<Response> {
  const url = photoUrl(q.get("a"));
  const photo = url ? await loadPhoto(url, http) : null;
  return new Response(Buffer.from(helloCard(helloName(q.get("n")), photo)), {
    headers: {
      "content-type": "image/png",
      // Fotoğraf o an alınamadıysa eksik kart uzun süre saklanmasın.
      "cache-control": url && !photo ? "no-store" : "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}
