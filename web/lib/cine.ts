/**
 * Ana sayfanın hikâyesi: bir akşam, plandan (19:40) ertesi güne kadar tek kaydırılan 3B sahnede. Çizim `public/site/cine.js`te; buradaki metinler gerçek HTML'dir, betik ya da WebGL2 yoksa düz akar.
 */
import type { Lang } from "./i18n.js";
import { esc as e } from "./theme.js";

const TEXT = {
  tr: { end: "Dört ada, tek dünya.", endText: "Port açmak yok, kiralık sunucu yok. Herkes senin bilgisayarındaki dünyada.", skip: "Özelliklere geç", next: "Ertesi gün 17:05", own: "Kendi launcher'ıyla gelir", all: "Herkes içeride.", shader: "Tek tıkla shader", boost: "Hızlandırıcı açıldı", know: "Sen açınca haberleri olur" },
  en: { end: "Four islands, one world.", endText: "No port forwarding, no rented server. Everyone is in the world on your computer.", skip: "Skip to features", next: "Next day 17:05", own: "They bring their own launcher", all: "Everyone's in.", shader: "Shaders in one click", boost: "Booster is on", know: "They know when you're on" },
};

export interface CineParts {
  hero: string;
  storyTitle: string;
  storyLead: string;
  /** plan: üç arkadaş; sonra Fırat; sonra Eto. */
  says: [string, string, string, string, string];
  /** Enes'in launcher'ı; shader (Arda, Fırat); kasma (Eto, Fırat, Eto); ertesi gün Enes. */
  later: [string, string, string, string, string, string, string];
  launchText: string;
  launchPanel: string;
  shaderText: string;
  shaderPanel: string;
  boostText: string;
  boostPanel: string;
  nextNote: string;
  toast: string;
  names: [string, string, string, string];
  setupTitle: string;
  setupNote: string;
  steps: string[];
  inviteTitle: string;
  inviteText: string;
  cta: string;
}

/**
 * Sahne düzeni yazılar çizilmeden kurulur; sonradan kurulursa düz akan yazılar üst üste sönerken görünür.
 * `cine.js` (defer) sahneyi başlatamadıysa DOMContentLoaded'da düz metne dönülür.
 */
const ILK = `(()=>{if(!window.WebGL2RenderingContext)return;const c=document.getElementById("cine").classList,h=document.documentElement.classList;c.add("cine-on");h.add("has-cine");
addEventListener("DOMContentLoaded",()=>{if(!window.__cine){c.remove("cine-on");h.remove("has-cine")}})})()`;

export function cineHtml(lang: Lang, p: CineParts, nonce: string): string {
  const t = TEXT[lang];
  const say = (at: number, a: number, b: number, text: string, me = false) =>
    `<div class="c-say${me ? " me" : ""}" data-at="${at}" data-a="${a}" data-b="${b}"><p><b>${e(p.names[at])}</b>${e(text)}</p></div>`;
  return `<section class="cine" id="cine">
<script nonce="${nonce}">${ILK}</script>
<i class="c-how" id="how" aria-hidden="true"></i>
<div class="c-pin">
<canvas id="cine-c" aria-hidden="true"></canvas>
<div class="c-shade" aria-hidden="true"></div>
<div class="c-dim" data-a="9.24" data-b="99" aria-hidden="true"></div>
<div class="c-cap c-hero on" data-a="-1" data-b=".55">${p.hero}</div>
<div class="c-clock" data-a=".95" data-b="10.16" aria-hidden="true"><span data-clock="${e(t.next)}">19:40</span></div>
<div class="c-cap c-low" data-a="1.02" data-b="2.02"><h2>${e(p.storyTitle)}</h2></div>
${say(1, 1.14, 1.98, p.says[0])}
${say(2, 1.4, 1.98, p.says[1])}
${say(3, 1.66, 1.98, p.says[2])}
${say(0, 2.16, 2.52, p.says[3], true)}
<div class="c-cap c-left" data-a="2.52" data-b="3.54"><h2>${e(p.setupTitle)}</h2><div class="c-bar"><i data-prog></i></div><ul>${p.steps.map((s) => `<li data-step>${e(s)}</li>`).join("")}</ul><p>${e(p.setupNote)}</p></div>
<div class="c-code" data-at="kod" data-a="3.58" data-b="4.1" aria-label="K7M-2QX"><div>${[..."K7M-2QX"].map((c) => (c === "-" ? `<i data-tile></i>` : `<span data-tile>${c}</span>`)).join("")}</div></div>
<div class="c-cap c-low" data-a="3.62" data-b="4.02"><h2>${e(p.inviteTitle)}</h2><p>${e(p.inviteText)}</p></div>
${say(1, 4.4, 4.7, p.says[4])}
${say(2, 4.84, 5.36, p.later[0])}
<div class="c-cap c-left" data-a="4.94" data-b="5.44"><h2>${e(t.own)}</h2><div class="panel" data-ui>${p.launchPanel}</div><p>${e(p.launchText)}</p></div>
<div class="c-cap c-low" data-a="5.96" data-b="6.4"><h2>${e(t.all)}</h2></div>
${say(3, 6.5, 6.9, p.later[1])}
${say(0, 6.92, 7.44, p.later[2], true)}
<div class="c-cap c-low c-shd" data-a="6.98" data-b="7.46"><div><h2>${e(t.shader)}</h2><p>${e(p.shaderText)}</p></div><div class="panel" data-ui>${p.shaderPanel}</div></div>
${say(1, 7.62, 8.1, p.later[3])}
${say(0, 8.12, 8.42, p.later[4], true)}
<div class="c-cap c-left" data-a="8.16" data-b="8.84"><h2>${e(t.boost)}</h2><div class="panel" data-ui>${p.boostPanel}</div><p>${e(p.boostText)}</p></div>
${say(1, 8.46, 8.8, p.later[5])}
<div class="c-cap c-left" data-a="9.36" data-b="9.84"><h2>${e(t.know)}</h2><div class="panel" data-ui>${p.toast}</div><p>${e(p.nextNote)}</p></div>
${say(2, 9.44, 9.74, p.later[6])}
<div class="c-cap c-low c-end" data-a="10.22" data-b="99"><h2>${e(t.end)}</h2><p>${e(t.endText)}</p><div class="cta">${p.cta}</div></div>
<a class="c-skip" href="#features" data-a=".95" data-b="10.16">${e(t.skip)}</a>
</div>
</section>
<script nonce="${nonce}" src="/site/motor.js" defer></script><script nonce="${nonce}" src="/site/cine.js" defer></script>`;
}

export const CINE_CSS = `
.cine{position:relative;background:#1b2038}
.c-how{position:absolute;top:10%;left:0}
.c-pin canvas,.c-shade,.c-dim,.c-clock,.c-skip{display:none}
.c-cap{padding:12vh var(--m)}.c-cap h2{font-size:clamp(38px,4.6vw,72px);line-height:1;letter-spacing:-.035em;font-weight:740;text-wrap:balance}
.c-hero h1{max-width:13ch;font-size:clamp(44px,5.6vw,92px);line-height:.96;letter-spacing:-.04em;font-weight:760;text-wrap:balance}
.c-hero .lead{margin-top:24px;font-size:20px;max-width:34ch}
.c-say{padding:8px var(--m)}.c-say p{display:inline-block;padding:11px 16px;border-radius:18px;background:#f6f4ef;color:#1b1b1b;font-size:16.5px;line-height:1.35;font-weight:500}
.c-say b{display:block;margin-bottom:1px;color:#6b665c;font-size:12.5px;font-weight:650}
.c-say.me p{background:#6CC04A;color:#10200a}.c-say.me b{color:#23461a}
.c-code>div{display:flex;gap:8px;align-items:center;justify-content:center}
.c-code span{display:grid;place-items:center;width:clamp(42px,5.4vw,84px);aspect-ratio:.86;border-radius:22%;background:#f6f4ef;color:#1b1b1b;font:750 clamp(26px,3.5vw,54px)/1 var(--mono);box-shadow:0 10px 40px rgba(0,0,0,.4)}
.c-code i{width:clamp(14px,1.5vw,24px);aspect-ratio:1;border-radius:32%;background:var(--accent);box-shadow:0 0 34px var(--accent)}
.c-left ul{display:grid;gap:10px;margin:22px 0 0;padding:0;list-style:none;font-size:18px;font-weight:550}
.c-left p{max-width:34ch;margin-top:22px;color:rgba(255,255,255,.82)}
.c-bar{height:6px;max-width:360px;margin-top:26px;border-radius:3px;background:rgba(255,255,255,.2);overflow:hidden}.c-bar i{display:block;height:100%;background:var(--accent);transform-origin:0 50%}
.cine-on{height:1040svh}
.cine-on::after{content:"";position:absolute;left:0;right:0;bottom:0;height:26svh;background:linear-gradient(transparent,var(--bg));pointer-events:none}
.cine-on .c-pin{position:sticky;top:0;height:100svh;overflow:hidden}
.cine-on canvas{display:block;position:absolute;inset:0;width:100%;height:100%}
.cine-on .c-shade{display:block;position:absolute;inset:0;background:linear-gradient(180deg,rgba(12,15,32,.5),transparent 18%),linear-gradient(0deg,rgba(10,13,30,.62),transparent 34%)}
.cine-on .c-dim{display:block;inset:0;background:linear-gradient(90deg,rgba(12,16,34,.62),rgba(12,16,34,.3) 32%,transparent 58%)}
.cine-on [data-a]{position:absolute;opacity:0;visibility:hidden;transition:opacity .4s,visibility 0s .4s,translate .6s cubic-bezier(.2,.8,.2,1);translate:0 18px}
.cine-on [data-a].on{opacity:1;visibility:visible;transition-delay:0s;translate:0 0}
.cine-on .c-cap{padding:0;left:var(--m);text-shadow:0 2px 24px rgba(8,10,26,.55)}
.cine-on .c-hero{top:50%;transform:translateY(-46%);width:min(46vw,720px)}
.c-hero .cta~.meta{color:rgba(255,255,255,.86)}
.cine-on .c-left{top:50%;transform:translateY(-48%);width:min(38vw,460px)}
.cine-on .c-low{bottom:7vh;right:var(--m)}.cine-on .c-low p{margin-top:12px;font-size:19px;max-width:44ch}
.cine-on .c-end{bottom:24svh}.cine-on .c-end .cta{margin-top:24px}
.c-cap .panel{max-width:360px;margin-top:24px;text-shadow:none}.c-cap .panel h5{margin-bottom:12px}
.cine-on .c-shd{display:flex;gap:32px;align-items:flex-end;right:220px}.c-shd .panel{flex:none;width:300px;margin:0}
.c-sh{display:flex;gap:14px;align-items:center}.c-sh img{width:108px;height:68px;border-radius:12px;object-fit:cover}.c-sh b{display:block;font-size:15px}.c-sh span{color:var(--text-2)}.c-sh i{display:inline-block;margin-top:6px;padding:3px 10px;border-radius:999px;background:#fff;color:#151515;font-style:normal;font-weight:600}
.cine-on .c-clock{display:block;left:var(--m);top:88px;font-size:clamp(28px,2.6vw,40px);font-weight:720;letter-spacing:-.02em;font-variant-numeric:tabular-nums;text-shadow:0 2px 20px rgba(8,10,26,.6)}
.cine-on .c-skip{display:block;right:var(--m);bottom:7vh;padding:10px 0;font-size:15px;color:rgba(255,255,255,.8)}.cine-on .c-skip:hover{color:#fff}
.cine-on .c-say,.cine-on .c-code{left:0;top:0;width:max-content;padding:0;translate:0 0}
.cine-on .c-say p{position:absolute;left:0;bottom:0;width:max-content;max-width:min(270px,44vw);transform:translate(-50%,0) scale(.7);transform-origin:50% 100%;transition:transform .5s cubic-bezier(.2,1.5,.4,1);box-shadow:0 12px 40px rgba(6,8,24,.4)}
.cine-on .c-say.on p{transform:translate(-50%,0)}
.cine-on .c-say p::after{content:"";position:absolute;left:50%;bottom:-6px;width:14px;height:14px;margin-left:-7px;border-radius:3px;background:inherit;rotate:45deg}
.cine-on .c-code>div{position:absolute;bottom:0;width:max-content;transform:translateX(-50%)}
.cine-on .c-left li{opacity:.45;transition:opacity .3s}.cine-on .c-left li::before{content:"";display:inline-block;width:10px;height:10px;margin-right:12px;border-radius:3.5px;background:rgba(255,255,255,.4);transition:background .3s,scale .3s}
.cine-on .c-left li.ok{opacity:1}.cine-on .c-left li.ok::before{background:var(--accent);scale:1.25}
.has-cine .bar{position:fixed;inset:0 0 auto;background:none;transition:background .3s}.has-cine .bar.solid{background:var(--bg)}
.has-cine .bar .links,.has-cine .bar .login,.has-cine .bar .swap{color:rgba(255,255,255,.86)}
@media (max-width:820px){
.cine-on .c-hero{top:86px;transform:none;width:auto;right:var(--m)}.c-hero h1{font-size:clamp(36px,10.4vw,60px)}.c-hero .lead{margin-top:16px;font-size:17px}.c-hero .cta{margin-top:22px}
.cine-on .c-left{top:140px;transform:none;width:auto;right:var(--m)}.c-left ul{gap:6px;margin-top:16px;font-size:16px}.c-left p{margin-top:14px;font-size:15.5px}.c-bar{margin-top:16px}
.cine-on .c-say p{font-size:14.5px;padding:9px 13px}.cine-on .c-low p{font-size:16.5px}.cine-on .c-skip{bottom:16px}.cine-on .c-low{bottom:64px}.cine-on .c-end{bottom:24svh}.c-cap .panel{margin-top:16px;padding:14px}.cine-on .panel~p{display:none}.cine-on .c-shd{display:block;right:var(--m)}.c-shd .panel{margin-top:14px}.c-code>div{gap:5px!important}}
`;
