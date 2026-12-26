/**
 * Katkıda bulunanlar (`/contributors` → `/api/page?contributors=1`). Liste elle tutulmaz: GitHub'ın katkı
 * listesinden okunur ve Redis'te saklanır; GitHub cevap vermezse son bilinen liste gösterilir.
 *
 * Profil fotoğrafları kendi adresimizden gelir (`/contributors/<GitHub numarası>`): sayfalar dışarıdan resim
 * yüklemez (CSP `img-src 'self'`) ve ziyaretçinin tarayıcısı GitHub'a gitmez. Yalnız listedeki kişilerin
 * fotoğrafı verilir; başka bir adres istenemez.
 */

import type { Lang } from "./i18n.js";
import { PROSE_STYLE } from "./privacy.js";
import { github } from "./release.js";
import { redis } from "./store.js";
import { CONTRIBUTORS_PATH, DISCORD_URL, documentHtml, esc as e, REPO_URL, type HeaderUser } from "./theme.js";
import { REPO } from "./update.js";

export interface Contributor {
  id: number;
  login: string;
}

export const GUIDE_URL = `${REPO_URL}/blob/main/.github/CONTRIBUTING.md`;
const ISSUES_URL = `${REPO_URL}/issues/new/choose`;

const CACHE_KEY = "contributors";
/** Bundan eski liste yenilenir; yeni katkı en geç bir saatte görünür. */
const FRESH_SECONDS = 60 * 60;
/** GitHub uzun süre cevap vermese de son liste durur. */
const KEEP_SECONDS = 90 * 24 * 60 * 60;
const TIMEOUT_MS = 5000;
const MAX_AVATAR = 512 * 1024;

/** GitHub'ın cevabından kişiler, en çok katkı yapan önce; botlar ve bozuk kayıtlar atlanır. */
export function contributorsFrom(body: unknown): Contributor[] {
  if (!Array.isArray(body)) return [];
  return body
    .filter((c) => c?.type === "User" && Number.isSafeInteger(c.id) && c.id > 0 && /^[A-Za-z0-9-]{1,39}$/.test(c.login))
    .map((c) => ({ id: c.id, login: c.login }));
}

interface Saved {
  /** Okunduğu an (saniye). */
  at: number;
  list: Contributor[];
}

export interface Deps {
  read: () => Promise<Saved | null>;
  write: (s: Saved) => Promise<unknown>;
  fetch: () => Promise<Response>;
  now: () => number;
}

const LIVE: Deps = {
  read: async () => redis().get<Saved>(CACHE_KEY),
  write: async (s) => redis().set(CACHE_KEY, s, { ex: KEEP_SECONDS }),
  fetch: () => github(`https://api.github.com/repos/${REPO}/contributors?per_page=100`, TIMEOUT_MS),
  now: () => Math.floor(Date.now() / 1000),
};

export async function contributors(d: Deps = LIVE): Promise<Contributor[]> {
  // Redis yoksa ya da hata verirse doğrudan GitHub.
  const saved = await d.read().catch(() => null);
  if (saved && d.now() - saved.at < FRESH_SECONDS) return saved.list;
  try {
    const res = await d.fetch();
    const list = res.ok ? contributorsFrom(await res.json()) : [];
    if (list.length) {
      await d.write({ at: d.now(), list }).catch(() => undefined);
      return list;
    }
  } catch {
    /* son bilinen liste */
  }
  return saved?.list ?? [];
}

/** Listedeki kişinin profil fotoğrafı; listede yoksa ya da alınamazsa 404. */
export async function avatarResponse(id: string, list: Contributor[], get: typeof fetch = fetch): Promise<Response> {
  const none = () => new Response(null, { status: 404, headers: { "cache-control": "public, max-age=60" } });
  const person = list.find((c) => String(c.id) === id);
  if (!person) return none();
  try {
    const res = await get(`https://avatars.githubusercontent.com/u/${person.id}?v=4&s=160`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpeg|gif|webp)$/.test(type)) return none();
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_AVATAR) return none();
    return new Response(body, {
      headers: {
        "content-type": type,
        "x-content-type-options": "nosniff",
        "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    return none();
  }
}

const TEXT = {
  tr: {
    title: "Cubby'yi birlikte yapanlar",
    desc: "Cubby açık kaynak ve ücretsiz. Kodu, fikri ya da bildirdiği hatayla onu güzelleştiren herkese teşekkürler.",
    next: "Sıradaki sen ol",
    nextText: "Burada yerin hazır",
    auto: "Bu liste GitHub'daki katkılardan kendiliğinden oluşur.",
    help: "Sen de yardım et",
    ways: [
      ["Discord'a gel", "Gördüğün hatayı ya da aklındaki fikri yaz, birlikte bakalım.", DISCORD_URL],
      ["GitHub'da konu aç", "Hatayı adım adım anlat ya da yeni bir şey öner.", ISSUES_URL],
      ["Kod ya da çeviri gönder", "Nereden başlayacağın katkı rehberinde yazıyor (İngilizce).", GUIDE_URL],
    ],
  },
  en: {
    title: "The people behind Cubby",
    desc: "Cubby is free and open source. Thank you to everyone who has made it better with code, an idea or a bug report.",
    next: "You could be next",
    nextText: "Your spot is ready",
    auto: "This list is built automatically from contributions on GitHub.",
    help: "How you can help",
    ways: [
      ["Come to our Discord", "Tell us about a bug or an idea and we'll look at it together.", DISCORD_URL],
      ["Open an issue on GitHub", "Describe a bug step by step, or suggest something new.", ISSUES_URL],
      ["Send code or a translation", "The contribution guide shows you where to start.", GUIDE_URL],
    ],
  },
} satisfies Record<Lang, unknown>;

const STYLE = `${PROSE_STYLE}
.people{max-width:calc(820px + 2 * var(--m))}
.people h1{font-size:clamp(34px,4.6vw,56px);line-height:1.05;text-wrap:balance}
.people>small{color:var(--text-2)}
.people h2{margin-top:44px;font-size:26px;letter-spacing:-.02em}
.prose .crew{grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr));gap:4px;margin-top:22px;padding:14px;border-radius:var(--radius-card);background:var(--surface);list-style:none}
.prose .crew a{display:flex;align-items:center;gap:18px;padding:14px;border-radius:var(--radius);color:var(--text);transition:background .15s}
.crew img,.crew i{flex:none;width:72px;height:72px;border-radius:50%;background:var(--surface-3)}
.crew i{display:grid;place-items:center;background:var(--bg)}
.crew i::before{content:"";width:22px;height:22px;border-radius:8px;background:var(--accent);transition:transform .25s cubic-bezier(.2,1.4,.4,1)}
.crew span{min-width:0;overflow-wrap:anywhere;font-size:19px;font-weight:650;line-height:1.3}
.crew small{display:block;color:var(--text-2);font-size:15px;font-weight:400}
.ways{display:grid;gap:12px;margin-top:6px}
.prose .ways a{display:block;padding:22px 24px;border-radius:18px;background:var(--surface);color:var(--text);transition:background .15s}
.ways b{display:block;font-size:19px}
.ways span{display:block;margin-top:4px;color:var(--text-2);font-size:15.5px}
@media (hover:hover){.prose .crew a:hover,.prose .ways a:hover{background:var(--surface-2)}.crew a:hover i::before{transform:scale(1.25)}}
`;

export function contributorsPage(lang: Lang, origin: string, list: Contributor[], user: HeaderUser = null): string {
  const t = TEXT[lang];
  const people = list
    .map(
      (c) =>
        `<li><a href="https://github.com/${e(c.login)}" rel="noopener"><img src="${CONTRIBUTORS_PATH}/${c.id}" width="72" height="72" alt=""><span>${e(c.login)}</span></a></li>`,
    )
    .join("");
  return documentHtml(
    {
      lang,
      head: { title: `${t.title} • Cubby`, desc: t.desc, url: origin + CONTRIBUTORS_PATH, image: `${origin}/site/onizleme-${lang}.jpg`, large: true },
      path: CONTRIBUTORS_PATH,
      header: { user },
      style: STYLE,
    },
    `<main class="prose people">
<h1>${e(t.title)}</h1>
<p>${e(t.desc)}</p>
<ul class="crew">${people}<li><a href="${GUIDE_URL}" rel="noopener"><i></i><span>${e(t.next)}<small>${e(t.nextText)}</small></span></a></li></ul>
<small>${e(t.auto)}</small>
<h2>${e(t.help)}</h2>
<div class="ways">${t.ways.map(([title, text, href]) => `<a href="${href}" rel="noopener"><b>${e(title)}</b><span>${e(text)}</span></a>`).join("")}</div>
</main>`,
  );
}
