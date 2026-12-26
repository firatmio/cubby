/**
 * Sitenin tek tasarım sistemi: token'lar, temel stil, ortak üst çubuk ve alt bilgi, sayfa iskeleti.
 * Arayüz dili masaüstü uygulamasıyla aynıdır: token değerleri `src/styles/tokens.css`'ten (beyaz hap
 * birincil düğme, `surface` kartlar, kod hücreleri); anlatım siteye göre değişir. `theme.test.ts`
 * token'ların uygulamayla aynı kaldığını denetler.
 *
 * Yazı tipi Inter (uygulamadaki gibi), `public/fonts/`'tan kendi alan adımızdan gelir (CSP `font-src 'self'`).
 */

import type { Lang } from "./i18n.js";

export const REPO_URL = "https://github.com/firatmio/cubby";
export const RELEASES_URL = `${REPO_URL}/releases`;
export const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;
export const DOWNLOAD_PATH = "/download";
/** Davet koduyla katılma sayfası. */
export const JOIN_PATH = "/join";
/** Katkıda bulunanlar sayfası. */
export const CONTRIBUTORS_PATH = "/contributors";
/** Windows indiricisi (sabit `CubbySetup.exe`'ye yönlendirir). */
export const DOWNLOAD_FILE = "/download/windows";
/** Son tam kurulum dosyası (indirici istemeyenler için). */
export const DOWNLOAD_FULL = "/download/windows/full";
/** Cubby'nin Discord sunucusu (süresiz davet): yardım ve öneriler için ilk adres. */
export const DISCORD_URL = "https://discord.gg/ghRw8YHwfH";
/** E-posta adresi. */
export const CONTACT = "firattunaarslan@gmail.com";

/** Uygulamayla ortak token'lar; ad ve değerler `src/styles/tokens.css` ile aynı. */
export const APP_TOKENS = {
  "--font-sans": `"Inter Variable", "Segoe UI", system-ui, sans-serif`,
  "--radius-sm": "12px",
  "--radius": "16px",
  "--radius-card": "24px",
  "--radius-tile": "28px",
  "--radius-full": "999px",
  "--h-sm": "32px",
  "--h-md": "40px",
  "--h-lg": "48px",
  "--bg": "#202020",
  "--surface": "#2b2b2b",
  "--surface-2": "#333333",
  "--surface-3": "#3d3d3d",
  "--glass": "rgba(36, 36, 36, 0.62)",
  "--line": "rgba(255, 255, 255, 0.08)",
  "--line-strong": "rgba(255, 255, 255, 0.16)",
  "--hover": "rgba(255, 255, 255, 0.06)",
  "--text": "#f2f2f2",
  "--text-2": "#a0a0a0",
  "--text-3": "#6b6b6b",
  "--primary": "#ffffff",
  "--on-primary": "#151515",
  "--accent": "#6cc04a",
  "--busy": "#f0b44c",
  "--danger": "#ff6b6b",
  "--danger-fill": "#e5484d",
  "--danger-soft": "rgba(255, 107, 107, 0.14)",
  "--warning": "#f0b44c",
  "--warning-soft": "rgba(240, 180, 76, 0.14)",
  "--shadow-pop": "0 24px 64px rgba(0, 0, 0, 0.5)",
} as const;

/** E-posta gibi CSS değişkeni okuyamayan yerler için düz renkler. */
export const COLORS = {
  bg: APP_TOKENS["--bg"],
  surface: APP_TOKENS["--surface"],
  surface2: APP_TOKENS["--surface-2"],
  text: APP_TOKENS["--text"],
  text2: APP_TOKENS["--text-2"],
  text3: APP_TOKENS["--text-3"],
  accent: APP_TOKENS["--accent"],
} as const;

/** Cubby'nin küpü (`public/logo.svg` ile aynı); sayfaya gömülü, ayrı istek yok. */
export const LOGO = `<svg viewBox="12 12 76 76" aria-hidden="true"><path d="M72 28H44A16 16 0 0 0 28 44V56A16 16 0 0 0 44 72H72" fill="none" stroke="currentColor" stroke-width="15" stroke-linecap="round"/><rect x="66" y="43" width="14" height="14" rx="5" fill="#6CC04A"/></svg>`;

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Ana sayfanın bölümleri; adres çubuğunda `/#join` gibi. */
export type Section = "how" | "features" | "join" | "faq" | "download";
const NAV: Section[] = ["how", "features", "join", "faq"];

const TEXT = {
  tr: {
    nav: { how: "Nasıl çalışır", features: "Özellikler", join: "Katıl", faq: "SSS", download: "İndir" },
    signIn: "Giriş yap",
    myAccount: "Hesabım",
    download: "İndir",
    menu: "Menü",
    tagline: "Arkadaşlarınla kendi Minecraft dünyan. Senin bilgisayarında, bir kodla.",
    product: "Ürün",
    account: "Hesap",
    legal: "Yasal",
    contact: "İletişim",
    guides: "Rehberler",
    releaseNotes: "Sürüm notları",
    contributors: "Katkıda bulunanlar",
    signUp: "Hesap oluştur",
    privacy: "Gizlilik",
    terms: "Kullanım Koşulları",
    license: "Lisans (GPL-3.0)",
    notAffiliated: "Mojang ya da Microsoft ile bağlantılı değildir.",
    langLabel: "Dil",
  },
  en: {
    nav: { how: "How it works", features: "Features", join: "Join", faq: "FAQ", download: "Download" },
    signIn: "Sign in",
    myAccount: "My account",
    download: "Download",
    menu: "Menu",
    tagline: "Your own Minecraft world with your friends. On your computer, with one code.",
    product: "Product",
    account: "Account",
    legal: "Legal",
    contact: "Contact",
    guides: "Guides",
    releaseNotes: "Release notes",
    contributors: "Contributors",
    signUp: "Create account",
    privacy: "Privacy",
    terms: "Terms of Service",
    license: "License (GPL-3.0)",
    notAffiliated: "Not affiliated with Mojang or Microsoft.",
    langLabel: "Language",
  },
} satisfies Record<Lang, unknown>;

export const themeText = (lang: Lang) => TEXT[lang];

/** Aynı sayfanın öbür dildeki adresi; yalnız kendi sitemizdeki bir yol üretir. */
export function langHref(path: string, lang: Lang): string {
  const safe = path.startsWith("/") && !path.startsWith("//") ? path.split(/[?#]/)[0] : "/";
  return `${safe}?lang=${lang}`;
}

/** Sayfanın iki dildeki sabit adresi (Google her dili ayrı sayfa olarak görsün). */
export type AltPaths = Record<Lang, string>;

/** Rehberlerin listesi; sayfaları `guides.ts`'te. */
export const GUIDES_PATH: AltPaths = { tr: "/rehber", en: "/guide" };

/** Türkçesi `/tr/…` adresinde de duran sayfalar. Yalın adres tarayıcının diline göre açılır, Google'a İngilizce. */
export const LOCALIZED_PATHS = ["/", "/download", "/join", "/privacy", "/terms", CONTRIBUTORS_PATH];

export const altPaths = (path: string): AltPaths | null =>
  LOCALIZED_PATHS.includes(path) ? { en: path, tr: path === "/" ? "/tr" : `/tr${path}` } : null;

/** Ana sayfadaki bölüme bağlantı: ana sayfadaysa çapa, değilse `/#…`. */
export const sectionHref = (id: Section, onHome = false) => (onHome ? `#${id}` : `/#${id}`);

export type HeaderUser = null | "session" | { handle: string; avatar: string };

export interface HeaderOptions {
  lang: Lang;
  /** Sayfanın yolu (dil bağlantıları için). */
  path: string;
  alt?: AltPaths;
  onHome?: boolean;
  active?: Section;
  /** Oturum: bilinmiyor (null), var ama hesap okunmadı ("session") ya da hesap. */
  user?: HeaderUser;
  /** Arka planda görsel varsa çubuk saydam başlar. */
  over?: boolean;
}

/** Skin'in yüzü ve şapka katmanı (`url` 64×64 skin). */
export function skinFace(url: string, size: number, cls = ""): string {
  const bg = `background-image:url('${esc(url)}')`;
  return `<span class="face${cls ? ` ${cls}` : ""}" style="width:${size}px;height:${size}px"><i style="${bg}"></i><i style="${bg}"></i></span>`;
}

const LANG_NAME: Record<Lang, string> = { tr: "Türkçe", en: "English" };
const GLOBE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5.5 5 12.5 0 18M12 3c-5 5.5-5 12.5 0 18"/></svg>`;

export function siteHeader(o: HeaderOptions): string {
  const t = TEXT[o.lang];
  const links = NAV.map(
    (s) => `<a href="${s === "join" ? JOIN_PATH : sectionHref(s, o.onHome)}" data-s="${s}"${o.active === s ? ` aria-current="true"` : ""}>${esc(t.nav[s])}</a>`,
  ).join("");
  const u = o.user;
  const who =
    u && typeof u === "object"
      ? `<a class="me" href="/account" aria-label="@${esc(u.handle)}">${skinFace(u.avatar, 30)}<span>@${esc(u.handle)}</span></a>`
      : u === "session"
        ? `<a class="login" href="/account">${esc(t.myAccount)}</a>`
        : `<a class="login" href="/login">${esc(t.signIn)}</a>`;
  // İki dil var: menü yerine tek dokunuşla öbür dile geçilir (aynı sayfada kalır).
  const other: Lang = o.lang === "tr" ? "en" : "tr";
  const swap = `<a class="swap" href="${langHref(o.alt?.[other] ?? o.path, other)}" hreflang="${other}" lang="${other}" aria-label="${LANG_NAME[other]}" title="${LANG_NAME[other]}">${GLOBE}${other.toUpperCase()}</a>`;
  return `<header class="bar${o.over ? " over" : ""}">
<a class="mark" href="/">${LOGO}<span>Cubby</span></a>
<nav class="links" aria-label="${esc(t.menu)}">${links}</nav>
<div class="end">${swap}${who}<a class="btn sm" href="${DOWNLOAD_PATH}">${esc(t.download)}</a></div>
</header>`;
}

export function siteFooter(lang: Lang, path: string, alt?: AltPaths): string {
  const t = TEXT[lang];
  const col = (title: string, items: string[]) => `<div><h2>${esc(title)}</h2>${items.join("")}</div>`;
  const a = (href: string, label: string, ext = false) => `<a href="${esc(href)}"${ext ? ` rel="noopener"` : ""}>${esc(label)}</a>`;
  return `<footer class="foot">
<div class="fcols">
<div class="fbrand"><a class="mark" href="/">${LOGO}<span>Cubby</span></a><p>${esc(t.tagline)}</p></div>
${col(t.product, [a("/#features", t.nav.features), a(DOWNLOAD_PATH, t.download), a(JOIN_PATH, t.nav.join), a(GUIDES_PATH[lang], t.guides), a(RELEASES_URL, t.releaseNotes, true), a(CONTRIBUTORS_PATH, t.contributors)])}
${col(t.account, [a("/login", t.signIn), a("/login", t.signUp), a("/account", t.myAccount)])}
${col(t.legal, [a("/privacy", t.privacy), a("/terms", t.terms), a(LICENSE_URL, t.license, true)])}
${col(t.contact, [a(DISCORD_URL, "Discord", true), a(`mailto:${CONTACT}`, CONTACT), a(REPO_URL, "GitHub", true)])}
</div>
<div class="fbottom"><span>© 2026 Cubby · ${esc(t.notAffiliated)}</span><nav class="lang" aria-label="${esc(t.langLabel)}">${(["tr", "en"] as const)
    .map((l) => `<a href="${langHref(alt?.[l] ?? path, l)}" hreflang="${l}" lang="${l}"${l === lang ? ` aria-current="true"` : ""}>${LANG_NAME[l]}</a>`)
    .join("")}</nav></div>
</footer>`;
}

const FONTS = `@font-face{font-family:"Inter Variable";font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/inter-latin-wght-normal.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:"Inter Variable";font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/inter-latin-ext-wght-normal.woff2) format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}`;

/**
 * Dokunma tepkisi: tarayıcının kendi parlaması kapalıdır (`THEME_STYLE`), yerine düğme blok gibi içeri basılır ve
 * dokunulan yerden çimen ve toprak parçaları sıçrar. Parçalar yalnız gerçek dokunuşta (`click`) çıkar, kaydırırken
 * çıkmaz; fare, klavye ve azaltılmış hareket ayarında hiç çıkmaz. Betiksiz sayfalarda yalnız basılma kalır.
 */
export const TAP_SCRIPT = `(()=>{let dok=false;const R=["#6cc04a","#8ad667","#4f9a34","#8b5e3c","#6d472c"];
addEventListener("pointerdown",(e)=>{dok=e.pointerType==="touch"},{passive:true,capture:true});
document.addEventListener("touchstart",()=>{},{passive:true});
addEventListener("click",(e)=>{if(!dok||!e.detail||!e.target.closest||!e.target.closest("a,button,summary,label,[role=button]")||e.target.closest(":disabled")||matchMedia("(prefers-reduced-motion:reduce)").matches)return;
const k=document.createElement("div");k.className="kirinti";k.setAttribute("aria-hidden","true");k.style.left=e.clientX+"px";k.style.top=e.clientY+"px";
for(let i=0;i<9;i++){const p=document.createElement("i"),b=5+Math.random()*5,x=(i/8-.5)*92+(Math.random()-.5)*18,y=-26-Math.random()*34,d=(Math.random()-.5)*260;p.style.cssText="width:"+b+"px;height:"+b+"px;background:"+R[i%5];k.append(p);
p.animate([{transform:"translate(-50%,-50%)",easing:"cubic-bezier(.2,.7,.5,1)"},{transform:"translate("+x*.6+"px,"+y+"px) rotate("+d*.5+"deg)",offset:.38,easing:"cubic-bezier(.5,0,.9,.6)"},{transform:"translate("+x+"px,"+(34+Math.random()*22)+"px) rotate("+d+"deg) scale(.4)",opacity:0}],{duration:460+Math.random()*140,fill:"forwards"})}
document.body.append(k);setTimeout(()=>k.remove(),700)},true)})();
`;

/** Bütün sayfaların ortak stili: token'lar, sıfırlama, düğmeler, üst çubuk, alt bilgi. */
export const THEME_STYLE = `${FONTS}
:root{color-scheme:dark;${Object.entries(APP_TOKENS)
  .map(([k, v]) => `${k}:${v}`)
  .join(";")};--m:clamp(20px,4vw,64px);--mono:"Cascadia Mono","JetBrains Mono",ui-monospace,monospace}
*{box-sizing:border-box}
html,body{margin:0}
html{background:var(--bg);color:var(--text);font:400 17px/1.55 var(--font-sans);-webkit-font-smoothing:antialiased;text-size-adjust:100%;-webkit-tap-highlight-color:transparent}
body{min-height:100vh;display:flex;flex-direction:column}
h1,h2,h3,h4,p,ul,ol,figure{margin:0}
a{color:inherit;text-decoration:none}
img{display:block;max-width:100%}
button{font:inherit}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:var(--h-lg);padding:0 24px;border:0;border-radius:var(--radius-full);
background:var(--primary);color:var(--on-primary);font-size:16px;font-weight:600;white-space:nowrap;cursor:pointer;transition:background .15s,transform .15s}
@media (hover:hover){.btn:hover{background:#e9e9e9}}
.btn:active{transform:scale(.98)}
.btn.sm{height:var(--h-md);padding:0 18px;font-size:15px}
.btn.ghost,.btn.secondary{background:var(--surface-2);color:var(--text)}
@media (hover:hover){.btn.ghost:hover,.btn.secondary:hover{background:var(--surface-3)}}
.btn.danger{background:var(--danger-fill);color:#fff}
.btn:disabled{opacity:.45;cursor:not-allowed}
.btn svg{width:18px;height:18px}
@media (hover:none){a,button,summary{transition:opacity .12s,transform .12s,box-shadow .12s}a:active,summary:active{opacity:.62}
.btn:active,.dlbtn:active,button:active{opacity:1;transform:translateY(2px) scale(.97);box-shadow:inset 0 4px 0 rgba(0,0,0,.24)}}
.kirinti{position:fixed;z-index:99;width:0;height:0;pointer-events:none}.kirinti i{position:absolute;left:0;top:0;border-radius:1px;box-shadow:inset -1px -1px 0 rgba(0,0,0,.25)}
.muted{color:var(--text-2)}
.face{position:relative;display:inline-block;flex:none;overflow:hidden;border-radius:22%;background:var(--surface-2)}
.face i{position:absolute;inset:0;background-size:800% 800%;image-rendering:pixelated;background-position:14.2857% 14.2857%}
.face i+i{background-position:71.4286% 14.2857%}
.bar{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:32px;height:68px;padding:0 var(--m);background:var(--bg)}
.bar.over{position:absolute;inset:0 0 auto;background:none}
.mark{display:flex;align-items:center;gap:10px;font-weight:700;font-size:18px}
.mark svg{width:28px;height:28px}
.bar .links{display:flex;gap:26px;margin-left:auto;color:var(--text-2);font-size:15px}
.bar .links a:hover,.bar .links a[aria-current]{color:var(--text)}
.bar .end{display:flex;align-items:center;gap:18px}
.bar .swap{display:inline-flex;align-items:center;gap:6px;height:var(--h-md);color:var(--text-2);font-size:15px;font-weight:500}
.bar .swap svg{width:18px;height:18px}
.bar .swap:hover{color:var(--text)}
.bar .login{color:var(--text-2);font-size:15px;font-weight:500}
.bar .login:hover{color:var(--text)}
.bar .me{display:flex;align-items:center;gap:10px;padding:4px 14px 4px 4px;border-radius:var(--radius-full);background:var(--surface);font-size:14.5px;font-weight:600}
.bar .me .face{border-radius:50%}
.foot{margin-top:auto;padding:64px var(--m) 40px;background:#191919}
main+.foot,.foot.gap{margin-top:16vh}
.fcols{display:grid;grid-template-columns:1.6fr repeat(4,1fr);gap:40px}
.fbrand .mark{display:inline-flex;align-items:center;gap:10px;font-size:22px}.fbrand .mark svg{width:32px;height:32px}
.fbrand p{margin-top:12px;max-width:30ch;color:var(--text-2);font-size:15px}
.fcols h2{margin-bottom:14px;color:var(--text-2);font-size:14px;font-weight:600}
.fcols a{display:block;padding:4px 0;font-size:15px}
.fcols div>a:hover{color:var(--accent)}
.fbottom{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-top:56px;color:var(--text-3);font-size:13.5px}
.lang{display:inline-flex;padding:4px;border-radius:var(--radius-full);background:var(--surface)}
.lang a{padding:6px 12px;border-radius:var(--radius-full);color:var(--text-2)}
.lang a[aria-current]{background:var(--surface-3);color:var(--text)}
@media (max-width:900px){.bar{gap:16px}.bar .links{display:none}.bar .end{margin-left:auto}.fcols{grid-template-columns:1fr 1fr}.fbrand{grid-column:1/-1}}
@media (max-width:520px){.bar .login,.bar .me span:last-child{display:none}.bar .me{padding:4px}.bar{gap:10px}.bar .end{gap:10px}.fbottom{flex-direction:column;align-items:flex-start}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}
`;

export interface DocHead {
  title: string;
  desc: string;
  /** Sayfanın tam adresi. */
  url: string;
  /** Link önizlemesinin görseli (mutlak adres). */
  image: string;
  large?: boolean;
  noindex?: boolean;
}

export interface DocOptions {
  lang: Lang;
  head: DocHead;
  /** Sayfanın yolu (dil bağlantıları). */
  path: string;
  /** Her dilde ayrı adresi olan sayfalar (rehberler); ötekilerin adresi `altPaths`tan. */
  alt?: AltPaths;
  /** Arama motorları için yapısal veri (schema.org). */
  ld?: unknown;
  header?: Omit<HeaderOptions, "lang" | "path">;
  style?: string;
  /** Sayfanın kendi öğeleri, `<head>`'e (ön yükleme gibi). */
  headExtra?: string;
  script?: { nonce: string; code: string };
}

/** Bütün sayfalar aynı iskeletten: üst çubuk, içerik, alt bilgi. */
export function documentHtml(o: DocOptions, body: string): string {
  const h = o.head;
  const origin = new URL(h.url).origin;
  const alt = h.noindex ? null : (o.alt ?? altPaths(o.path));
  const seo = h.noindex
    ? ""
    : `
<link rel="canonical" href="${esc(alt ? origin + alt[o.lang] : h.url)}">${
        alt
          ? `
<link rel="alternate" hreflang="tr" href="${esc(origin + alt.tr)}">
<link rel="alternate" hreflang="en" href="${esc(origin + alt.en)}">
<link rel="alternate" hreflang="x-default" href="${esc(origin + alt.en)}">`
          : ""
      }${
        o.ld
          ? `
<script type="application/ld+json">${JSON.stringify(o.ld).replace(/</g, "\\u003c")}</script>`
          : ""
      }`;
  return `<!doctype html>
<html lang="${o.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(h.title)}</title>
<meta name="description" content="${esc(h.desc)}">${h.noindex ? `
<meta name="robots" content="noindex">` : ""}${seo}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Cubby">
<meta property="og:title" content="${esc(h.title)}">
<meta property="og:description" content="${esc(h.desc)}">
<meta property="og:url" content="${esc(h.url)}">
<meta property="og:image" content="${esc(h.image)}">${h.large ? `
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">` : ""}
<meta name="twitter:card" content="${h.large ? "summary_large_image" : "summary"}">
<meta name="theme-color" content="#202020">
<meta name="google-site-verification" content="_SWnHvL0z-OmWgljLSoeTIq5RWKto4QbdHutFBGsve8">
<link rel="icon" href="/icon.png">
<link rel="icon" type="image/svg+xml" href="/logo.svg">
<link rel="preload" as="font" type="font/woff2" href="/fonts/inter-latin-wght-normal.woff2" crossorigin>${o.headExtra ?? ""}
<style>${THEME_STYLE}${o.style ?? ""}</style>
</head>
<body>
${siteHeader({ lang: o.lang, path: o.path, alt: o.alt, ...o.header })}
${body}
${siteFooter(o.lang, o.path, o.alt)}${o.script ? `
<script nonce="${o.script.nonce}">${TAP_SCRIPT}${o.script.code}</script>` : ""}
</body>
</html>`;
}
