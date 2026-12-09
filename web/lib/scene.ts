/**
 * Sayfaların arka plan sahneleri, her biri ayrı bir ortam: giriş karlı çam ormanı (gece), indirme
 * çiçekli çayır (şafak), katıl maden, ana sayfanın sonu kumsal (akşam). Gökyüzü, bloklu zemin, kafalar.
 *
 * Bazı kafalar geliştiricilere küçük birer selam: üzerine gelince Minecraft'taki gibi ad etiketi
 * çıkar, tıklayınca o adın oyundaki şakası olur (Dinnerbone ters döner, jeb_ renk değiştirir…).
 * Betik yok: her kafa bir `<label>` ve gizli bir onay kutusu, efektler `:has(:checked)` ile. Böylece
 * betiksiz (nonce'suz) giriş sayfalarında da çalışır.
 */

import { presetUrl } from "./avatar.js";
import type { Lang } from "./i18n.js";
import { esc as e, REPO_URL, skinFace } from "./theme.js";

export type SceneKind = "night" | "dawn" | "mine" | "beach";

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
/** [preset, taraf, sütun (o kenardan), boyut, gecikme, selam] */
type Stander = [number, "l" | "r", number, number, number, Egg | null];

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
  [3, "l", 1, 44, 0, "notch"],
  [4, "l", 3, 40, 0.5, "jeb"],
  [2, "l", 5, 44, 1, "dinnerbone"],
  [5, "r", 5, 40, 0.3, "grumm"],
  [6, "r", 3, 44, 0.8, "c418"],
  [0, "r", 1, 46, 1.3, "firat"],
];

/** Blok boyu (px): 16'lık ızgarada çizilmiş SVG dokular üç kat büyür. */
const B = 48;
const TEX = "/site/tex/";
type Side = "l" | "r";
/** Bir zemin sütunu: blok sayısı, en üst blok ve altını dolduran blok. */
type Col = { h: number; top: string; fill: string; water?: boolean };
/** Zemin nesnesi (ağaç, kaktüs…): bloklar [sağa, yukarı, doku]; yukarı 0 = zeminin hemen üstü. */
type Prop = [Side, number, [number, number, string][]];
type Land = { l: Col[]; r: Col[]; deco: [Side, number, string][]; props: Prop[] };

/** Zemin iki yarı: sol yarı soldan, sağ yarı sağdan dizilir; böylece kafalar hep bir bloğun tam üstünde. */
const HL = [2, 2, 3, 3, 2, 2, 2, 2, 2, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2];
const HR = [2, 2, 2, 3, 2, 2, 2, 2, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2];
const cols = (hs: number[], top: string, fill: string): Col[] => hs.map((h) => ({ h, top, fill }));

function spruce(h: number, snowy: boolean): [number, number, string][] {
  const out: [number, number, string][] = [];
  for (let y = 0; y < h; y++) out.push([0, y, "spruce-log"]);
  const rows: [number, number][] = [
    [h - 3, 2],
    [h - 2, 1],
    [h - 1, 2],
    [h, 1],
    [h + 1, 0],
  ];
  rows.forEach(([dy, w], i) => {
    const next = rows[i + 1]?.[1] ?? -1;
    for (let dx = -w; dx <= w; dx++) out.push([dx, dy, snowy && Math.abs(dx) > next ? "spruce-leaves-snow" : "spruce-leaves"]);
  });
  return out;
}

function oak(h: number): [number, number, string][] {
  const out: [number, number, string][] = [];
  for (let y = 0; y < h; y++) out.push([0, y, "oak-log"]);
  for (const dy of [h - 1, h]) for (let dx = -2; dx <= 2; dx++) out.push([dx, dy, "oak-leaves"]);
  for (let dx = -1; dx <= 1; dx++) out.push([dx, h + 1, "oak-leaves"]);
  return out;
}

/** Kumsal: kıyılar iki yanda, deniz ortada (batan güneş onun üstünde). */
const beachSide = (): Col[] =>
  [3, 3, 3, 3, 2, 2, 2, ...Array(21).fill(2)].map((h, i) => (i < 7 ? { h, top: "sand", fill: "sand" } : { h: 2, top: "water-top", fill: "sand", water: true }));

const LAND: Record<SceneKind, Land> = {
  night: {
    l: cols(HL, "snow-side", "dirt"),
    r: cols(HR, "snow-side", "dirt"),
    deco: [
      ["l", 0, "fern-snow"],
      ["l", 7, "fern-snow"],
      ["l", 13, "fern-snow"],
      ["r", 0, "fern-snow"],
      ["r", 7, "fern-snow"],
      ["r", 14, "fern-snow"],
    ],
    props: [
      ["l", 3, spruce(4, true)],
      ["r", 8, spruce(5, true)],
    ],
  },
  dawn: {
    l: cols(HL, "grass-side", "dirt"),
    r: cols(HR, "grass-side", "dirt"),
    deco: [
      ["l", 0, "tuft"],
      ["l", 11, "flower-red"],
      ["l", 12, "flower-yellow"],
      ["l", 16, "tuft"],
      ["r", 0, "flower-yellow"],
      ["r", 6, "tuft"],
      ["r", 13, "flower-red"],
      ["r", 17, "tuft"],
    ],
    props: [
      ["l", 7, oak(3)],
      ["r", 8, oak(2)],
    ],
  },
  mine: { l: cols(HL, "stone", "stone"), r: cols(HR, "stone", "stone"), deco: [], props: [] },
  beach: {
    l: beachSide(),
    r: beachSide(),
    deco: [
      ["l", 6, "cane"],
      ["r", 0, "cane"],
    ],
    props: [
      ["l", 2, [[0, 0, "cactus"], [0, 1, "cactus-top"]]],
      ["r", 6, [[0, 0, "cane"], [0, 1, "cane"]]],
    ],
  },
};

const CEIL = [2, 1, 1, 2, 3, 2, 1, 1, 1, 2, 2, 1, 1, 2, 3, 3, 2, 1, 1, 1, 2, 1, 1, 2, 2, 3, 2, 1, 1, 1, 2, 2, 1, 1, 2, 1, 1, 2, 3, 2, 1, 1];
/** Maden duvarındaki cevherler ve meşaleler: [sol %, üst %, doku]; konumlar blok ızgarasına yuvarlanır. */
const ORES: [number, number, string][] = [
  [8, 34, "ore-cyan"],
  [88, 26, "ore-gold"],
  [18, 62, "ore-red"],
  [76, 58, "ore-green"],
  [46, 18, "ore-cyan"],
  [94, 52, "ore-red"],
  [3, 56, "ore-gold"],
];
const TORCHES: [number, number][] = [
  [27, 40],
  [70, 36],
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

const sideCols = (kind: SceneKind, side: Side) => LAND[kind][side];
const height = (kind: SceneKind, side: Side, col: number) => sideCols(kind, side)[col].h * B;
const pos = (side: Side, px: number) => `${side === "l" ? "left" : "right"}:${px}px`;

/**
 * Bir yarının sütunları. Aynı katmandaki bloklar kesintisiz akar; yükseltiyi yalnız üst bloğun
 * çimen/kar/kum kenarı belli eder, yanlara gölge konmaz (blokların yalnız ön yüzü görünüyor).
 */
function half(kind: SceneKind, side: Side, peek: string): string {
  const cs = sideCols(kind, side);
  const html = cs
    .map((c, i) => {
      const bg: string[] = [];
      bg.push(`url(${TEX}${c.top}.svg) 0 0/${B}px ${B}px no-repeat`, `url(${TEX}${c.fill}.svg) 0 ${B}px/${B}px ${B}px`);
      const d = LAND[kind].deco.find(([s, n]) => s === side && n === i);
      return `<b style="height:${c.h * B}px;background:${bg.join(",")}">${d ? `<em style="background-image:url(${TEX}${d[2]}.svg)"></em>` : ""}</b>`;
    })
    .join("");
  return `<div class="half ${side}">${html}${peek}</div>`;
}

/**
 * Zemin nesneleri (ağaç, kaktüs…). Her biri yalnız kendi yarısına bütünüyle sığdığı genişlikte görünür;
 * yoksa ortayı geçip öbür yarının farklı yükseklikteki zeminine biner.
 */
function props(kind: SceneKind): string {
  const rules: string[] = [];
  const html = LAND[kind].props
    .map(([side, col, blocks], k) => {
      const base = height(kind, side, col);
      const reach = (col + Math.max(...blocks.map(([dx]) => (side === "l" ? dx : -dx))) + 1) * B;
      rules.push(`@media (max-width:${reach * 2 - 1}px){.scene .pr${k}{display:none}}`);
      return blocks
        .map(([dx, dy, t]) => `<i class="prop pr${k}" style="${pos(side, (col + (side === "l" ? dx : -dx)) * B)};bottom:${base + dy * B}px;background-image:url(${TEX}${t}.svg)"></i>`)
        .join("");
    })
    .join("");
  return rules.length ? `<style>${rules.join("")}</style>${html}` : html;
}

const grid = (pct: number) => `round(down,${pct}%,${B}px)`;
const FLAKES: [number, number, number][] = [
  [5, 1, 9],
  [14, 4, 11],
  [23, 2, 8],
  [37, 6, 12],
  [48, 3, 10],
  [59, 7, 9],
  [71, 1, 13],
  [83, 5, 10],
  [92, 2, 8],
  [30, 8, 11],
  [64, 4, 12],
];

/** `bare`: sahnenin kendi göğü çizilmez (ana sayfada gök, kaydırmaya bağlı katmanlarla verilir). */
export function sceneHtml(kind: SceneKind, lang: Lang, bare = false): string {
  const sky =
    kind === "night"
      ? `<i class="stars"></i><i class="stars s2"></i><i class="moon"></i>${FLAKES.map(([x, d, t]) => `<i class="flake" style="left:${x}%;animation-delay:-${d}s;animation-duration:${t}s"></i>`).join("")}`
      : kind === "mine"
        ? `<i class="ceil">${CEIL.map((h) => `<b style="height:${h * B}px"></b>`).join("")}</i>${ORES.map(([x, y, t], i) => `<i class="ore" style="left:${grid(x)};top:${grid(y)};background-image:url(${TEX}${t}.svg);animation-delay:-${i * 0.7}s"></i>`).join("")}${TORCHES.map(([x, y]) => `<i class="torch" style="left:${grid(x)};top:${grid(y)}"></i>`).join("")}`
        : kind === "beach"
          ? `<i class="sun set"></i><i class="cloud c1"></i><i class="cloud c2"></i>`
          : `<i class="sun"></i><i class="cloud c1"></i><i class="cloud c2"></i><i class="cloud c3"></i>`;
  const heads =
    kind === "night"
      ? NIGHT_FLOAT.map(([n, l, t, s, d, w]) => egg("float", `left:${l};top:${t};animation-delay:-${d}s`, n, s, w, lang)).join("")
      : QUEUE.map(([n, side, col, size, d, w]) =>
          egg(`stand c${col}`, `${pos(side, col * B + (B - size) / 2)};bottom:${height(kind, side, col)}px;animation-delay:-${d}s`, n, size, w, lang),
        ).join("");
  const peek = (side: Side, col: number, n: number, size: number, who: Egg | null, cls: string) =>
    egg(`peek ${cls}`, `${pos(side, col * B + (B - size) / 2)};bottom:${height(kind, side, col) - 20}px`, n, size, who, lang);
  const night = kind === "night";
  return `<div class="scene ${kind}${bare ? " bare" : ""}">
<div class="ssky" aria-hidden="true">${sky}</div>
${props(kind)}
${heads}
<div class="ground">${half(kind, "l", night ? peek("l", 6, 0, 46, "firat", "p1") : "")}${half(kind, "r", night ? peek("r", 5, 7, 42, null, "p2") : "")}</div>
</div>`;
}

export const SCENE_CSS = `
.auth{position:relative;isolation:isolate;min-height:calc(100svh - 68px);overflow:hidden}
.auth>.page{position:relative;z-index:1;min-height:calc(100svh - 68px);align-content:center;padding-bottom:150px;pointer-events:none}
.auth>.page>*{pointer-events:auto}
.scene{position:absolute;inset:0;z-index:0}
.scene.night{background:linear-gradient(180deg,#141631 0%,#1f2347 40%,#2f3462 70%,#4a4170 100%)}
/* Maden: karanlık taş duvar, basamaklı koyu taş tavan, cevherler, meşale ışığı. */
.scene.mine{background:linear-gradient(rgba(10,8,14,.58),rgba(10,8,14,.68)),url(/site/tex/stone.svg) 0 0/48px 48px #2a2a2e}
.ssky .ceil{inset:0 0 auto 0;display:flex;align-items:flex-start}
.ceil b{flex:none;width:48px;background:url(/site/tex/deep.svg) 0 0/48px 48px;box-shadow:inset 0 -3px rgba(0,0,0,.35)}
.ore{width:48px;height:48px;background-size:48px 48px;filter:brightness(.62);animation:glint 3.2s ease-in-out infinite}
@keyframes glint{50%{filter:brightness(.82)}}
.torch{width:48px;height:48px;background:url(/site/tex/torch.svg) 0 0/48px 48px}
.torch::before{content:"";position:absolute;left:24px;top:10px;width:1px;height:1px;border-radius:50%;box-shadow:0 0 70px 40px rgba(255,170,60,.3),0 0 240px 150px rgba(255,140,40,.12);animation:flick 1.6s steps(3) infinite}
@keyframes flick{50%{box-shadow:0 0 60px 34px rgba(255,170,60,.24),0 0 220px 140px rgba(255,140,40,.1)}}
/* Kumsal: akşam göğü, ortada deniz ve ona batan güneş. */
.scene.beach{background:linear-gradient(180deg,#2b2d5c 0%,#7b4a7e 40%,#e0707a 72%,#ffb36b 100%)}
.beach .cloud{background:rgba(255,190,200,.55)}
.scene.dawn{background:linear-gradient(180deg,#3f6fb0 0%,#79a6d8 34%,#e9b9a4 68%,#ffd29a 88%,#ffe3a8 100%)}
.ssky{position:absolute;inset:0;pointer-events:none}
.ssky i{position:absolute;display:block}
.stars{inset:0 0 40% 0;background-image:radial-gradient(1.5px 1.5px at 12% 18%,#fff,transparent),radial-gradient(1px 1px at 28% 8%,#fff,transparent),radial-gradient(1.5px 1.5px at 44% 26%,#fff,transparent),radial-gradient(1px 1px at 63% 12%,#fff,transparent),radial-gradient(1.5px 1.5px at 72% 30%,#fff,transparent),radial-gradient(1px 1px at 91% 9%,#fff,transparent),radial-gradient(1px 1px at 6% 36%,#fff,transparent),radial-gradient(1px 1px at 54% 6%,#fff,transparent);opacity:.8;animation:tw 4s ease-in-out infinite}
.stars.s2{background-image:radial-gradient(1px 1px at 20% 30%,#fff,transparent),radial-gradient(1.5px 1.5px at 36% 14%,#fff,transparent),radial-gradient(1px 1px at 58% 34%,#fff,transparent),radial-gradient(1.5px 1.5px at 80% 6%,#fff,transparent),radial-gradient(1px 1px at 96% 28%,#fff,transparent);animation-delay:-2s}
@keyframes tw{50%{opacity:.35}}
.moon{right:14%;top:9%;width:48px;height:48px;background:#f1ecd8;box-shadow:inset -12px -12px 0 #d9d2b6,0 0 60px rgba(241,236,216,.3)}
.moon::after{content:"";position:absolute;left:10px;top:12px;width:9px;height:9px;background:#e3d6ab;box-shadow:16px 12px 0 -2px #e3d6ab,6px 20px 0 -3px #e3d6ab}
.scene.bare{background:none}
.sun{left:50%;bottom:150px;width:96px;height:96px;margin-left:-48px;background:#fffbe3;box-shadow:inset 0 0 0 20px #ffe979,0 0 140px 40px rgba(255,214,140,.55);animation:rise 3s cubic-bezier(.2,.8,.2,1) both}
.sun.set{bottom:40px;width:120px;height:120px;margin-left:-60px;background:#ffe2a8;box-shadow:inset 0 0 0 24px #ff9d5c,0 0 160px 60px rgba(255,140,90,.5);animation:none}
@keyframes rise{from{transform:translateY(80px)}}
/* Bloklu, düz bulutlar: 24 px'lik ızgaraya oturan dikdörtgenler. */
.cloud{height:24px;background:rgba(255,255,255,.12);animation:drift 90s linear infinite}
.dawn .cloud{background:rgba(255,255,255,.8)}
.cloud::before,.cloud::after{content:"";position:absolute;background:inherit}
.cloud::before{left:48px;top:-24px;width:96px;height:24px}.cloud::after{left:24px;top:24px;width:72px;height:24px}
.cloud.c1{top:14%;left:-10%;width:192px}
.cloud.c2{top:32%;left:-30%;width:240px;animation-duration:120s;animation-delay:-40s;opacity:.75}
.cloud.c3{top:6%;left:-20%;width:144px;animation-duration:100s;animation-delay:-62s;opacity:.85}
@keyframes drift{to{transform:translateX(130vw)}}
.float{position:absolute;animation:bob 6s ease-in-out infinite;filter:drop-shadow(0 10px 18px rgba(20,10,30,.45))}
.float .face{border-radius:0}
@keyframes bob{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-14px) rotate(4deg)}}
.stand{position:absolute;z-index:1;animation:hop 2.6s ease-in-out infinite;filter:drop-shadow(0 8px 10px rgba(0,0,0,.35))}
.stand .face{border-radius:0}
@keyframes hop{0%,70%,100%{transform:translateY(0)}80%{transform:translateY(-12px)}88%{transform:translateY(0) scaleY(.94)}}
.ground{position:absolute;left:0;right:0;bottom:0;z-index:1;height:192px;pointer-events:none}
.half{position:absolute;bottom:0;display:flex;align-items:flex-end;width:50%;height:100%;clip-path:inset(-400px 0 0 0)}
.half.l{left:0}.half.r{right:0;flex-direction:row-reverse}
.half b{position:relative;flex:none;width:48px}
.half b em{position:absolute;left:0;bottom:100%;width:48px;height:48px;background-size:48px 48px}
.half .peek{pointer-events:auto}
.prop{position:absolute;width:48px;height:48px;background-size:48px 48px}
.night .half,.night .prop{filter:brightness(.72) saturate(.9)}
.flake{top:-10px;width:6px;height:6px;background:#fff;opacity:.85;animation:fall linear infinite}
@keyframes fall{to{transform:translate(30px,calc(100svh + 20px))}}
.peek{position:absolute;z-index:-1;animation:peek 7s ease-in-out infinite}
.peek .face{border-radius:0}
.peek.p2{animation-delay:-3.5s}
@keyframes peek{0%,60%,100%{transform:translateY(calc(100% + 24px))}70%,90%{transform:translateY(0)}}
.egg{cursor:pointer;-webkit-tap-highlight-color:transparent}
.egg input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.egg .face{display:block;transition:transform .7s cubic-bezier(.3,1.4,.5,1)}
.egg .tag{position:absolute;left:50%;bottom:calc(100% + 10px);padding:3px 7px 2px;background:rgba(0,0,0,.35);color:#fff;font:600 13px/1.2 var(--mono,ui-monospace,monospace);white-space:nowrap;transform:translate(-50%,4px);opacity:0;transition:opacity .2s,transform .2s;pointer-events:none}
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
/* Sitenin sohbet balonu: koyu yüzey, yuvarlak köşeler, kafaya bakan köşe sivri. */
.bubble{position:absolute;left:50%;bottom:calc(100% + 40px);display:grid;gap:4px;width:max-content;max-width:230px;padding:10px 14px;border-radius:18px 18px 18px 6px;background:var(--surface-2,#2a2a2a);color:var(--text,#fff);font-size:15px;font-weight:500;line-height:1.35;text-align:left;box-shadow:0 14px 34px rgba(0,0,0,.35);opacity:0;transform:translateY(8px) scale(.9);transform-origin:0 100%;transition:opacity .25s,transform .35s cubic-bezier(.3,1.4,.5,1);pointer-events:none}
.bubble a{color:var(--accent,#6cc04a);font-size:13.5px;font-weight:600}
.stand .bubble{left:auto;right:0;border-radius:18px 18px 6px 18px;transform-origin:100% 100%}
.egg-firat:has(:checked) .bubble{opacity:1;transform:none;pointer-events:auto}
@media (max-width:700px){.float{display:none}.moon{right:8%;top:5%}.auth>.page{padding-bottom:130px}.stand.c5{display:none}.sun{width:80px;height:80px;margin-left:-40px;box-shadow:inset 0 0 0 16px #ffe979,0 0 120px 40px rgba(255,214,140,.5)}}
`;
