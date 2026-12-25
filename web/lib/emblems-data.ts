/**
 * Amblemlerin tanımları: dereceler, şekiller, piksel motifler, kupalar ve özel rozetler. Bir amblemi
 * değiştirmek için yalnız bu dosyaya dokunulur; çizim `emblems.ts`'te.
 *
 * Amblemler Minecraft eşyası gibi tek bir piksel ızgarasıdır (`GRID`, 36×43). Şekil ızgarada bir
 * maske, kenar ve zemin ondan hesaplanır; motif ortaya basılır, dış hattı ve gölgesi kendiliğinden
 * eklenir.
 *
 * Elle çizilmiş görsel: SVG'yi `public/emblems/` altına koy ve tanımın `art` alanına yaz. Kupalarda
 * `art` dereceye göre bir dizidir (`art: [, , "/emblems/miner-3.svg"]` yalnız Altın'ı değiştirir); özel
 * rozette tek dosyadır. Görselin oranı 120×144 olmalı (kendi çizimimizle aynı).
 */

import type { Lang } from "./i18n.js";

type T = Record<Lang, string>;

/** Taş, Demir, Altın, Elmas, Netherite: metal geçişi (açık → koyu), kenar, levha yazısı ve süsler. */
export interface Tier {
  name: T;
  roman: string;
  metal: [string, string, string];
  edge: string;
  ink: string;
  laurel?: string;
  gem?: [string, string];
  aura?: string;
}

export const TIERS: Tier[] = [
  { name: { tr: "Taş", en: "Stone" }, roman: "I", metal: ["#c4c4c4", "#858585", "#575757"], edge: "#2f2f2f", ink: "#2f2f2f" },
  { name: { tr: "Demir", en: "Iron" }, roman: "II", metal: ["#ffffff", "#d3d9de", "#8d969e"], edge: "#525a61", ink: "#3d444a" },
  {
    name: { tr: "Altın", en: "Gold" },
    roman: "III",
    metal: ["#fff4b8", "#f0c24b", "#b07a1c"],
    edge: "#6e4a0c",
    ink: "#5a3b08",
    laurel: "#f0c24b",
  },
  {
    name: { tr: "Elmas", en: "Diamond" },
    roman: "IV",
    metal: ["#efffff", "#62e6dc", "#1b8f9c"],
    edge: "#0b5560",
    ink: "#0b4a54",
    laurel: "#62e6dc",
    gem: ["#ffffff", "#3fd0f0"],
  },
  {
    name: { tr: "Netherite", en: "Netherite" },
    roman: "V",
    metal: ["#857a8c", "#3a3140", "#17131a"],
    edge: "#d4ad55",
    ink: "#e9c877",
    laurel: "#d4ad55",
    gem: ["#f0d8ff", "#9b4dff"],
    aura: "#9b4dff",
  },
];

/** Piksel ızgarası: genişlik, yükseklik ve şekillerin merkezi. */
export const GRID = { w: 36, h: 43, cx: 18, cy: 19.5 } as const;
const { cx: CX, cy: CY } = GRID;
/** 120×144 eski koordinatlardan ızgaraya (1 piksel = 10/3 birim). */
const U = 10 / 3;

/** Nokta çokgenin içinde mi (çift-tek kuralı). */
export function inPoly(px: number, py: number, pts: number[][]): boolean {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
const regular = (n: number, r: number, rot: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((rot - 90 + (i * 360) / n) * Math.PI) / 180;
    return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
  });
const starPts = (n: number, r1: number, r2: number) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? r2 : r1;
    const a = ((-90 + (i * 180) / n) * Math.PI) / 180;
    return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
  });
const scaled = (pts: number[][]) => pts.map(([x, y]) => [x / U, y / U]);
const poly = (pts: number[][]) => (x: number, y: number) => inPoly(x, y, pts);

/** Amblemin dış hattı: ızgarada (piksel merkezi) içeride mi. */
export type Shape = (x: number, y: number) => boolean;

export const SHAPES = {
  shield: (x, y) => {
    const dx = Math.abs(x - CX);
    if (y > 35 || y < 5.2 + (dx / 13) * 1.6) return false;
    if (y <= 20) return dx <= 13;
    const t = (y - 20) / 15;
    return dx <= 13 * Math.sqrt(Math.max(0, 1 - t * t)) * (1 - t * 0.25);
  },
  kite: poly(scaled([[60, 10], [102, 28], [96, 80], [60, 124], [24, 80], [18, 28]])),
  oct: poly(regular(8, 15, 22.5)),
  arch: (x, y) => y <= 35.5 && x >= 5.5 && x <= 30.5 && (y >= 19 || Math.hypot(x - CX, y - 19) <= 12.5),
  circle: (x, y) => Math.hypot(x - CX, y - CY) <= 14,
  house: poly(scaled([[60, 12], [106, 52], [106, 120], [14, 120], [14, 52]])),
  crest: poly(scaled([[60, 10], [106, 34], [94, 104], [60, 124], [26, 104], [14, 34]])),
  hex: poly(regular(6, 15.5, 0)),
  rosette: poly(starPts(12, 15.5, 13)),
  roundsq: (x, y) => {
    const dx = Math.abs(x - CX);
    const dy = Math.abs(y - CY);
    if (dx > 13 || dy > 13) return false;
    return dx <= 8 || dy <= 8 || Math.hypot(dx - 8, dy - 8) <= 5;
  },
  flake: poly(starPts(6, 16, 12.5)),
} satisfies Record<string, Shape>;
export type ShapeName = keyof typeof SHAPES;

/**
 * Piksel motifler: her satır bir piksel sırası, harf renk anahtarı, "." boş. `tier` varsa motif
 * dereceye göre renk değiştirir (taş kazma, elmas kazma…). Her renk bölgesinin sol üstü açılır, sağ
 * altı koyulur; `flat` motif tonlarını kendisi taşır (yumurta) ve bu gölgeleme yapılmaz.
 */
export interface Motif {
  px: string[];
  colors: Record<string, string>;
  tier?: Record<string, string>[];
  flat?: boolean;
}

export const MOTIFS = {
  pick: {
    px: [
      "....mmmmmmm....",
      "..mmmmmmmmmmm..",
      ".mmmm.mwm.mmmm.",
      "mmm...www...mmm",
      "mm....www....mm",
      "m.....www.....m",
      "......www......",
      "......ggg......",
      "......www......",
      "......www......",
      "......ggg......",
      "......www......",
      "......www......",
      "......eee......",
    ],
    colors: { m: "#4fe0d6", w: "#b07a45", g: "#6b4527", e: "#8a8a8a" },
    tier: [
      { m: "#9a9a9a" },
      { m: "#e6e9ec" },
      { m: "#f5c842" },
      { m: "#4fe0d6" },
      { m: "#4a3f52" },
    ],
  },
  sword: {
    px: [
      "...............mm",
      "..............mmm",
      ".............mmm.",
      "............mmm..",
      "...........mmm...",
      "..........mmm....",
      ".........mmm.....",
      "........mmm......",
      "..gg...mmm.......",
      "...gg.mmm........",
      "....gg...........",
      ".....gg..........",
      ".....wwg.........",
      "....ww.gg........",
      "...ww...gg.......",
      "ppww.............",
      "ppp..............",
    ],
    colors: { m: "#4fe0d6", g: "#f2c94c", w: "#8a5a32", p: "#f2c94c" },
    tier: [
      { m: "#9a9a9a" },
      { m: "#e6e9ec" },
      { m: "#f5c842", g: "#c9d1d9", p: "#c9d1d9" },
      { m: "#4fe0d6" },
      { m: "#4a3f52" },
    ],
  },
  compass: {
    px: [
      ".......ggg.......",
      "....ggggggggg....",
      "...gggffrffggg...",
      "..gggfffrfffggg..",
      ".gggfffrrrfffggg.",
      ".ggffffrrrffffgg.",
      ".gfffffrrrfffffg.",
      "ggfffffrrrfffffgg",
      "ggtfffffcffffftgg",
      "ggfffffwwwfffffgg",
      ".gfffffwwwfffffg.",
      ".ggffffwwwffffgg.",
      ".gggfffwwwfffggg.",
      "..gggfffwfffggg..",
      "...gggffwffggg...",
      "....ggggggggg....",
      ".......ggg.......",
    ],
    colors: { g: "#e0ad44", f: "#2c4a34", r: "#ff5a5f", w: "#e8edf2", c: "#ffe9a0", t: "#8fb39a" },
  },
  egg: {
    px: [
      "...............",
      "...............",
      ".....hhllb.....",
      "....hhlllbb....",
      "...hwllllbbb...",
      "..hwwlllbqbbb..",
      "..hhllllbbbbb..",
      "..hlpllbbbbbb..",
      ".hplpllbbbbbbd.",
      ".lplllqbbbbbbd.",
      ".qllpbbbpbbbdd.",
      ".llllbbbbbbbqd.",
      ".lllbbbbbbbddd.",
      ".lllbbbbbpdqdd.",
      ".llbbbbbbddddq.",
      "..pbbpbbbdddd..",
      "...bbbbbpddd...",
      "....bbbbddd....",
    ],
    colors: { h: "#8a5fd0", l: "#56338f", b: "#341d5c", d: "#1d0f36", p: "#b26cff", q: "#f0d0ff", w: "#f3e6ff" },
    flat: true,
  },
  portal: {
    px: [
      "ooooooooooooo",
      "ooooooooooooo",
      "oopppqppqppoo",
      "ooqppqpppppoo",
      "ooqppppppqqoo",
      "ooppppqqpppoo",
      "oopqqpppppqoo",
      "oopppppqpppoo",
      "ooppqppppqpoo",
      "ooppppqpqppoo",
      "oopqpqpppppoo",
      "ooqppppppqpoo",
      "ooppppqpqppoo",
      "oopqpqppppqoo",
      "ooqppppqpppoo",
      "ooooooooooooo",
      "ooooooooooooo",
    ],
    colors: { o: "#1f1630", p: "#8a3cff", q: "#e8c4ff" },
  },
  house: {
    px: [
      "........r...cc...",
      ".......rrr..cc...",
      "......rrrrr.cc...",
      ".....rrrrrrrcc...",
      "....rrrrrrrrcc...",
      "...rrrrrrrrrrr...",
      "..rrrrrrrrrrrrr..",
      "rrrrrrrrrrrrrrrrr",
      "..wwwwwwwwwwwww..",
      "..wyyywwwwwyyyw..",
      "..wyyywdddwyyyw..",
      "..wyyywdddwyyyw..",
      "..wwwwwdddwwwww..",
      "..wwwwwdddwwwww..",
      "..wwwwwdddwwwww..",
      "..wwwwwdddwwwww..",
    ],
    colors: { r: "#d0603f", c: "#8f4a32", w: "#e9c48a", d: "#6b3e1f", y: "#ffe066" },
  },
  moon: {
    px: [
      ".................",
      ".......y.........",
      "....yyy........s.",
      "...yyy...........",
      "..yyyy...........",
      ".yyyy............",
      ".yydy............",
      ".yyyy........s...",
      "yyyyyy...........",
      "yyyydy...........",
      ".ydyyyy..........",
      ".yyyyyyy......s..",
      ".yyyyyyyyy...yy..",
      "..yyydyyyyyyyy...",
      "...yyyyyyyysy....",
      "....yyyyyyyy.....",
      ".......yy........",
    ],
    colors: { y: "#ffe9a8", d: "#e3c873", s: "#ffffff" },
  },
  crown: {
    px: [
      "s......s......s",
      "yy....yyy....yy",
      "yyy..yyyyy..yyy",
      "yyyyyyyyyyyyyyy",
      "yyyyyyyyyyyyyyy",
      "yrryyyybyyyyrry",
      "yrryyybbbyyyrry",
      "yyyyyyybyyyyyyy",
      "yyyyyyyyyyyyyyy",
      "ddddddddddddddd",
    ],
    colors: { y: "#ffd44d", d: "#c98f1c", r: "#e5484d", b: "#4aa3ff", s: "#fff6c9" },
  },
  code: {
    px: [
      "..........ss.....",
      "....cc....ssc....",
      "...cc....ss.cc...",
      "..cc.....ss..cc..",
      ".cc.....ss....cc.",
      "cc......ss.....cc",
      ".cc.....ss....cc.",
      "..cc...ss....cc..",
      "...cc..ss...cc...",
      "....ccss...cc....",
      "......ss.........",
    ],
    colors: { c: "#9dffc0", s: "#ffffff" },
  },
  // Çift genişlik (16): rozetin ortası iki pikselin arasında, yıldız tam ortaya oturur.
  star: {
    px: [
      ".......yy.......",
      ".......wy.......",
      "......ywyy......",
      "......yyyy......",
      ".....wyyyyy.....",
      "yyyyyyyyyyyyyyyy",
      ".yyyyyyyyyyyyyy.",
      "..yyyyyyyyyyyy..",
      "...yyyyyyyyyy...",
      "....yyyyyyyy....",
      "....yyyyyyyy....",
      "...yyyyyyyyyy...",
      "...yyyyyyyyyy...",
      "..yyyyy..yyyyy..",
      "..yyy......yyy..",
      "..y..........y..",
    ],
    colors: { y: "#ffd84d", w: "#fff8d0" },
  },
  flask: {
    px: [
      ".....kkkkk.....",
      ".....kkkkk.....",
      "......ggg......",
      "......ggg......",
      "......ggg......",
      "......ggg......",
      "......ggg......",
      ".....gggg......",
      "....gggggg.....",
      "...llllllll....",
      "..llllllllll...",
      ".lllllllbllll..",
      "lllllbllllllll.",
      "lllllllllllllll",
      "llllbllllblllll",
      "lllllllllllllll",
      "...............",
    ],
    colors: { k: "#a06a3a", g: "#cfe6ff", l: "#6cc04a", b: "#d6ffbd" },
  },
  snow: {
    px: [
      "........w........",
      ".......www.......",
      "........w........",
      "...w....w....w...",
      ".w......w......w.",
      "..ww....w....ww..",
      "..w.ww..w..ww.w..",
      "......wwcww......",
      ".......ccc.......",
      "......wwcww......",
      "..w.ww..w..ww.w..",
      "..ww....w....ww..",
      ".w......w......w.",
      "...w....w....w...",
      "........w........",
      ".......www.......",
      "........w........",
    ],
    colors: { w: "#e6fbff", c: "#9fe6ff" },
  },
  // Ayağında mektup taşıyan kuş.
  bird: {
    px: [
      "....dd.............",
      "...ddd......dd.....",
      "...dddd....ggg.....",
      "...ddddd..ggggg....",
      "....ddddd.ggkggoo..",
      "....dddddgggggooo..",
      ".....ddddggggg.....",
      "dd...ddddggggg.....",
      "dddgggddggggcc.....",
      ".dggggggggggcc.....",
      "..gggggggggcc......",
      "....ggggcccc.......",
      ".......oo..........",
      "....ppppppppppp....",
      "....piipiipiipp....",
      "....ppppppppppp....",
      "....ppppssspppp....",
      "....ppppppppppp....",
    ],
    colors: { g: "#6cc04a", d: "#3f8a2f", c: "#f4ecd6", o: "#f0a032", k: "#141416", p: "#f3e6c4", i: "#5a4028", s: "#57a43a" },
  },
} satisfies Record<string, Motif>;
export type MotifName = keyof typeof MOTIFS;

/** Derecelendirilen kupa: `steps[i]` i. dereceye (Taş…Netherite) ulaşmak için gereken değer. */
export interface TrophyDef {
  id: string;
  source: "game" | "cubby";
  name: T;
  /** "640 elmas kazdı" gibi; sayı önüne gelir. */
  unit: T;
  shape: ShapeName;
  field: string;
  motif: MotifName;
  steps: [number, number, number, number, number];
  /** Dereceye göre elle çizilmiş görsel (boş bırakılan derece kendi çizimimizle kalır). */
  art?: (string | undefined)[];
}

export const TROPHIES: TrophyDef[] = [
  { id: "miner", source: "game", name: { tr: "Madenci", en: "Miner" }, unit: { tr: "elmas kazdı", en: "diamonds mined" }, shape: "shield", field: "#1f2e3c", motif: "pick", steps: [1, 10, 100, 500, 1000] },
  { id: "explorer", source: "game", name: { tr: "Kâşif", en: "Explorer" }, unit: { tr: "km yol aldı", en: "km travelled" }, shape: "circle", field: "#1d3324", motif: "compass", steps: [1, 10, 50, 200, 1000] },
  { id: "warrior", source: "game", name: { tr: "Savaşçı", en: "Warrior" }, unit: { tr: "yaratık yendi", en: "mobs defeated" }, shape: "kite", field: "#3d1a1e", motif: "sword", steps: [10, 100, 500, 2000, 10000] },
  { id: "dragon", source: "game", name: { tr: "Ejderha avcısı", en: "Dragon slayer" }, unit: { tr: "kez ejderhayı yendi", en: "dragon kills" }, shape: "oct", field: "#3a2a5c", motif: "egg", steps: [1, 2, 3, 5, 10] },
  { id: "nether", source: "game", name: { tr: "Nether yolcusu", en: "Nether traveller" }, unit: { tr: "kez Nether'e girdi", en: "Nether trips" }, shape: "arch", field: "#3a1420", motif: "portal", steps: [1, 5, 20, 50, 100] },
  { id: "host", source: "cubby", name: { tr: "Ev sahibi", en: "Host" }, unit: { tr: "farklı arkadaş ağırladı", en: "different friends hosted" }, shape: "house", field: "#3a2717", motif: "house", steps: [1, 5, 10, 25, 50] },
  { id: "night", source: "cubby", name: { tr: "Gece kuşu", en: "Night owl" }, unit: { tr: "kez gece 3'te dolu dünya", en: "full worlds at 3 a.m." }, shape: "crest", field: "#151c38", motif: "moon", steps: [1, 5, 20, 50, 100] },
  { id: "crowd", source: "cubby", name: { tr: "Dolu ev", en: "Full house" }, unit: { tr: "oyuncu aynı anda", en: "players at once" }, shape: "hex", field: "#2b2140", motif: "crown", steps: [4, 6, 8, 12, 20] },
];

/** Derecesiz özel rozet (etkinlik, erken katılım…): metal ve süsler elle seçilir. */
export interface SpecialDef {
  id: string;
  name: T;
  desc: T;
  shape: ShapeName;
  field: string;
  motif: MotifName;
  metal: [string, string, string];
  edge: string;
  ribbon?: string;
  /** Kupaların üst derecelerindeki süsler: defne, tepedeki mücevher, arkadaki hale. */
  laurel?: string;
  gem?: [string, string];
  aura?: string;
  /** Yalnız bir hesapta olabilir (veritabanında tekil dizin, `006_unique_specials.sql`). */
  unique?: boolean;
  art?: string;
}

export const SPECIALS: SpecialDef[] = [
  { id: "founder", name: { tr: "Kurucu", en: "Founder" }, desc: { tr: "Cubby'yi kurdu", en: "Founded Cubby" }, shape: "crest", field: "#2a0f3d", motif: "crown", metal: ["#fff6c9", "#f0c24b", "#9a6a12"], edge: "#4a2a06", laurel: "#f0c24b", gem: ["#f0d8ff", "#9b4dff"], aura: "#f0c24b", unique: true },
  { id: "dev", name: { tr: "Geliştirici", en: "Developer" }, desc: { tr: "Cubby'yi yapan ekipten", en: "On the team that makes Cubby" }, shape: "hex", field: "#0f3322", motif: "code", metal: ["#d6ffe4", "#3ccf73", "#167a45"], edge: "#0a3d22" },
  { id: "first", name: { tr: "İlk 100", en: "First 100" }, desc: { tr: "Cubby'ye ilk 100 kişi arasında katıldı", en: "Among the first 100 people on Cubby" }, shape: "rosette", field: "#5a1d1d", motif: "star", metal: ["#fff4b8", "#f0c24b", "#b07a1c"], edge: "#6e4a0c", ribbon: "#c9343b" },
  { id: "tester", name: { tr: "Test ekibi", en: "Tester" }, desc: { tr: "Yeni sürümleri herkesten önce denedi", en: "Tried new versions before everyone else" }, shape: "roundsq", field: "#1d2a3a", motif: "flask", metal: ["#ffffff", "#d3d9de", "#8d969e"], edge: "#525a61" },
  { id: "winter", name: { tr: "Kış 2026", en: "Winter 2026" }, desc: { tr: "Kış etkinliğine katıldı", en: "Took part in the winter event" }, shape: "flake", field: "#123247", motif: "snow", metal: ["#f2fdff", "#a5e8ff", "#4aa3c9"], edge: "#1f5f7d" },
  { id: "412", name: { tr: "412 Gün", en: "412 Days" }, desc: { tr: "Kuşun mektubunu buldu", en: "Found the bird's letter" }, shape: "arch", field: "#3d2350", motif: "bird", metal: ["#fff1c9", "#e0aa5a", "#8d5826"], edge: "#4a2a10" },
];

/** Profilde en çok bu kadar amblem sergilenir. */
export const SHELF_MAX = 6;
