/**
 * Amblemlerin çizimi: kupalar (5 derece) ve özel rozetler, profildeki vitrin ve kupa dolabı. Tanımlar
 * `emblems-data.ts`'te; burada yalnız SVG ve yerleşim. Veri yoksa (hesabın kupası yoksa) bölümler hiç
 * görünmez.
 */

import type { Lang } from "./i18n.js";
import { esc } from "./theme.js";
import { GRID, MOTIFS, SHAPES, SHELF_MAX, SPECIALS, TIERS, TROPHIES, type Motif, type MotifName, type ShapeName, type SpecialDef, type TrophyDef } from "./emblems-data.js";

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

const { w: W, h: H, cx: CX, cy: CY } = GRID;
/** Izgaranın bir pikseli 120×144 görünümde kaç birim. */
const PX = 10 / 3;
/** Motif dış hattı ve kurdele kenarı. */
const OUTLINE = "#120d18";

type Cell = { c: string; a?: number } | null;
type Grid = Cell[][];

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (v: number[]) => `#${v.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")}`;
/** `k < 1` koyulaştırır, `k > 1` beyaza doğru açar. */
const shade = (c: string, k: number) => toHex(rgb(c).map((v) => (k >= 1 ? v + (255 - v) * (k - 1) : v * k)));
const mix = (a: string, b: string, t: number) => {
  const y = rgb(b);
  return toHex(rgb(a).map((v, i) => v + (y[i] - v) * t));
};
/** Her çizimde aynı çıkan sözde rastgele (zemin dokusu). */
function hash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
const N8 = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
const N4 = N8.slice(0, 4);

/**
 * Motifi zeminin ortasına basar: dış hat, sağ-alt gölge, renk bölgelerinin ışığı. Motifin çizili
 * kısmı şeklin ortasına (`mid`) oturur; boş kenarları hesaba katılmaz.
 */
function stamp(g: Grid, m: Motif, tier: number | undefined, fieldDark: string, inField: (x: number, y: number) => boolean, mid: [number, number]) {
  const pal = { ...m.colors, ...(m.tier && tier != null ? m.tier[tier] : {}) };
  const h = m.px.length;
  const w = m.px[0].length;
  let x0 = w;
  let x1 = 0;
  let y0 = h;
  let y1 = 0;
  m.px.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === ".") return;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x + 1);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y + 1);
    }),
  );
  // Tek ve çift genişlik yarım piksel kayabilir; eşitlikte sola ve yukarı yuvarlanır.
  const ox = Math.ceil(mid[0] - (x0 + x1) / 2 - 0.5);
  const oy = Math.ceil(mid[1] - (y0 + y1) / 2 - 0.5);
  const at = (x: number, y: number) => (y >= 0 && y < h && x >= 0 && x < w ? m.px[y][x] : ".");
  const filled = (x: number, y: number) => at(x, y) !== ".";
  for (let y = -1; y <= h; y++)
    for (let x = -1; x <= w; x++) {
      const gx = ox + x;
      const gy = oy + y;
      if (filled(x, y) || !inField(gx, gy)) continue;
      if (N4.some(([a, b]) => filled(x + a, y + b))) g[gy][gx] = { c: OUTLINE };
      else if (filled(x - 1, y - 1) || filled(x - 2, y - 2)) g[gy][gx] = { c: fieldDark };
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ch = at(x, y);
      const base = pal[ch];
      if (!base) continue;
      const same = (a: number, b: number) => at(x + a, y + b) === ch;
      let c = base;
      if (!m.flat) {
        if (!same(1, 0) || !same(0, 1)) c = shade(base, 0.74);
        else if (!same(-1, 0) || !same(0, -1)) c = shade(base, 1.28);
      }
      g[oy + y][ox + x] = { c };
    }
}

/** Levhadaki Roma rakamları (5 piksel boy). */
const FONT: Record<string, string[]> = {
  I: ["#", "#", "#", "#", "#"],
  V: ["#...#", "#...#", ".#.#.", ".#.#.", "..#.."],
};

/** Amblemin piksel ızgarası: hale, kurdele, defne, metal kenar, zemin, motif, mücevher, levha. */
function pixelGrid(o: EmblemOptions): { g: Grid; inside: (x: number, y: number) => boolean } {
  const g: Grid = Array.from({ length: H }, () => Array<Cell>(W).fill(null));
  const shape = SHAPES[o.shape];
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && shape(x + 0.5, y + 0.5);
  // Kenardan uzaklık (8 komşu): 0 dış çizgi, 1-2 metal, 3 zeminin gölgesi, sonrası zemin.
  const d: number[][] = Array.from({ length: H }, () => Array<number>(W).fill(-1));
  const q: [number, number][] = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (inside(x, y) && N8.some(([a, b]) => !inside(x + a, y + b))) {
        d[y][x] = 0;
        q.push([x, y]);
      }
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    for (const [a, b] of N8) {
      const nx = x + a;
      const ny = y + b;
      if (inside(nx, ny) && d[ny][nx] === -1) {
        d[ny][nx] = d[y][x] + 1;
        q.push([nx, ny]);
      }
    }
  }

  // Hale: şeklin dışında, uzaklaştıkça seyrelen piksel halkası.
  if (o.aura) {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (inside(x, y)) continue;
        let best = 9;
        for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (inside(x + a, y + b)) best = Math.min(best, Math.max(Math.abs(a), Math.abs(b)));
        if (best === 1) g[y][x] = { c: o.aura, a: 0.7 };
        else if (best === 2 && (x + y) % 2 === 0) g[y][x] = { c: o.aura, a: 0.5 };
        else if (best === 3 && (x + y) % 4 === 0) g[y][x] = { c: o.aura, a: 0.35 };
      }
  }
  // Kurdele: şeklin arkasında iki kuyruk, uçları çentikli.
  if (o.ribbon) {
    for (const [x0, x1] of [[10, 14], [21, 25]]) {
      for (let y = 26; y < H; y++)
        for (let x = x0; x <= x1; x++) {
          if (y >= H - 3 && Math.abs(x - (x0 + x1) / 2) < y - (H - 4)) continue;
          const edge = x === x0 || x === x1 || y === H - 1;
          g[y][x] = { c: edge ? OUTLINE : x === x0 + 1 ? shade(o.ribbon, 1.25) : x === x1 - 1 ? shade(o.ribbon, 0.7) : o.ribbon };
        }
    }
  }
  // Defne: iki yanda kesintisiz dal; dala dizili, iki tonlu yapraklar (dışa ve içe sırayla).
  if (o.laurel) {
    const put = (x: number, y: number, c: string) => {
      if (x >= 0 && y >= 0 && x < W && y < H && !inside(x, y)) g[y][x] = { c };
    };
    const stem = shade(o.laurel, 0.5);
    const dark = shade(o.laurel, 0.72);
    const lite = shade(o.laurel, 1.22);
    for (const side of [-1, 1]) {
      const seen = new Set<string>();
      const path: [number, number][] = [];
      for (let t = 206; t >= 96; t -= 2) {
        const a = (t * Math.PI) / 180;
        const p: [number, number] = [Math.round(CX - 0.5 - side * Math.cos(a) * 15.4), Math.round(CY + 1 + Math.sin(a) * 15)];
        if (!seen.has(`${p}`)) {
          seen.add(`${p}`);
          path.push(p);
        }
      }
      for (const [x, y] of path) put(x, y, stem);
      path.forEach(([x, y], i) => {
        if (i % 3 !== 1) return;
        const dx = side * ((i / 3) % 2 < 1 ? 1 : -1);
        put(x + dx, y - 1, lite);
        put(x + 2 * dx, y - 1, dark);
        put(x + dx, y - 2, lite);
        put(x + 2 * dx, y - 2, lite);
        put(x + 2 * dx, y - 3, dark);
      });
      const [ex, ey] = path[0];
      put(ex, ey - 1, lite);
      put(ex, ey - 2, dark);
    }
  }

  // Metal kenar (ışık sol üstten: dış eğim açık, iç eğim koyu) ve zemin.
  const [ml, mm, md] = o.metal;
  const field = toHex(rgb(o.field).map((v) => v * 1.55 + 6));
  const fieldDark = shade(field, 0.62);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = d[y][x];
      if (k < 0) continue;
      const dx = x + 0.5 - CX;
      const dy = y + 0.5 - CY;
      const nl = (-dx - dy) / ((Math.hypot(dx, dy) || 1) * Math.SQRT2);
      let c: string;
      if (k === 0) c = o.edge;
      else if (k === 1) c = nl > 0.93 && hash(x, y, 3) > 0.4 ? "#ffffff" : nl > 0.2 ? ml : nl < -0.2 ? md : mm;
      else if (k === 2) c = nl > 0.2 ? md : nl < -0.2 ? mix(ml, mm, 0.4) : mm;
      else if (k === 3) c = nl > 0 ? fieldDark : shade(field, 1.12);
      else {
        const r = hash(x, y, 7);
        c = r < 0.1 ? shade(field, 0.86) : r > 0.95 ? shade(field, 1.1) : field;
      }
      g[y][x] = { c };
    }
  // Şeklin ortası: kapladığı alanın sınırları (kalkan ve armada tepe ile dip eşit değil).
  let sx0: number = W;
  let sx1 = 0;
  let sy0: number = H;
  let sy1 = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (d[y][x] >= 0) {
        sx0 = Math.min(sx0, x);
        sx1 = Math.max(sx1, x + 1);
        sy0 = Math.min(sy0, y);
        sy1 = Math.max(sy1, y + 1);
      }
  const mid: [number, number] = [(sx0 + sx1) / 2, (sy0 + sy1) / 2];
  stamp(g, MOTIFS[o.motif] as Motif, o.tier, fieldDark, (x, y) => x >= 0 && y >= 0 && x < W && y < H && d[y][x] >= 3, mid);

  // Mücevher: şeklin tepesinde.
  if (o.gem) {
    const top = d.findIndex((row) => row.some((v) => v >= 0));
    ["..o..", ".oao.", "oabbo", ".obo.", "..o.."].forEach((row, y) =>
      [...row].forEach((ch, x) => {
        const gy = top - 2 + y;
        if (ch !== "." && gy >= 0) g[gy][16 + x] = { c: ch === "o" ? OUTLINE : ch === "a" ? o.gem![0] : o.gem![1] };
      }),
    );
  }
  // Levha: altta, ortalanmış Roma rakamı.
  if (o.plate) {
    const glyphs = [...o.plate].map((ch) => FONT[ch]).filter(Boolean);
    const tw = glyphs.reduce((n, gl) => n + gl[0].length, 0) + glyphs.length - 1;
    const pw = Math.max(15, tw + 8);
    const ph = 9;
    const x0 = Math.round(CX - pw / 2);
    const y0 = H - ph;
    for (let y = 0; y < ph; y++)
      for (let x = 0; x < pw; x++) {
        if ((x === 0 || x === pw - 1) && (y === 0 || y === ph - 1)) continue;
        const border = x === 0 || x === pw - 1 || y === 0 || y === ph - 1;
        g[y0 + y][x0 + x] = { c: border ? o.edge : y === 1 ? ml : y === ph - 2 ? md : mm };
      }
    let cx = x0 + Math.round((pw - tw) / 2);
    for (const gl of glyphs) {
      gl.forEach((row, y) => [...row].forEach((ch, x) => ch === "#" && (g[y0 + 2 + y][cx + x] = { c: o.ink ?? OUTLINE })));
      cx += gl[0].length + 1;
    }
  }
  return { g, inside };
}

/** Yatay piksel dizileri renk başına tek yolda: `M x y h n v1 h -n z`. */
function runs(g: Grid, keep: (c: NonNullable<Cell>) => boolean): string {
  const paths = new Map<string, string>();
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      const c = g[y][x];
      if (!c || !keep(c)) {
        x++;
        continue;
      }
      let n = 1;
      while (x + n < W && g[y][x + n]?.c === c.c && g[y][x + n]?.a === c.a) n++;
      const k = c.a ? `${c.c}|${c.a}` : c.c;
      paths.set(k, `${paths.get(k) ?? ""}M${x} ${y}h${n}v1h-${n}z`);
      x += n;
    }
  }
  return [...paths]
    .map(([k, d]) => {
      const [c, a] = k.split("|");
      return `<path fill="${c}"${a ? ` fill-opacity="${a}"` : ""} d="${d}"/>`;
    })
    .join("");
}

/**
 * Tek amblemin SVG'si (görünüm 120×144, içi 36×43 piksel). Hale `glow`, parıltı `shine` sınıfında;
 * parıltı yalnız şeklin üstünde kayar.
 */
export function emblemSvg(o: EmblemOptions): string {
  const id = `em${++uid}`;
  const { g, inside } = pixelGrid(o);
  let clip = "";
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      if (!inside(x, y)) {
        x++;
        continue;
      }
      let n = 1;
      while (x + n < W && inside(x + n, y)) n++;
      clip += `M${x} ${y}h${n}v1h-${n}z`;
      x += n;
    }
  }
  const s = PX.toFixed(4);
  const glow = o.aura ? `<g class="glow"><g transform="scale(${s})">${runs(g, (c) => !!c.a)}</g></g>` : "";
  return `<svg viewBox="0 0 120 144" class="emb-svg${o.aura ? " aura" : ""}" shape-rendering="crispEdges" aria-hidden="true"><defs><clipPath id="${id}c"><path transform="scale(${s})" d="${clip}"/></clipPath></defs>${glow}<g transform="scale(${s})">${runs(g, (c) => !c.a)}</g><g clip-path="url(#${id}c)"><rect class="shine" x="-70" y="-10" width="30" height="170" fill="#fff" fill-opacity=".22"/></g></svg>`;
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
/** Açılan derece sayısı (her kupanın ulaştığı derece + 1, toplamı). */
export const tiersGot = (s: EmblemState) => TROPHIES.reduce((n, tr) => n + tierOf(tr, s.progress[tr.id] ?? 0) + 1, 0);
export const tiersAll = TROPHIES.length * TIERS.length;

export function cabinetHtml(lang: Lang, s: EmblemState): string {
  const has = TROPHIES.some((tr) => (s.progress[tr.id] ?? 0) > 0) || s.specials.length > 0;
  if (!has) return "";
  const t = TEXT[lang];
  const nf = new Intl.NumberFormat(lang);
  const got = tiersGot(s);
  const cards = TROPHIES.map((tr) => {
    const v = s.progress[tr.id] ?? 0;
    const k = tierOf(tr, v);
    const nx = tr.steps[k + 1];
    const value = `${nf.format(v)} ${tr.unit[lang]}`;
    const next =
      k === 4
        ? `<div class="next">${esc(t.top)}</div>`
        : `<div class="next">${esc(t.next(k < 0 ? t.first : TIERS[k + 1].name[lang], nf.format(v), nf.format(nx)))}<span class="pbar"><i style="width:${Math.min(100, (v / nx) * 100).toFixed(0)}%"></i></span></div>`;
    return `<div class="tc"><span class="emb${k < 0 ? " off" : ""}">${trophyArt(tr, k)}</span><div><b>${esc(tr.name[lang])}</b><span class="src">${esc(t.source[tr.source])}</span><p>${esc(k < 0 ? value : `${TIERS[k].name[lang]} · ${value}`)}</p>${next}</div></div>`;
  }).join("");
  const specials = SPECIALS.filter((x) => s.specials.includes(x.id));
  return `<section class="cab" id="trophies"><div class="cab-head"><h2>${esc(t.cabinet)}</h2><span>${esc(t.unlocked(got, TROPHIES.length * TIERS.length))}</span></div>
<h3 class="cab-sub">${esc(t.trophies)}</h3><div class="cab-grid">${cards}</div>${
    specials.length
      ? `<h3 class="cab-sub">${esc(t.specials)}</h3><div class="spec-row">${specials
          .map((x) => `<div class="sp tip" data-tip="${esc(x.desc[lang])}" tabindex="0"><span class="emb">${specialArt(x)}</span><b>${esc(x.name[lang])}</b></div>`)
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
.emb .glow{opacity:.75;animation:glow 3s ease-in-out infinite}
@keyframes glow{50%{opacity:1}}
.emb.off svg,.emb.off img{filter:grayscale(1) brightness(.42);opacity:.6}
.tip{position:relative}
.tip[data-tip]:hover::after,.tip[data-tip]:focus-visible::after{content:attr(data-tip);position:absolute;left:50%;top:calc(100% + 8px);z-index:6;width:max-content;max-width:260px;padding:9px 12px;border-radius:12px;background:var(--surface-3);color:var(--text);font-size:13px;font-weight:500;line-height:1.4;text-align:left;transform:translateX(-50%);box-shadow:0 10px 28px rgba(0,0,0,.45)}
.shelf{margin-top:48px}
.sh-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px}
.sh-head h2{font-size:24px;letter-spacing:-.02em}.sh-head a{color:var(--text-2);font-weight:600;font-size:14.5px}
.sh-row{display:grid;grid-template-columns:repeat(auto-fill,132px);justify-content:start;gap:8px;padding:22px 16px 18px;border-radius:24px;background:var(--surface)}
.sh-it{display:flex;flex-direction:column;align-items:center;gap:10px;margin:0;text-align:center;outline:0}
.sh-it .emb{width:84px}.sh-it b{display:block;font-size:14.5px}.sh-it .t{color:var(--text-2);font-size:12.5px}
.cab{margin-top:64px;scroll-margin-top:90px}
.cab-head{display:flex;flex-wrap:wrap;gap:8px 24px;justify-content:space-between;align-items:baseline}
.cab-head h2{font-size:24px;letter-spacing:-.02em}.cab-head span{color:var(--text-2);font-size:14.5px}
.cab-sub{margin:20px 0 10px;color:var(--text-2);font-size:14px;font-weight:600}
.cab-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.tc{display:grid;grid-template-columns:60px minmax(0,1fr);gap:16px;align-items:center;padding:16px 18px;border-radius:20px;background:var(--surface)}
.tc>.emb{width:60px}
.tc b{font-size:16px}.tc .src{margin-left:8px;padding:2px 8px;border-radius:999px;background:var(--surface-2);color:var(--text-2);font-size:12px;vertical-align:1px}
.tc p{margin-top:3px;color:var(--text-2);font-size:13.5px}
.tc .next{margin-top:8px;color:var(--text-2);font-size:12px}
.tc .next .pbar{display:block;height:5px;margin-top:5px;overflow:hidden;border-radius:3px;background:var(--surface-3)}.tc .next .pbar i{display:block;height:100%;background:var(--accent)}
.spec-row{display:flex;flex-wrap:wrap;gap:10px}
.sp{display:flex;gap:12px;align-items:center;padding:10px 18px 10px 12px;border-radius:999px;background:var(--surface);outline:0}
.sp .emb{flex:none;width:40px}.sp b{font-size:14.5px}
.srow{display:grid;grid-template-columns:190px repeat(5,1fr);gap:12px;align-items:center;margin-top:16px;padding:24px;border-radius:24px;background:var(--surface)}
.srow .nm b{display:block;font-size:18px}.srow .nm span{color:var(--text-2);font-size:13.5px}
.srow figure{margin:0;text-align:center}.srow .emb{width:108px}.srow figcaption{margin-top:10px;color:var(--text-2);font-size:13px}
.srow.spec{grid-template-columns:repeat(4,1fr)}.srow.spec figcaption b{display:block;color:var(--text);font-size:14px}
@media (prefers-reduced-motion:reduce){.emb .glow,.emb-svg.aura .shine{animation:none}.emb:hover .shine{transition:none}}
@media (max-width:1000px){.cab-grid{grid-template-columns:1fr 1fr}}
@media (max-width:900px){.shelf{margin-top:36px}.cab{margin-top:48px}
.sh-row{grid-template-columns:repeat(3,1fr);gap:18px 8px;padding:20px 10px}.sh-it .emb{width:76px}
.cab-grid{grid-template-columns:1fr}
.srow{grid-template-columns:repeat(3,1fr)}.srow .nm{grid-column:1/-1}.srow.spec{grid-template-columns:repeat(2,1fr)}}
`;
