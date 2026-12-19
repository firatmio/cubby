/**
 * Kozmetiklerin çizimi ve kuralları: çerçeve SVG'si, isim rengi, koşullar, giyilenlerin temizlenmesi.
 * Web profil sayfası ve uygulama aynı kodu kullanır. Çizim yalnız katalogdaki sabit verilerden
 * üretilir; kullanıcı metni içermez.
 */

import { COSMETICS, cosmeticById, type ColorDef, type CosmeticDef, type Equipped, type FrameDef, type Requires, type Slot } from "./cosmetics-data.js";
import type { EmblemState } from "./emblems.js";
import { tierOf } from "./emblems.js";
import { TROPHIES } from "./emblems-data.js";

export const SLOTS: Slot[] = ["frame", "color", "title", "skin", "cape"];

/** Bilinen ve yuvasına uyan kimlikler kalır (kaldırılmış eşya sessizce düşer). */
export function cleanEquipped(v: unknown): Equipped {
  const out: Equipped = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const slot of SLOTS) {
    const id = (v as Record<string, unknown>)[slot];
    if (typeof id === "string" && cosmeticById(id)?.slot === slot) out[slot] = id;
  }
  return out;
}

/** Koşul sağlanıyor mu (koşulsuz eşya her zaman). */
export function meets(req: Requires | undefined, s: EmblemState): boolean {
  if (!req) return true;
  if ("special" in req) return s.specials.includes(req.special);
  const t = TROPHIES.find((x) => x.id === req.trophy);
  return !!t && tierOf(t, s.progress[t.id] ?? 0) >= req.tier;
}

/** Bedava ve koşulu sağlanan eşyalar satın almadan sahip olunur (etkinlik ödülleri yalnız görevle gelir). */
export const freeOwned = (s: EmblemState): string[] =>
  COSMETICS.filter((c) => c.price === 0 && !c.event && c.requires && meets(c.requires, s)).map((c) => c.id);

/** Şu an satılıyor mu: satış süresi yoksa her zaman; varsa Türkiye saatiyle o günler arasında. */
export function onSale(def: CosmeticDef, now: number): boolean {
  if (!def.sale) return true;
  const day = new Date(now + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return day >= def.sale.from && day <= def.sale.to;
}

/** Çerçeve: kare SVG; ortadaki %84'lük kare (8…92) avatarın yeri. `uid` sayfadaki çizimleri ayırır. */
export function frameSvg(def: FrameDef, uid: string): string {
  if (def.art) return `<img src="${def.art}" alt="" width="100%" height="100%">`;
  const g = `cf-${uid}`;
  const band = "M24 0H76A24 24 0 0 1 100 24V76A24 24 0 0 1 76 100H24A24 24 0 0 1 0 76V24A24 24 0 0 1 24 0Z M24.8 8A16.8 16.8 0 0 0 8 24.8V75.2A16.8 16.8 0 0 0 24.8 92H75.2A16.8 16.8 0 0 0 92 75.2V24.8A16.8 16.8 0 0 0 75.2 8Z";
  const parts: string[] = [];
  parts.push(
    `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${def.metal[0]}"/><stop offset=".5" stop-color="${def.metal[1]}"/><stop offset="1" stop-color="${def.metal[2]}"/></linearGradient>` +
      (def.glow ? `<filter id="${g}-b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3"/></filter>` : "") +
      `</defs>`,
  );
  if (def.glow) parts.push(`<path class="cubby-frame-glow" d="${band}" fill="${def.glow}" fill-rule="evenodd" filter="url(#${g}-b)"/>`);
  parts.push(`<path d="${band}" fill="url(#${g})" fill-rule="evenodd" stroke="${def.edge}" stroke-width="1.2"/>`);
  // İç kenarda ince ışık çizgisi: metal hissi.
  parts.push(`<path d="M24.8 9.2H75.2" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>`);
  // Biçimli çerçevede mine iki ince altın çizgi arasında durur (iç ve dış kenar).
  if (def.style) {
    parts.push(
      `<path d="${band}" fill="none" stroke="${GOLD_LINE}" stroke-width=".9" fill-rule="evenodd" transform="translate(50 50) scale(.965) translate(-50 -50)" opacity=".9"/>`,
    );
  }
  if (def.studs && def.style !== "laurel") {
    for (const [x, y] of [[8, 8], [92, 8], [8, 92], [92, 92]]) {
      parts.push(`<rect x="${x - 3}" y="${y - 3}" width="6" height="6" transform="rotate(45 ${x} ${y})" fill="${def.studs}" stroke="${def.edge}" stroke-width=".8"/>`);
    }
  }
  if (def.gem) {
    parts.push(
      `<path d="M50 -1L57 4L50 11L43 4Z" fill="${def.gem[1]}" stroke="${def.edge}" stroke-width=".8"/><path d="M50 -1L53.5 4L50 6L46.5 4Z" fill="${def.gem[0]}" opacity=".85"/>`,
    );
  }
  if (def.style === "laurel") parts.push(laurel(g));
  if (def.style === "crown") parts.push(crown(g));
  return `<svg viewBox="-4 -4 108 108" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${parts.join("")}</svg>`;
}

const GOLD_LINE = "#f6d36b";
const GOLD_STOPS = `<stop offset="0" stop-color="#fff4b8"/><stop offset=".5" stop-color="#f0c24b"/><stop offset="1" stop-color="#a8721a"/>`;

/** Çerçeve bandının ortasından geçen yolda d uzunluğundaki nokta ve yön (alt ortadan sola, yukarı). */
function alongLeft(d: number): [number, number, number] {
  if (d <= 26) return [50 - d, 96, 180];
  const arc = (Math.PI / 2) * 20;
  if (d <= 26 + arc) {
    const a = Math.PI / 2 + (d - 26) / 20;
    return [24 + 20 * Math.cos(a), 76 + 20 * Math.sin(a), (a * 180) / Math.PI + 90];
  }
  return [4, 76 - (d - 26 - arc), 270];
}

/** İlk 100: iki yandan yükselen altın defne dalı, altta "100" plaketi. */
function laurel(g: string): string {
  const leaves: string[] = [];
  for (let i = 0; i < 11; i++) {
    const [x, y, dir] = alongLeft(12 + i * 8.6);
    const side = i % 2 ? 1 : -1;
    const a = dir + side * 38;
    const r = (a * Math.PI) / 180;
    const cx = x + Math.cos(r) * 3.3;
    const cy = y + Math.sin(r) * 3.3;
    leaves.push(`<ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="5" ry="2.15" transform="rotate(${a.toFixed(1)} ${cx.toFixed(2)} ${cy.toFixed(2)})"/>`);
  }
  // Dalın ucunda küçük bir tomurcuk.
  const [tx, ty] = alongLeft(12 + 11 * 8.6);
  const branch = `<g fill="url(#${g}-l)" stroke="#6b3d06" stroke-width=".45">${leaves.join("")}<circle cx="${tx}" cy="${ty.toFixed(2)}" r="1.6"/></g>`;
  return (
    `<defs><linearGradient id="${g}-l" x1="0" y1="0" x2="1" y2="1">${GOLD_STOPS}</linearGradient></defs>` +
    branch +
    `<g transform="translate(100 0) scale(-1 1)">${branch}</g>` +
    `<rect x="37" y="93" width="26" height="10.5" rx="2.2" fill="url(#${g}-l)" stroke="#6b3d06" stroke-width=".7"/>` +
    `<text x="50" y="101.4" text-anchor="middle" font-family="system-ui,Segoe UI,Arial,sans-serif" font-size="8.4" font-weight="900" fill="#6e0f1b">100</text>`
  );
}

/** Kurucu: tepede mücevherli altın taç, köşelerde altın perçin (bant mor mine). */
function crown(g: string): string {
  return (
    `<defs><linearGradient id="${g}-c" x1="0" y1="0" x2="0" y2="1">${GOLD_STOPS}</linearGradient></defs>` +
    `<path d="M29.5 13.5L27.5 -1.8L39.5 5.5L50 -2.6L60.5 5.5L72.5 -1.8L70.5 13.5Z" fill="url(#${g}-c)" stroke="#4a2a06" stroke-width=".8" stroke-linejoin="round"/>` +
    `<path d="M29.9 9.6H70.1" stroke="#4a2a06" stroke-width=".6" opacity=".7"/>` +
    `<circle cx="27.5" cy="-1.8" r="1.5" fill="#fff4b8" stroke="#4a2a06" stroke-width=".5"/>` +
    `<circle cx="72.5" cy="-1.8" r="1.5" fill="#fff4b8" stroke="#4a2a06" stroke-width=".5"/>` +
    `<circle cx="50" cy="-2.6" r="1.4" fill="#fff4b8" stroke="#4a2a06" stroke-width=".5"/>` +
    `<path d="M50 2.6L53.2 6.1L50 9.6L46.8 6.1Z" fill="#c084ff" stroke="#4a2a06" stroke-width=".5"/>` +
    `<circle cx="39.5" cy="11.6" r="1.5" fill="#e8455a" stroke="#4a2a06" stroke-width=".45"/>` +
    `<circle cx="60.5" cy="11.6" r="1.5" fill="#e8455a" stroke="#4a2a06" stroke-width=".45"/>`
  );
}

/** İsim rengi CSS'i: tek renk ya da metne kesilmiş geçiş. */
export function colorCss(def: ColorDef): string {
  if (def.colors.length === 1) return `color:${def.colors[0]}`;
  return `background:linear-gradient(90deg,${def.colors.join(",")});-webkit-background-clip:text;background-clip:text;color:transparent`;
}

/** Çerçevenin parıltısı: canlı, hareket azaltılınca durur. Sayfaya bir kez eklenir. */
export const COSMETIC_STYLE = `
.cubby-frame-glow{animation:cubby-glow 2.4s ease-in-out infinite alternate}
@keyframes cubby-glow{from{opacity:.35}to{opacity:.9}}
@media (prefers-reduced-motion:reduce){.cubby-frame-glow{animation:none;opacity:.6}}
`;

export const cosmeticOf = (id: string | undefined): CosmeticDef | undefined => (id ? cosmeticById(id) : undefined);
