/**
 * Sunucuda üretilen sayfalar: davet, bulunamadı ve 404. İskelet, üst çubuk ve alt bilgi `theme.ts`'ten;
 * davette arkada 3B köprü sahnesi (`kopru.ts`; açılamazsa dünyanın kapağı), solda büyük ad, cam kart, beyaz hap düğmeler. Dış kaynak yok;
 * stil satır içi, betik yalnız davet sayfasında ve nonce'lu.
 */

import { formatCode } from "./code.js";
import { documentHtml, DOWNLOAD_PATH, esc, skinFace, type DocHead, type HeaderUser, type Section } from "./theme.js";
import { TEXT, type Lang } from "./i18n.js";
import { KOPRU_CSS, kopruHead, kopruHtml } from "./kopru.js";
import type { StatusView } from "./meta.js";
import type { HostProfile } from "./preview.js";
import type { SharedView } from "./shared.js";

export const DOWNLOAD_URL = "https://github.com/firatmio/cubby/releases/latest";
/** Sabit küçük indirici: hep aynı dosya, son sürümü `/api/latest`'ten alıp imzasını doğrulayarak kurar. */
export const INSTALLER_URL = "https://github.com/firatmio/cubby/releases/download/installer/CubbySetup.exe";
/** En son kurulum dosyasına yönlendiren kendi adresimiz (`/api/download`). */
export { DOWNLOAD_PATH };
export const APP_SCHEME = "cubby";

/** Paylaşılan davet linki (uygulamadaki `short_invite::web_link` ile aynı). */
export const joinUrl = (origin: string, code: string) => `${origin}/join/${code}`;

export const escapeHtml = esc;

const STYLE = `
.bg{position:fixed;inset:0;z-index:-2;background:var(--bg) center/cover no-repeat}
.bg.glow{background:radial-gradient(ellipse 55% 60% at 80% 0%,rgba(108,192,74,.18),transparent 70%),radial-gradient(ellipse 45% 50% at 0% 100%,rgba(108,192,74,.08),transparent 70%),var(--bg)}
.scrim{position:fixed;inset:0;z-index:-1;background:linear-gradient(to top,rgba(32,32,32,.97) 0%,rgba(32,32,32,.62) 42%,rgba(32,32,32,.2) 72%,rgba(32,32,32,.55) 100%),linear-gradient(to right,rgba(32,32,32,.72),rgba(32,32,32,0) 62%)}
.page{display:grid;grid-template-columns:minmax(0,1fr) 380px;align-items:end;gap:48px;min-height:calc(100svh - 68px);padding:24px var(--m) 56px}
.page.over{min-height:100svh;padding-top:92px}
.page.single{grid-template-columns:minmax(0,760px);align-items:center}
.eyebrow{color:var(--text-2);font-size:19px;font-weight:500}
h1{margin:6px 0 10px;font-size:clamp(44px,7vw,96px);font-weight:760;line-height:.98;letter-spacing:-.04em;overflow-wrap:anywhere;text-shadow:0 2px 24px rgba(0,0,0,.3)}
.tech{color:var(--text-2);font-size:16px}
.hostlink{display:inline-flex;align-items:center;gap:8px;margin-top:12px;color:var(--text-2);font-size:14px}
.hostlink:hover{color:var(--text)}
.status{display:flex;align-items:center;gap:10px;margin-top:14px;font-size:17px;font-weight:500}
.status .dot{width:9px;height:9px;border-radius:50%;background:var(--text-3)}
.status.open .dot{background:var(--accent);box-shadow:0 0 0 4px rgba(108,192,74,.2)}
.status.closed{color:var(--text-2)}
.lede{max-width:560px;margin-top:10px;color:var(--text-2);font-size:18px}
.actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:30px}
.actions .btn{height:54px;padding:0 28px}
.btn small{color:var(--text-3);font-weight:500}
.mods{max-width:560px;margin-top:18px;color:var(--text-2);font-size:14px}
.panel{display:grid;gap:22px;padding:24px;border-radius:var(--radius-card);background:var(--glass);backdrop-filter:blur(18px) saturate(1.2);box-shadow:var(--shadow-pop)}
.panel .label{display:block;margin-bottom:10px;color:var(--text-2);font-size:14px;font-weight:600}
.cells{display:flex;align-items:center;gap:7px;margin-bottom:14px;font-size:26px;font-weight:700}
.cells span{display:grid;place-items:center;width:44px;height:54px;border-radius:var(--radius-sm);background:var(--surface-2)}
.cells i{width:12px;height:2px;background:var(--text-3)}
.guide{padding-top:20px;border-top:1px solid var(--line)}
.guide b{font-size:16px}
.guide ol{margin:10px 0 0;padding-left:20px;color:var(--text-2);font-size:14.5px}
.guide li{padding:3px 0}
.guide .alert{display:none;margin-top:12px;padding:10px 12px;border-radius:var(--radius-sm);background:var(--warning-soft);color:var(--warning);font-size:14px}
.guide.missing .alert{display:block}
.guide.missing b{color:var(--warning)}
.mobile{display:none;margin-bottom:18px;padding:12px 14px;border-radius:14px;background:var(--warning-soft);color:var(--warning);font-size:15px}
.only-mobile{display:none}
@media (max-width:900px){.page{grid-template-columns:1fr;align-items:start;gap:28px;padding:16px 20px 32px}.page.over{padding-top:84px}.hero{padding-top:14vh}.eyebrow{font-size:16px}}
@media (pointer:coarse),(max-width:720px){.mobile{display:block}.only-desktop{display:none}.only-mobile{display:inline-flex}}
@media (max-width:420px){.cells{font-size:22px}.cells span{width:38px;height:48px}.actions .btn{width:100%}}
`;

export type Head = DocHead;

export type Shell = {
  /** Sayfaya özel ek stil. */
  style?: string;
  /** Arka plan görseli (kapak); yoksa ışıltı. Görsel varsa üst çubuk saydam başlar. */
  background?: string | null;
  /** Satır içi betik ve nonce'u. */
  script?: { nonce: string; code: string };
  /** Sayfanın yolu (dil bağlantıları); verilmezse ana sayfa. */
  path?: string;
  /** Üst çubuktaki kullanıcı. */
  user?: HeaderUser;
  /** Üst çubukta öne çıkan bölüm. */
  active?: Section;
  /** Kapaksız sayfalarda ışıltı yerine düz zemin. */
  plain?: boolean;
  /** `<head>`e eklenecekler. */
  headExtra?: string;
};

export function layout(lang: Lang, head: Head, shell: Shell, body: string): string {
  const over = !!shell.background;
  const bg = shell.background
    ? `<div class="bg" style="background-image:url('${esc(shell.background)}')"></div><div class="scrim"></div>`
    : shell.plain
      ? ""
      : `<div class="bg glow"></div>`;
  return documentHtml(
    {
      lang,
      head,
      path: shell.path ?? "/",
      header: { over, user: shell.user ?? null, active: shell.active },
      style: STYLE + (shell.style ?? ""),
      script: shell.script,
      headExtra: shell.headExtra,
    },
    bg + (over ? body.replace(/^<main class="page/, `<main class="page over`) : body),
  );
}

export interface InviteView {
  mine?: boolean;
  /** Giriş yapmışsa bakanın skini: sahnede "Sen". */
  viewer?: string | null;
  lang: Lang;
  origin: string;
  code: string;
  world: string;
  /** "Fabric 0.19.5 · Minecraft 1.21.1" */
  tech: string;
  /** Davet edenin oyundaki adı. */
  host: string | null;
  /** Kapağın adresi (göreli) ya da yok. */
  cover: string | null;
  status: StatusView | null;
  /** Ortak dünyaysa: kim açık, kim açabilir. */
  shared: SharedView | null;
  /** Oyuncuda gereken mod sayısı (0 ya da bilinmiyorsa gösterilmez). */
  mods: number;
  /** Davet edenin açık Cubby profili. */
  hostProfile?: HostProfile | null;
  /** "12 MB"; bilinmiyorsa boş. */
  downloadSize: string;
  nonce: string;
  /** Üst çubuktaki kullanıcı. */
  user?: HeaderUser;
}

/**
 * Durum satırı ("Açık · 2 oyuncu oyunda"). Ortak dünyada kimin açtığı ya da kimlerin açabileceği de
 * yazar; en güncel hâl birinde kaldıysa onu bekler. Bilinmiyorsa null.
 */
export function statusLine(
  lang: Lang,
  status: StatusView | null,
  shared: SharedView | null,
  /** Bakan kişinin kendi dünyası: "arkadaşın açınca" denmez. */
  mine = false,
): { state: "open" | "closed"; text: string } | null {
  const t = TEXT[lang];
  if (status?.state === "open") {
    if (shared?.host) return { state: "open", text: t.sharedOpen(shared.host, status.players) };
    return { state: "open", text: status.players > 0 ? t.statusOpenPlayers(status.players) : mine ? t.mineOpen : t.statusOpenEmpty };
  }
  if (shared?.waitFor) return { state: "closed", text: t.sharedWait(shared.waitFor) };
  if (shared && shared.names.length > 0) return { state: "closed", text: t.sharedCanOpen(shared.names) };
  if (status?.state === "closed") return { state: "closed", text: mine ? t.mineClosed : t.statusClosed };
  return null;
}

/** Skin'in yüzü ve şapka katmanı (`url` 64×64 skin, göreli ya da mutlak). */
export const face = (url: string, size: number) => skinFace(url, size);

/** Davet edenin profil bağlantısı: küçük avatar ve `@ad`. */
export function hostLink(p: HostProfile | null | undefined): string {
  if (!p) return "";
  return `<a class="hostlink" href="/u/${escapeHtml(p.handle)}">${face(p.avatar, 24)}<span>${escapeHtml(p.name)} · @${escapeHtml(p.handle)}</span></a>`;
}

/** Kod hücreleri: K 7 M – 2 Q X. */
export function cells(code: string): string {
  const c = [...code].map((ch) => `<span>${escapeHtml(ch)}</span>`);
  return `<div class="cells" aria-label="${escapeHtml(formatCode(code))}">${c.slice(0, 3).join("")}<i></i>${c.slice(3).join("")}</div>`;
}

/** Sahneli davet: metin solda, sahne sağda; kod ve kurulum adımları altta tek kartta. */
const INVITE_CSS = `
.pcover{display:none}
.k3 .bg,.k3 .scrim{display:none}
.k3 .page,.k3 .page.over{display:block;min-height:0;padding:0 var(--m) 72px}
.k3 .hero{display:flex;flex-direction:column;justify-content:center;align-items:flex-start;width:min(46%,600px);min-height:max(560px,calc(100svh - 110px));padding:92px 0 24px}
.k3 .hero h1{font-size:clamp(40px,5vw,76px);line-height:1}
.k3 .hero .eyebrow,.k3 .hero .tech,.k3 .hero .mods,.k3 .hero .hostlink,.k3 .hero .status.closed{color:rgba(255,255,255,.82)}
.k3 .hero #download{background:rgba(70,74,92,.72);color:#fff}.k3 .hero #download:hover{background:rgba(86,90,110,.8)}.k3 .hero #download small{color:rgba(255,255,255,.7)}
.k3 .panel{grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:40px;background:var(--surface);backdrop-filter:none;box-shadow:none}
.k3 .guide{padding:0;border:0}.k3 .panel .cells{margin-bottom:14px}
.k3 .pcover{display:block;width:260px;aspect-ratio:16/9;border-radius:14px;object-fit:cover}
@media (max-width:900px){.k3 .hero{justify-content:flex-start;width:auto;min-height:0;padding:calc(46svh - 30px) 0 28px}.k3 .hero h1{font-size:40px}.k3 .panel{grid-template-columns:minmax(0,1fr);gap:22px}.k3 .pcover{width:100%}}
`;

/** Kopyala düğmeleri ve "Cubby açılmadı mı?" algısı. */
function inviteScript(code: string, copied: string): string {
  return `(()=>{const code=${JSON.stringify(formatCode(code))},done=${JSON.stringify(copied)};
const copy=async(b,text)=>{try{await navigator.clipboard.writeText(text);if(b){const o=b.textContent;b.textContent=done;setTimeout(()=>b.textContent=o,1600)}}catch(e){}};
const $=(id)=>document.getElementById(id);
$("copy")?.addEventListener("click",(e)=>copy(e.currentTarget,code));
$("copy-link")?.addEventListener("click",(e)=>copy(e.currentTarget,location.href));
$("download")?.addEventListener("click",()=>copy(null,code));
let t;const stop=()=>clearTimeout(t);
$("open")?.addEventListener("click",()=>{stop();t=setTimeout(()=>{if(!document.hidden&&document.hasFocus()){const g=$("guide");g.classList.add("missing");g.scrollIntoView({behavior:"smooth",block:"nearest"})}},1600)});
addEventListener("blur",stop);document.addEventListener("visibilitychange",()=>document.hidden&&stop());})();`;
}

export function invitePage(v: InviteView): string {
  const t = TEXT[v.lang];
  const e = escapeHtml;
  const deep = `${APP_SCHEME}://join?c=${v.code}`;
  const coverUrl = v.cover ? `${v.origin}${v.cover}` : null;
  const line = statusLine(v.lang, v.status, v.shared, v.mine);
  const status = line ? `<p class="status ${line.state}"><span class="dot"></span>${e(line.text)}</p>` : "";
  const size = v.downloadSize ? ` <small>${e(v.downloadSize)}</small>` : "";
  const scene = {
    host: v.shared?.host ?? v.host ?? "",
    // Ortak dünyayı başkası açtıysa davet edenin yüzü ona giydirilmez.
    yuz: v.hostProfile && (!v.shared?.host || v.shared.host === v.host) ? v.hostProfile.avatar : null,
    acik: line ? line.state === "open" : null,
    n: v.status?.state === "open" ? v.status.players : 0,
    // Kendi dünyan (ortak dünyayı o an başkası açmadıysa): sahnede misafir değil, ev sahibisin.
    ...(v.mine && (!v.shared?.host || v.shared.host === v.host) && { ben: true }),
  };
  return layout(
    v.lang,
    {
      title: v.host ? `${v.world} • ${t.hostInvites(v.host)}` : t.inviteTitle(v.world),
      desc: t.inviteDesc(v.tech),
      url: joinUrl(v.origin, v.code),
      image: coverUrl ?? `${v.origin}/icon.png`,
      large: !!coverUrl,
      // Davetler arkadaşlar arası; aramada çıkmasın.
      noindex: true,
    },
    { background: v.cover, style: KOPRU_CSS + INVITE_CSS, headExtra: kopruHead(v.nonce), script: { nonce: v.nonce, code: inviteScript(v.code, t.copied) }, path: `/join/${v.code}`, active: "join", user: v.user },
    `<main class="page">
<section class="hero">
<p class="mobile">${e(t.desktopOnly)}</p>
<p class="eyebrow">${e(v.mine ? t.mineTitle : v.host ? t.hostInvites(v.host) : t.eyebrow)}</p>
<h1>${e(v.world)}</h1>
<p class="tech">${e(v.tech)}</p>
${hostLink(v.hostProfile)}
${status}
<div class="actions">
<a class="btn primary only-desktop" id="open" href="${e(deep)}">${e(t.open)}</a>
<a class="btn only-desktop" id="download" href="${DOWNLOAD_PATH}">${e(t.download)}${size}</a>
<button class="btn primary only-mobile" id="copy-link" type="button">${e(t.copyLink)}</button>
</div>
${v.mods > 0 ? `<p class="mods">${e(t.modsNote(v.mods))}</p>` : ""}
</section>
<aside class="panel">
<div>
<span class="label">${e(t.codeLabel)}</span>
${cells(v.code)}
<button class="btn small" id="copy" type="button">${e(t.copyCode)}</button>
</div>
<div class="guide" id="guide">
<b>${e(t.guideTitle)}</b>
<ol>
<li>${e(t.guide1(v.downloadSize))}</li>
<li>${e(t.guide2)}</li>
<li>${e(t.guide3)}</li>
</ol>
<p class="alert">${e(t.notDetected)}</p>
</div>
${v.cover ? `<img class="pcover" src="${e(v.cover)}" alt="" loading="lazy">` : ""}
</aside>
</main>
${kopruHtml(v.nonce, "kopru", v.viewer)}<script type="application/json" id="kdata">${JSON.stringify(scene).replace(/</g, "\\u003c")}</script>`,
  );
}

/** Tek mesajlı sayfa (davet bulunamadı, çok deneme). `retry`: sitedeki Katıl'a dönüp başka kod yazılabilir. */
export function messagePage(lang: Lang, origin: string, title: string, text: string, retry = false, user: HeaderUser = null): string {
  const t = TEXT[lang];
  const e = escapeHtml;
  return layout(
    lang,
    { title, desc: text, url: origin, image: `${origin}/icon.png`, noindex: true },
    { active: retry ? "join" : undefined, user },
    `<main class="page single">
<section class="hero">
<h1>${e(title)}</h1>
<p class="lede">${e(text)}</p>
<div class="actions">${
      retry
        ? `<a class="btn primary" href="/join">${e(t.tryAnother)}</a><a class="btn" href="${DOWNLOAD_PATH}">${e(t.download)}</a>`
        : `<a class="btn primary" href="${DOWNLOAD_PATH}">${e(t.download)}</a><a class="btn" href="/">${e(t.backHome)}</a>`
    }</div>
</section>
</main>`,
  );
}

/** Bilinmeyen her adres (404). */
export function notFoundPage(lang: Lang, origin: string, user: HeaderUser = null): string {
  const t = TEXT[lang];
  const e = escapeHtml;
  return layout(
    lang,
    { title: `${t.pageNotFoundTitle} • Cubby`, desc: t.pageNotFoundText, url: origin, image: `${origin}/icon.png`, noindex: true },
    { user },
    `<main class="page single">
<section class="hero">
<p class="eyebrow">404</p>
<h1>${e(t.pageNotFoundTitle)}</h1>
<p class="lede">${e(t.pageNotFoundText)}</p>
<div class="actions"><a class="btn primary" href="/">${e(t.backHome)}</a><a class="btn" href="${DOWNLOAD_PATH}">${e(t.download)}</a></div>
</section>
</main>`,
  );
}
