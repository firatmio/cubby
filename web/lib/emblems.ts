/**
 * Amblemlerin çizimi: kupalar (5 derece) ve özel rozetler, profildeki vitrin ve kupa dolabı. Tanımlar
 * `emblems-data.ts`'te; burada yalnız SVG ve yerleşim. Veri yoksa (hesabın kupası yoksa) bölümler hiç
 * görünmez.
 */

import type { Lang } from "./i18n.js";
import { esc } from "./theme.js";
import { MOTIFS, SHAPES, SHELF_MAX, SPECIALS, TIERS, TROPHIES, type MotifName, type ShapeName, type SpecialDef, type TrophyDef } from "./emblems-data.js";

/** Hesabın amblem durumu: kupa değerleri, sahip olduğu özel rozetler, vitrinde seçtikleri (sırayla). */
export interface EmblemState {
  progress: Record<string, number>;
  specials: string[];
  shelf: string[];
}

interface EmblemOptions {
  shape: ShapeName;
  field: string;
  motif: MotifName;
  tier?: number;
  metal: [string, string, string];
  edge: string;
  ink?: string;
  laurel?: string;
  gem?: [string, string];
  aura?: string;
  ribbon?: string;
  plate?: string;
}

let uid = 0;

function motifSvg(name: MotifName, tier?: number): string {
  const m = MOTIFS[name] as { px: string[]; colors: Record<string, string>; tier?: Record<string, string>[]; size?: number };
  const pal = { ...m.colors, ...(m.tier && tier != null ? m.tier[tier] : {}) };
  const h = m.px.length;
  const w = m.px[0].length;
  const sz = m.size ?? 5.1;
  const ox = 60 - (w * sz) / 2;
  const oy = 66 - (h * sz) / 2;
  let fg = "";
  let sh = "";
  m.px.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const c = pal[ch];
      if (!c) return;
      const a = `x="${(ox + x * sz).toFixed(2)}" y="${(oy + y * sz).toFixed(2)}" width="${(sz + 0.3).toFixed(2)}" height="${(sz + 0.3).toFixed(2)}"`;
      fg += `<rect ${a} fill="${c}"/>`;
      sh += `<rect ${a}/>`;
    }),
  );
  return `<g shape-rendering="crispEdges"><g transform="translate(1.8 2.2)" fill="#000" opacity=".38">${sh}</g>${fg}</g>`;
}

function laurelSvg(c: string): string {
  let l = "";
  for (let i = 0; i < 6; i++) {
    const d = 118 + i * 17;
    const a = (d * Math.PI) / 180;
    const x = (60 + 55 * Math.cos(a)).toFixed(1);
    const y = (70 + 52 * Math.sin(a)).toFixed(1);
    l += `<ellipse cx="${x}" cy="${y}" rx="4.2" ry="9.5" transform="rotate(${d + 90} ${x} ${y})" fill="${c}" stroke="rgba(0,0,0,.4)" stroke-width="1"/>`;
  }
  return `<g>${l}</g><g transform="translate(120 0) scale(-1 1)">${l}</g>`;
}

/** Tek amblemin SVG'si: hale, kurdele, defne, metal gövde, iç alan, piksel motif, parıltı, mücevher, levha. */
export function emblemSvg(o: EmblemOptions): string {
  const id = `em${++uid}`;
  const [a, b, c] = o.metal;
  const s = SHAPES[o.shape];
  const inset = (k: number) => `<g transform="translate(60 66) scale(${k}) translate(-60 -66)">`;
  return `<svg viewBox="0 0 120 144" class="emb-svg${o.aura ? " aura" : ""}" aria-hidden="true"><defs>
<linearGradient id="${id}m" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>
<radialGradient id="${id}h" cx=".5" cy=".25" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}s" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="${id}c"><path d="${s}"/></clipPath>${
    o.gem ? `<linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${o.gem[0]}"/><stop offset="1" stop-color="${o.gem[1]}"/></linearGradient>` : ""
  }</defs>
${o.aura ? `<circle class="glow" cx="60" cy="66" r="54" fill="${o.aura}"/>` : ""}${
    o.ribbon
      ? `<path d="M42 98 L30 142 L42 134 L50 144 L60 104 Z" fill="${o.ribbon}" stroke="rgba(0,0,0,.35)"/><path d="M78 98 L90 142 L78 134 L70 144 L60 104 Z" fill="${o.ribbon}" stroke="rgba(0,0,0,.35)"/>`
      : ""
  }${o.laurel ? laurelSvg(o.laurel) : ""}
<path d="${s}" fill="url(#${id}m)" stroke="${o.edge}" stroke-width="3" stroke-linejoin="round"/>
${inset(0.9)}<path d="${s}" fill="none" stroke="${a}" stroke-opacity=".75" stroke-width="1.6"/></g>
${inset(0.76)}<path d="${s}" fill="${o.field}" stroke="${o.edge}" stroke-width="3.5" stroke-linejoin="round"/><path d="${s}" fill="url(#${id}h)"/></g>
${motifSvg(o.motif, o.tier)}
<g clip-path="url(#${id}c)"><rect class="shine" x="-70" y="-10" width="38" height="170" fill="url(#${id}s)"/></g>${
    o.gem ? `<path d="M60 0 L69 9 L60 21 L51 9 Z" fill="url(#${id}g)" stroke="${o.edge}" stroke-width="1.5"/>` : ""
  }${
    o.plate
      ? `<path d="M30 122 H90 L84 131 L90 140 H30 L36 131 Z" fill="url(#${id}m)" stroke="${o.edge}" stroke-width="2"/><text x="60" y="135" text-anchor="middle" font-family="Inter Variable, Inter, sans-serif" font-size="11" font-weight="800" fill="${o.ink}">${o.plate}</text>`
      : ""
  }
</svg>`;
}

/** Değere göre ulaşılan derece: -1 (henüz yok) … 4 (Netherite). */
export const tierOf = (t: TrophyDef, value: number) => t.steps.filter((x) => value >= x).length - 1;

const art = (url: string) => `<img src="${esc(url)}" alt="" loading="lazy" width="120" height="144">`;

/** Kupanın bir derecesi (elle çizilmiş görsel varsa o). `tier < 0` kilitli görünüm için Taş çizilir. */
export function trophyArt(t: TrophyDef, tier: number): string {
  const k = Math.max(tier, 0);
  const custom = t.art?.[k];
  if (custom) return art(custom);
  const T = TIERS[k];
  return emblemSvg({ shape: t.shape, field: t.field, motif: t.motif, tier: k, metal: T.metal, edge: T.edge, ink: T.ink, laurel: T.laurel, gem: T.gem, aura: T.aura, plate: T.roman });
}

export function specialArt(s: SpecialDef): string {
  return s.art ? art(s.art) : emblemSvg(s);
}

const TEXT = {
  tr: {
    shelf: "Vitrin",
    seeCabinet: "Kupa dolabını gör",
    cabinet: "Kupa dolabı",
    trophies: "Kupalar",
    specials: "Özel rozetler",
    special: "Özel rozet",
    unlocked: (got: number, all: number) => `${got} / ${all} derece açıldı`,
    top: "En yüksek derecede",
    first: "İlk derece",
    next: (tier: string, v: string, n: string) => `${tier} için ${v} / ${n}`,
    source: { game: "Oyun", cubby: "Cubby" },
  },
  en: {
    shelf: "Showcase",
    seeCabinet: "See the trophy cabinet",
    cabinet: "Trophy cabinet",
    trophies: "Trophies",
    specials: "Special badges",
    special: "Special badge",
    unlocked: (got: number, all: number) => `${got} / ${all} tiers unlocked`,
    top: "At the highest tier",
    first: "First tier",
    next: (tier: string, v: string, n: string) => `${v} / ${n} to ${tier}`,
    source: { game: "Game", cubby: "Cubby" },
  },
};

interface Item {
  art: string;
  name: string;
  sub: string;
  tip: string;
}

/** Vitrin ya da seçicide gösterilecek amblem; sahip olunmayan ya da bilinmeyen anahtar null. */
export function emblemItem(lang: Lang, s: EmblemState, key: string): Item | null {
  const t = TEXT[lang];
  const nf = new Intl.NumberFormat(lang);
  const sp = SPECIALS.find((x) => x.id === key);
  if (sp) return s.specials.includes(key) ? { art: specialArt(sp), name: sp.name[lang], sub: t.special, tip: `${sp.name[lang]}: ${sp.desc[lang]}` } : null;
  const tr = TROPHIES.find((x) => x.id === key);
  if (!tr) return null;
  const v = s.progress[key] ?? 0;
  const k = tierOf(tr, v);
  if (k < 0) return null;
  const T = TIERS[k];
  return { art: trophyArt(tr, k), name: tr.name[lang], sub: `${T.name[lang]} · ${T.roman}`, tip: `${tr.name[lang]} · ${T.name[lang]}: ${nf.format(v)} ${tr.unit[lang]}` };
}

/** Sahip olunan bütün amblemler (vitrin seçicisi için): önce özel rozetler, sonra açılmış kupalar. */
export const ownedKeys = (s: EmblemState) => [
  ...SPECIALS.filter((x) => s.specials.includes(x.id)).map((x) => x.id),
  ...TROPHIES.filter((t) => tierOf(t, s.progress[t.id] ?? 0) >= 0).map((t) => t.id),
];

/** Profildeki vitrin; sergilenecek bir şey yoksa boş. */
export function shelfHtml(lang: Lang, s: EmblemState, withCabinetLink = true): string {
  const items = s.shelf
    .slice(0, SHELF_MAX)
    .map((k) => emblemItem(lang, s, k))
    .filter((x): x is Item => x !== null);
  if (!items.length) return "";
  const t = TEXT[lang];
  return `<section class="shelf"><div class="sh-head"><h2>${esc(t.shelf)}</h2>${withCabinetLink ? `<a href="#trophies">${esc(t.seeCabinet)}</a>` : ""}</div>
<div class="sh-row">${items
    .map((i) => `<figure class="sh-it tip" data-tip="${esc(i.tip)}" tabindex="0"><span class="emb">${i.art}</span><figcaption><b>${esc(i.name)}</b><span class="t">${esc(i.sub)}</span></figcaption></figure>`)
    .join("")}</div></section>`;
}

/** Kupa dolabı: her kupanın şu anki derecesi, beş derecelik merdiveni ve bir sonrakine ne kaldığı. */
export function cabinetHtml(lang: Lang, s: EmblemState): string {
  const has = TROPHIES.some((tr) => (s.progress[tr.id] ?? 0) > 0) || s.specials.length > 0;
  if (!has) return "";
  const t = TEXT[lang];
  const nf = new Intl.NumberFormat(lang);
  const got = TROPHIES.reduce((n, tr) => n + tierOf(tr, s.progress[tr.id] ?? 0) + 1, 0);
  const cards = TROPHIES.map((tr) => {
    const v = s.progress[tr.id] ?? 0;
    const k = tierOf(tr, v);
    const nx = tr.steps[k + 1];
    const ladder = TIERS.map(
      (T, i) => `<span class="emb tip${i > k ? " off" : ""}" data-tip="${esc(`${T.name[lang]}: ${nf.format(tr.steps[i])} ${tr.unit[lang]}`)}">${trophyArt(tr, i)}</span>`,
    ).join("");
    const next =
      k === 4
        ? `<div class="next">${esc(t.top)}</div>`
        : `<div class="next">${esc(t.next(k < 0 ? t.first : TIERS[k + 1].name[lang], nf.format(v), nf.format(nx)))}<span class="pbar"><i style="width:${Math.min(100, (v / nx) * 100).toFixed(0)}%"></i></span></div>`;
    return `<div class="tc"><span class="emb${k < 0 ? " off" : ""}">${trophyArt(tr, k)}</span><div><b>${esc(tr.name[lang])}</b><span class="src">${esc(t.source[tr.source])}</span><p>${esc(`${nf.format(v)} ${tr.unit[lang]}`)}</p><div class="ladder">${ladder}</div>${next}</div></div>`;
  }).join("");
  const specials = SPECIALS.filter((x) => s.specials.includes(x.id));
  return `<section class="cab" id="trophies"><div class="cab-head"><h2>${esc(t.cabinet)}</h2><span>${esc(t.unlocked(got, TROPHIES.length * TIERS.length))}</span></div>
<h3 class="cab-sub">${esc(t.trophies)}</h3><div class="cab-grid">${cards}</div>${
    specials.length
      ? `<h3 class="cab-sub">${esc(t.specials)}</h3><div class="spec-row">${specials
          .map((x) => `<div class="sp"><span class="emb">${specialArt(x)}</span><div><b>${esc(x.name[lang])}</b><span>${esc(x.desc[lang])}</span></div></div>`)
          .join("")}</div>`
      : ""
  }</section>`;
}

/** Bütün amblemlerin dökümü (tasarım sayfası ve testler için): her kupanın beş derecesi ve özel rozetler. */
export function emblemSheetHtml(lang: Lang): string {
  const nf = new Intl.NumberFormat(lang);
  return (
    TROPHIES.map(
      (tr) =>
        `<div class="srow"><div class="nm"><b>${esc(tr.name[lang])}</b><span>${esc(tr.unit[lang])}</span></div>${TIERS.map(
          (T, i) => `<figure><span class="emb">${trophyArt(tr, i)}</span><figcaption>${esc(T.name[lang])} · ${nf.format(tr.steps[i])}</figcaption></figure>`,
        ).join("")}</div>`,
    ).join("") +
    `<div class="srow spec">${SPECIALS.map((x) => `<figure><span class="emb">${specialArt(x)}</span><figcaption><b>${esc(x.name[lang])}</b>${esc(x.desc[lang])}</figcaption></figure>`).join("")}</div>`
  );
}

export const EMBLEM_STYLE = `
.emb{position:relative;display:inline-block;line-height:0}
.emb svg,.emb img{width:100%;height:auto;overflow:visible;filter:drop-shadow(0 6px 10px rgba(0,0,0,.45))}
.emb .shine{transform:skewX(-20deg) translateX(0)}
.emb:hover .shine{transform:skewX(-20deg) translateX(260px);transition:transform .9s ease}
.emb-svg.aura .shine{animation:sweep 4.5s ease-in-out infinite}
@keyframes sweep{0%,55%{transform:skewX(-20deg) translateX(0)}100%{transform:skewX(-20deg) translateX(260px)}}
.emb .glow{filter:blur(9px);opacity:.4;transform-origin:60px 66px;animation:glow 3s ease-in-out infinite}
@keyframes glow{50%{opacity:.75;transform:scale(1.07)}}
.emb.off svg,.emb.off img{filter:grayscale(1) brightness(.42);opacity:.6}
.tip{position:relative}
.tip[data-tip]:hover::after,.tip[data-tip]:focus-visible::after{content:attr(data-tip);position:absolute;left:50%;top:calc(100% + 8px);z-index:6;width:max-content;max-width:260px;padding:9px 12px;border-radius:12px;background:var(--surface-3);color:var(--text);font-size:13px;font-weight:500;line-height:1.4;text-align:left;transform:translateX(-50%);box-shadow:0 10px 28px rgba(0,0,0,.45)}
.shelf{margin:44px var(--m) 0;padding:0 40px}
.sh-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:16px}
.sh-head h2{font-size:28px;letter-spacing:-.02em}.sh-head a{color:var(--text-2);font-weight:600;font-size:14.5px}
.sh-row{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;padding:30px 20px 24px;border-radius:28px;background:linear-gradient(180deg,var(--surface),#262626)}
.sh-it{display:flex;flex-direction:column;align-items:center;gap:12px;margin:0;text-align:center;outline:0}
.sh-it .emb{width:104px}.sh-it b{display:block;font-size:15px}.sh-it .t{color:var(--text-2);font-size:13px}
.cab{margin:80px var(--m) 0;padding:0 40px;scroll-margin-top:90px}
.cab-head{display:flex;flex-wrap:wrap;gap:8px 24px;justify-content:space-between;align-items:end}
.cab-head h2{font-size:28px;letter-spacing:-.02em}.cab-head span{color:var(--text-2);font-size:14.5px}
.cab-sub{margin:22px 0 12px;color:var(--text-2);font-size:15px;font-weight:600}
.cab-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.tc{display:grid;grid-template-columns:96px minmax(0,1fr);gap:22px;align-items:center;padding:20px 22px;border-radius:24px;background:var(--surface)}
.tc>.emb{width:96px}
.tc b{font-size:18px}.tc .src{margin-left:8px;padding:3px 9px;border-radius:999px;background:var(--surface-2);color:var(--text-2);font-size:12.5px;vertical-align:2px}
.tc p{margin-top:4px;color:var(--text-2);font-size:14.5px}
.ladder{display:flex;gap:6px;margin-top:12px}.ladder .emb{width:30px}.ladder .emb svg,.ladder .emb img{filter:none}
.tc .next{margin-top:10px;color:var(--text-2);font-size:12.5px}
.tc .next .pbar{display:block;height:6px;margin-top:6px;overflow:hidden;border-radius:3px;background:var(--surface-3)}.tc .next .pbar i{display:block;height:100%;background:var(--accent)}
.spec-row{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.sp{display:flex;gap:16px;align-items:center;padding:18px;border-radius:22px;background:var(--surface)}
.sp .emb{flex:none;width:64px}.sp b{display:block;font-size:16px}.sp span{color:var(--text-2);font-size:13px}
.srow{display:grid;grid-template-columns:190px repeat(5,1fr);gap:12px;align-items:center;margin-top:16px;padding:24px;border-radius:24px;background:var(--surface)}
.srow .nm b{display:block;font-size:18px}.srow .nm span{color:var(--text-2);font-size:13.5px}
.srow figure{margin:0;text-align:center}.srow .emb{width:108px}.srow figcaption{margin-top:10px;color:var(--text-2);font-size:13px}
.srow.spec{grid-template-columns:repeat(4,1fr)}.srow.spec figcaption b{display:block;color:var(--text);font-size:14px}
@media (prefers-reduced-motion:reduce){.emb .glow,.emb-svg.aura .shine{animation:none}.emb:hover .shine{transition:none}}
@media (max-width:900px){.shelf,.cab{margin-left:20px;margin-right:20px;padding:0}
.sh-row{grid-template-columns:repeat(3,1fr);gap:18px 8px;padding:24px 12px}.sh-it .emb{width:84px}
.cab-grid,.spec-row{grid-template-columns:1fr}.tc{grid-template-columns:72px minmax(0,1fr);gap:16px}.tc>.emb{width:72px}
.srow{grid-template-columns:repeat(3,1fr)}.srow .nm{grid-column:1/-1}.srow.spec{grid-template-columns:repeat(2,1fr)}}
`;
