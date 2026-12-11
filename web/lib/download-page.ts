/**
 * `/download`: Cubby'yi indirme sayfası. Girişle aynı dünyada geçer ama gece yerine sabah: kafalar
 * zeminde sıra bekler, ortada tek bir büyük indirme düğmesi ve kurulumun üç adımı. Dosyanın kendisi
 * `/download/windows`'tan (`api/download.ts`, sabit küçük indiriciye yönlendirir); altındaki küçük
 * bağlantı `/download/windows/full` ile son tam kurulum dosyasını verir.
 */

import type { Lang } from "./i18n.js";
import { formatSize, type LatestRelease } from "./release.js";
import { SCENE_CSS, sceneHtml } from "./scene.js";
import { DOWNLOAD_FILE, DOWNLOAD_FULL, documentHtml, JOIN_PATH, esc as e, LOGO, RELEASES_URL, type HeaderUser } from "./theme.js";

const TEXT = {
  tr: {
    title: "Cubby'yi indir",
    desc: "Windows için Cubby: arkadaşlarınla Minecraft, kendi bilgisayarında. Ücretsiz ve açık kaynak.",
    lede: "Arkadaşlarınla Minecraft, kendi bilgisayarında.",
    button: "Windows için indir",
    facts: ["Windows 10 / 11", "Ücretsiz", "Açık kaynak", "Reklam yok"],
    version: (v: string) => `Sürüm ${v}`,
    stepsTitle: "Üç adımda hazır",
    steps: [
      ["İndir ve aç", "Windows \"bilinmeyen yayımcı\" derse: Ek bilgi › Yine de çalıştır."],
      ["Kur", "Bir dakika sürer. Sonra Cubby kendini kendisi günceller."],
      ["Dünyanı aç ya da katıl", "Yeni dünya kur, ya da arkadaşının 6 karakterlik koduyla gir."],
    ] as [string, string][],
    full: "Tam kurulum dosyası",
    releases: "Tüm sürümler",
    haveCode: "Davet kodum var",
  },
  en: {
    title: "Download Cubby",
    desc: "Cubby for Windows: Minecraft with your friends, on your own computer. Free and open source.",
    lede: "Minecraft with your friends, on your own computer.",
    button: "Download for Windows",
    facts: ["Windows 10 / 11", "Free", "Open source", "No ads"],
    version: (v: string) => `Version ${v}`,
    stepsTitle: "Ready in three steps",
    steps: [
      ["Download and open", "If Windows says \"unknown publisher\": More info › Run anyway."],
      ["Install", "Takes a minute. After that, Cubby keeps itself up to date."],
      ["Open your world or join", "Create a new world, or join with your friend's 6-character code."],
    ] as [string, string][],
    full: "Full installer",
    releases: "All releases",
    haveCode: "I have a code",
  },
};

const ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v12m0 0-5-5m5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const STYLE = `
.auth>.page.dlp{display:grid;grid-template-columns:minmax(0,880px);justify-content:center;align-content:center;padding:100px var(--m,24px) 150px}
.dlcard{justify-self:center;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);width:min(880px,100%);overflow:hidden;border:1px solid rgba(255,255,255,.1);border-radius:32px;background:rgba(30,30,30,.86);backdrop-filter:blur(22px) saturate(1.2);box-shadow:0 40px 100px rgba(20,10,30,.45)}
.dlmain{display:grid;align-content:start;gap:18px;padding:40px}
.dlmain .mark{width:56px;height:56px}.dlmain .mark svg{width:56px;height:56px}
.dlmain h1{margin:0;font-size:44px;line-height:1.05;letter-spacing:-.03em}
.dlmain p{margin:0;color:var(--text-2);font-size:17px}
.dlbtn{display:flex;align-items:center;gap:14px;height:64px;margin-top:6px;padding:0 26px;border-radius:999px;background:var(--accent);color:#10210a;font-size:18px;font-weight:700;text-decoration:none;box-shadow:0 10px 30px rgba(108,192,74,.35);transition:transform .2s,box-shadow .2s}
.dlbtn:hover{transform:translateY(-2px);box-shadow:0 16px 36px rgba(108,192,74,.45)}
.dlbtn:active{transform:scale(.98)}
.dlbtn svg{width:22px;height:22px;flex:none}
.full{justify-self:start;margin-top:-6px;color:var(--text-2);font-size:14px;font-weight:550;text-decoration:underline;text-decoration-color:rgba(255,255,255,.25);text-underline-offset:3px}
.full:hover{color:var(--text)}
.full small{color:var(--text-3);font-size:13px}
.facts{display:flex;flex-wrap:wrap;gap:6px 14px;margin:0;padding:0;list-style:none;color:var(--text-3);font-size:13px;font-weight:550}
.facts li+li::before{content:"·";margin-right:14px}
.dlside{display:grid;align-content:start;gap:16px;padding:40px;background:rgba(255,255,255,.04);border-left:1px solid rgba(255,255,255,.07)}
.dlside h2{margin:0;color:var(--text-2);font-size:13px;font-weight:650;letter-spacing:.06em;text-transform:uppercase}
.dlside ol{display:grid;gap:16px;margin:0;padding:0;list-style:none;counter-reset:s}
.dlside li{display:grid;grid-template-columns:34px 1fr;gap:2px 14px;counter-increment:s}
.dlside li::before{content:counter(s);grid-row:span 2;display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:var(--surface-2);color:var(--text);font-weight:700}
.dlside b{font-size:15px;font-weight:650}
.dlside span{color:var(--text-2);font-size:14px;line-height:1.45}
.dlside .links{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
@media (max-width:820px){.dlcard{grid-template-columns:1fr}.dlside{border-left:0;border-top:1px solid rgba(255,255,255,.07)}.dlmain,.dlside{padding:26px}.dlmain h1{font-size:34px}.dlbtn{gap:10px;height:58px;padding:0 20px;font-size:16px;white-space:nowrap}.auth>.page.dlp{padding-top:24px;padding-bottom:170px}}
`;

export function downloadPage(lang: Lang, origin: string, release: LatestRelease | null, user: HeaderUser = null): string {
  const t = TEXT[lang];
  const size = release ? formatSize(release.size) : "";
  const facts = [...(release ? [t.version(release.version)] : []), ...t.facts];
  const body = `<div class="auth">${sceneHtml("dawn", lang)}<main class="page dlp">
<section class="dlcard">
<div class="dlmain">
<span class="mark">${LOGO}</span>
<h1>${e(t.title)}</h1>
<p>${e(t.lede)}</p>
<a class="dlbtn" href="${DOWNLOAD_FILE}">${ARROW}${e(t.button)}</a>
<a class="full" href="${DOWNLOAD_FULL}">${e(t.full)}${size ? ` <small>· ${e(size)}</small>` : ""}</a>
<ul class="facts">${facts.map((f) => `<li>${e(f)}</li>`).join("")}</ul>
</div>
<div class="dlside">
<h2>${e(t.stepsTitle)}</h2>
<ol>${t.steps.map(([b, s]) => `<li><b>${e(b)}</b><span>${e(s)}</span></li>`).join("")}</ol>
<div class="links"><a class="btn sm ghost" href="${RELEASES_URL}" rel="noopener">${e(t.releases)}</a><a class="btn sm ghost" href="${JOIN_PATH}">${e(t.haveCode)}</a></div>
</div>
</section>
</main></div>`;
  return documentHtml(
    {
      lang,
      head: { title: `${t.title} — Cubby`, desc: t.desc, url: `${origin}/download`, image: `${origin}/icon.png` },
      path: "/download",
      header: { user },
      style: SCENE_CSS + STYLE,
    },
    body,
  );
}
