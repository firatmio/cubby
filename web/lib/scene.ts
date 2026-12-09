/**
 * Giriş (gece), indirme (şafak) ve katıl (maden) sayfalarının arka plan sahnesi: gökyüzü, bloklu zemin ve kafalar.
 *
 * Bazı kafalar geliştiricilere küçük birer selam: üzerine gelince Minecraft'taki gibi ad etiketi
 * çıkar, tıklayınca o adın oyundaki şakası olur (Dinnerbone ters döner, jeb_ renk değiştirir…).
 * Betik yok: her kafa bir `<label>` ve gizli bir onay kutusu, efektler `:has(:checked)` ile. Böylece
 * betiksiz (nonce'suz) giriş sayfalarında da çalışır.
 */

import { presetUrl } from "./avatar.js";
import type { Lang } from "./i18n.js";
import { esc as e, REPO_URL, skinFace } from "./theme.js";

export type SceneKind = "night" | "dawn" | "mine";

/** Kafaların selam verdiği adlar. `firat` Cubby'yi yapan; diğerleri Minecraft geliştiricileri. */
type Egg = "notch" | "jeb" | "dinnerbone" | "grumm" | "c418" | "firat";
const TAG: Record<Egg, string> = { notch: "Notch", jeb: "jeb_", dinnerbone: "Dinnerbone", grumm: "Grumm", c418: "C418", firat: "firatmio" };

const HI: Record<Lang, { hi: string; made: string }> = {
  tr: { hi: "Selam! Cubby'yi ben yaptım.", made: "GitHub'da kaynak kodu" },
  en: { hi: "Hi! I made Cubby.", made: "Source code on GitHub" },
};
const OWNER_URL = REPO_URL.replace(/\/[^/]+$/, "");

/** [preset, sol, üst, boyut, gecikme, selam] */
type Floater = [number, string, string, number, number, Egg | null];
/** [preset, yatay konum (sol ya da sağ), alttan, boyut, gecikme, selam] */
type Stander = [number, string, number, number, number, Egg | null];

const NIGHT_FLOAT: Floater[] = [
  [3, "9%", "24%", 60, 0, "notch"],
  [2, "17%", "58%", 42, 1.4, "dinnerbone"],
  [4, "84%", "20%", 52, 0.7, "jeb"],
  [6, "89%", "52%", 66, 2.1, "c418"],
  [1, "5%", "42%", 30, 2.8, null],
  [5, "76%", "40%", 32, 3.4, "grumm"],
];
/** İndirme sayfası: kafalar zeminde sıra bekliyor. */
const QUEUE: Stander[] = [
  [3, "left:5%", 96, 54, 0, "notch"],
  [4, "left:11%", 92, 44, 0.5, "jeb"],
  [2, "left:16.5%", 100, 38, 1, "dinnerbone"],
  [5, "right:17%", 98, 40, 0.3, "grumm"],
  [6, "right:10.5%", 94, 50, 0.8, "c418"],
  [0, "right:4.5%", 100, 58, 1.3, "firat"],
];

function bubble(lang: Lang): string {
  const t = HI[lang];
  return `<span class="bubble">${e(t.hi)}<a href="${OWNER_URL}" rel="noopener" tabindex="-1">${e(t.made)} ↗</a></span>`;
}

/** Tek kafa; selamı varsa etiket, onay kutusu ve efekti ile. */
function egg(cls: string, style: string, n: number, size: number, who: Egg | null, lang: Lang): string {
  const face = skinFace(presetUrl(n), size);
  if (!who) return `<span class="${cls}" style="${style}">${face}</span>`;
  return `<label class="${cls} egg egg-${who}" style="${style}"><input type="checkbox" tabindex="-1"><span class="tag">${e(TAG[who])}</span>${face}<i class="fx"></i>${who === "firat" ? bubble(lang) : ""}</label>`;
}

const ground = (kind: SceneKind) =>
  [88, 104, 92, 80, 96, 112, 90]
    .map((h, i) => `<b style="height:${h}px">${kind !== "mine" && (i === 1 || i === 5) ? `<em class="flower f${i}"></em>` : ""}</b>`)
    .join("");

/** `bare`: sahnenin kendi göğü çizilmez (ana sayfada gök, kaydırmaya bağlı katmanlarla verilir). */
export function sceneHtml(kind: SceneKind, lang: Lang, bare = false): string {
  const sky =
    kind === "night"
      ? `<i class="stars"></i><i class="stars s2"></i><i class="moon"></i><i class="cloud c1"></i><i class="cloud c2"></i>`
      : kind === "mine"
        ? `<i class="ceil">${[64, 40, 84, 52, 30, 72, 46, 60].map((h) => `<b style="height:${h}px"></b>`).join("")}</i><i class="ore o1"></i><i class="ore o2"></i><i class="ore o3"></i><i class="ore o4"></i><i class="ore o5"></i><i class="torch t1"></i><i class="torch t2"></i>`
        : `<i class="sun"></i><i class="cloud c1"></i><i class="cloud c2"></i><i class="cloud c3"></i>`;
  const heads =
    kind === "night"
      ? NIGHT_FLOAT.map(([n, l, t, s, d, w]) => egg("float", `left:${l};top:${t};animation-delay:-${d}s`, n, s, w, lang)).join("")
      : QUEUE.map(([n, x, b, s, d, w]) => egg("stand", `${x};bottom:${b}px;animation-delay:-${d}s`, n, s, w, lang)).join("");
  const peeks = kind === "night" ? egg("peek p1", "", 0, 56, "firat", lang) + egg("peek p2", "", 7, 46, null, lang) : "";
  return `<div class="scene ${kind}${bare ? " bare" : ""}">
<div class="ssky" aria-hidden="true">${sky}</div>
${heads}
<div class="ground">${ground(kind)}${peeks}</div>
</div>`;
}

export const SCENE_CSS = `
.auth{position:relative;isolation:isolate;min-height:calc(100svh - 68px);overflow:hidden}
.auth>.page{position:relative;z-index:1;min-height:calc(100svh - 68px);align-content:center;padding-bottom:150px;pointer-events:none}
.auth>.page>*{pointer-events:auto}
.scene{position:absolute;inset:0;z-index:0}
.scene.night{background:linear-gradient(180deg,#1b1d33 0%,#2e2b4f 38%,#5a4467 66%,#b8737a 86%,#e3a27f 100%)}
/* Maden: taş duvar (48 px bloklar), tavan, parlayan cevherler, sıcak meşale ışığı. */
.scene.mine{background:radial-gradient(38% 46% at 27% 44%,rgba(255,150,60,.22),transparent 70%),radial-gradient(38% 46% at 73% 38%,rgba(255,150,60,.18),transparent 70%),linear-gradient(90deg,rgba(0,0,0,.22) 2px,transparent 2px) 0 0/48px 48px,linear-gradient(rgba(0,0,0,.22) 2px,transparent 2px) 0 0/48px 48px,radial-gradient(rgba(0,0,0,.18) 25%,transparent 27%) 12px 18px/24px 24px,linear-gradient(180deg,#3a3633,#46413d 55%,#2c2927)}
.ceil{inset:0 0 auto 0;display:flex;align-items:flex-start}
.ceil b{flex:1;background:radial-gradient(#4b4743 30%,transparent 32%) 0 0/22px 22px,#5f5a55;box-shadow:inset 0 -10px 0 rgba(0,0,0,.25),0 14px 30px rgba(0,0,0,.35)}
.ore{width:48px;height:48px;background:radial-gradient(rgba(0,0,0,.15) 30%,transparent 32%) 0 0/16px 16px,#6d6863;box-shadow:inset 0 0 0 2px rgba(0,0,0,.2)}
.ore::before{content:"";position:absolute;left:10px;top:12px;width:8px;height:8px;background:var(--c);box-shadow:16px 6px 0 var(--c),6px 20px 0 var(--c),22px 24px 0 var(--c),26px -2px 0 var(--c),0 0 14px var(--c);animation:glint 3.2s ease-in-out infinite}
@keyframes glint{50%{filter:brightness(1.7)}}
.ore.o1{--c:#5fe3dc;left:8%;top:34%}.ore.o2{--c:#f2c94c;right:9%;top:24%}.ore.o3{--c:#e5484d;left:20%;top:64%;transform:scale(.8)}.ore.o4{--c:#3fd46b;right:22%;top:60%;transform:scale(.75)}.ore.o5{--c:#5fe3dc;left:46%;top:14%;transform:scale(.6)}
.ore.o2::before{animation-delay:-1.1s}.ore.o3::before{animation-delay:-2s}.ore.o4::before{animation-delay:-.6s}
.torch{width:8px;height:28px;background:linear-gradient(#ffcf5a 0 8px,#8a5a2e 8px)}
.torch::before{content:"";position:absolute;left:-1px;top:-9px;width:10px;height:10px;background:#ffd25a;box-shadow:0 0 24px 10px rgba(255,180,70,.55),0 0 120px 70px rgba(255,150,50,.16);animation:flick 1.6s steps(3) infinite}
@keyframes flick{50%{background:#ffb13b;box-shadow:0 0 20px 8px rgba(255,170,60,.5),0 0 110px 64px rgba(255,150,50,.13)}}
.torch.t1{left:27%;top:42%}.torch.t2{right:27%;top:36%}
.mine .ground b{background:linear-gradient(#7a756f 0 6px,transparent 6px),radial-gradient(#4d4946 30%,transparent 32%) 0 0/22px 22px,#615c58;box-shadow:inset 0 -60px 60px -40px rgba(0,0,0,.55)}
.scene.dawn{background:linear-gradient(180deg,#3f6fb0 0%,#79a6d8 34%,#e9b9a4 68%,#ffd29a 88%,#ffe3a8 100%)}
.ssky{position:absolute;inset:0;pointer-events:none}
.ssky i{position:absolute;display:block}
.stars{inset:0 0 40% 0;background-image:radial-gradient(1.5px 1.5px at 12% 18%,#fff,transparent),radial-gradient(1px 1px at 28% 8%,#fff,transparent),radial-gradient(1.5px 1.5px at 44% 26%,#fff,transparent),radial-gradient(1px 1px at 63% 12%,#fff,transparent),radial-gradient(1.5px 1.5px at 72% 30%,#fff,transparent),radial-gradient(1px 1px at 91% 9%,#fff,transparent),radial-gradient(1px 1px at 6% 36%,#fff,transparent),radial-gradient(1px 1px at 54% 6%,#fff,transparent);opacity:.8;animation:tw 4s ease-in-out infinite}
.stars.s2{background-image:radial-gradient(1px 1px at 20% 30%,#fff,transparent),radial-gradient(1.5px 1.5px at 36% 14%,#fff,transparent),radial-gradient(1px 1px at 58% 34%,#fff,transparent),radial-gradient(1.5px 1.5px at 80% 6%,#fff,transparent),radial-gradient(1px 1px at 96% 28%,#fff,transparent);animation-delay:-2s}
@keyframes tw{50%{opacity:.35}}
.moon{right:14%;top:9%;width:44px;height:44px;background:#f6ecc9;box-shadow:0 0 0 6px rgba(246,236,201,.12),0 0 60px rgba(246,236,201,.35)}
.moon::after{content:"";position:absolute;left:10px;top:12px;width:9px;height:9px;background:#e3d6ab;box-shadow:16px 12px 0 -2px #e3d6ab,6px 20px 0 -3px #e3d6ab}
.scene.bare{background:none}
.sun{left:50%;bottom:96px;width:120px;height:120px;margin-left:-60px;background:#fff1b0;box-shadow:0 0 0 14px rgba(255,236,160,.28),0 0 0 32px rgba(255,226,150,.14),0 0 160px 40px rgba(255,214,140,.55);animation:rise 3s cubic-bezier(.2,.8,.2,1) both}
@keyframes rise{from{transform:translateY(80px)}}
.cloud{height:18px;background:rgba(255,255,255,.14);animation:drift 70s linear infinite}
.dawn .cloud{background:rgba(255,255,255,.55)}
.cloud::before,.cloud::after{content:"";position:absolute;background:inherit}
.cloud::before{left:18px;top:-12px;width:46px;height:12px}.cloud::after{left:36px;top:-22px;width:20px;height:10px}
.cloud.c1{top:16%;left:-10%;width:110px}
.cloud.c2{top:34%;left:-30%;width:150px;animation-duration:95s;animation-delay:-40s;opacity:.7}
.cloud.c3{top:8%;left:-20%;width:90px;animation-duration:80s;animation-delay:-62s;opacity:.8}
@keyframes drift{to{transform:translateX(130vw)}}
.float{position:absolute;animation:bob 6s ease-in-out infinite;filter:drop-shadow(0 10px 18px rgba(20,10,30,.45))}
.float .face{border-radius:18%}
@keyframes bob{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-14px) rotate(4deg)}}
.stand{position:absolute;z-index:1;animation:hop 2.6s ease-in-out infinite;filter:drop-shadow(0 8px 10px rgba(0,0,0,.35))}
.stand .face{border-radius:14%}
@keyframes hop{0%,70%,100%{transform:translateY(0)}80%{transform:translateY(-12px)}88%{transform:translateY(0) scaleY(.94)}}
.ground{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:flex-end;height:120px}
.ground b{position:relative;flex:1;background:linear-gradient(#6cc04a 0 14px,#4f9a35 14px 24px,transparent 24px),radial-gradient(#5d3f26 30%,transparent 32%) 0 0/24px 24px,#7a5434;box-shadow:inset 0 -60px 60px -40px rgba(40,20,30,.5)}
.flower{position:absolute;top:-14px;left:40%;width:4px;height:14px;background:#3f8a2a}
.flower::before{content:"";position:absolute;left:-4px;top:-8px;width:12px;height:12px;background:#ff8fb1;box-shadow:inset 4px 4px 0 #ffd84d}
.flower.f5{left:62%}.flower.f5::before{background:#ffd84d;box-shadow:inset 4px 4px 0 #fff}
.peek{position:absolute;z-index:-1;animation:peek 7s ease-in-out infinite}
.peek .face{border-radius:14%}
.peek.p1{left:20%;bottom:80px}.peek.p2{right:22%;bottom:88px;animation-delay:-3.5s}
@keyframes peek{0%,60%,100%{transform:translateY(22px)}70%,90%{transform:translateY(0)}}
.egg{cursor:pointer;-webkit-tap-highlight-color:transparent}
.egg input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.egg .face{display:block;transition:transform .7s cubic-bezier(.3,1.4,.5,1)}
.egg .tag{position:absolute;left:50%;bottom:calc(100% + 10px);padding:3px 7px 2px;background:rgba(0,0,0,.45);color:#fff;font:600 13px/1.2 var(--mono,ui-monospace,monospace);white-space:nowrap;transform:translate(-50%,4px);opacity:0;transition:opacity .2s,transform .2s;pointer-events:none}
.egg:hover .tag,.egg:has(:checked) .tag{opacity:1;transform:translate(-50%,0)}
.peek.egg:hover,.peek.egg:has(:checked){animation:none;transform:none}
.egg .fx{position:absolute;inset:0;pointer-events:none}
.egg-dinnerbone:has(:checked) .face{transform:rotate(180deg)}
.egg-grumm:has(:checked) .face{animation:tumble 1s cubic-bezier(.3,.9,.4,1) forwards}
@keyframes tumble{to{transform:rotate(540deg)}}
.egg-jeb:has(:checked) .face{animation:jeb 1.4s linear infinite}
@keyframes jeb{0%{filter:sepia(1) saturate(6) hue-rotate(0deg)}100%{filter:sepia(1) saturate(6) hue-rotate(360deg)}}
.egg-notch .fx::before{content:"";position:absolute;left:calc(100% + 8px);bottom:12px;width:6px;height:6px;background:#f5c542;opacity:0;box-shadow:6px 0 #f5c542,12px 0 #f5c542,0 6px #f5c542,6px 6px #fff6c2,12px 6px #f5c542,0 12px #e0a92e,6px 12px #f5c542,12px 12px #e0a92e,6px -6px #6b4a2a,12px -12px #3f8a2a}
.egg-notch:has(:checked) .fx::before{animation:apple 1.1s cubic-bezier(.4,0,.6,1) forwards}
@keyframes apple{0%{opacity:0;transform:translateY(-60px)}30%{opacity:1}70%{transform:translateY(0)}82%{transform:translateY(-10px)}100%{opacity:1;transform:translateY(0)}}
.egg-c418 .fx::before,.egg-c418 .fx::after{content:"♪";position:absolute;left:30%;top:0;color:#9ef07a;font:700 20px/1 sans-serif;opacity:0;text-shadow:0 2px 6px rgba(0,0,0,.4)}
.egg-c418 .fx::after{content:"♫";left:62%;color:#ffd84d}
.egg-c418:has(:checked) .fx::before{animation:note 1.8s ease-out infinite}
.egg-c418:has(:checked) .fx::after{animation:note 1.8s .9s ease-out infinite}
@keyframes note{0%{opacity:0;transform:translate(0,0)}20%{opacity:1}100%{opacity:0;transform:translate(14px,-70px) rotate(14deg)}}
.bubble{position:absolute;left:50%;bottom:calc(100% + 40px);display:grid;gap:4px;width:max-content;max-width:220px;padding:10px 12px;border-radius:14px 14px 14px 4px;background:#fff;color:#151515;font-size:14px;font-weight:600;line-height:1.3;text-align:left;box-shadow:0 12px 30px rgba(0,0,0,.35);opacity:0;transform:translateY(8px) scale(.9);transform-origin:0 100%;transition:opacity .25s,transform .35s cubic-bezier(.3,1.4,.5,1);pointer-events:none}
.bubble a{color:#3f8a2a;font-size:13px}
.stand .bubble{left:auto;right:0;border-radius:14px 14px 4px 14px;transform-origin:100% 100%}
.egg-firat:has(:checked) .bubble{opacity:1;transform:none;pointer-events:auto}
@media (max-width:700px){.float{display:none}.moon{right:8%;top:5%}.auth>.page{padding-bottom:130px}.stand.egg-jeb,.stand.egg-c418{display:none}.sun{width:80px;height:80px;margin-left:-40px}}
`;
