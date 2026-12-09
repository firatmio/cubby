/**
 * Amblemlerin tanımları: dereceler, şekiller, piksel motifler, kupalar ve özel rozetler. Bir amblemi
 * değiştirmek için yalnız bu dosyaya dokunulur; çizim `emblems.ts`'te.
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

/** (60,66) merkezli düzgün çokgen ya da yıldız; viewBox 0 0 120 144. */
function poly(n: number, r: number, rot: number): string {
  const p: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((rot - 90 + (i * 360) / n) * Math.PI) / 180;
    p.push(`${(60 + r * Math.cos(a)).toFixed(1)} ${(66 + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${p.join(" L")} Z`;
}
function star(n: number, r1: number, r2: number): string {
  const p: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = ((-90 + (i * 180) / n) * Math.PI) / 180;
    p.push(`${(60 + r * Math.cos(a)).toFixed(1)} ${(66 + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${p.join(" L")} Z`;
}

/** Amblemin dış hatları (SVG yolu, 120×144 içinde). */
export const SHAPES = {
  shield: "M60 12 L104 24 V62 C104 92 84 112 60 124 C36 112 16 92 16 62 V24 Z",
  kite: "M60 8 L102 28 L96 80 L60 126 L24 80 L18 28 Z",
  oct: poly(8, 53, 22.5),
  arch: "M20 120 V64 A40 40 0 0 1 100 64 V120 Z",
  circle: "M60 16 A50 50 0 1 1 59.99 16 Z",
  house: "M60 10 L108 52 V122 H12 V52 Z",
  crest: "M60 10 L106 34 L94 104 L60 124 L26 104 L14 34 Z",
  hex: poly(6, 55, 0),
  rosette: star(18, 55, 48),
  roundsq: "M36 18 H84 A22 22 0 0 1 106 40 V92 A22 22 0 0 1 84 114 H36 A22 22 0 0 1 14 92 V40 A22 22 0 0 1 36 18 Z",
  flake: star(12, 56, 44),
} as const;
export type ShapeName = keyof typeof SHAPES;

/**
 * Piksel motifler: her satır bir piksel sırası, harf renk anahtarı, "." boş. `tier` varsa motif
 * dereceye göre renk değiştirir (taş kazma, elmas kazma…). `size` piksel boyu (varsayılan 5.1).
 */
export interface Motif {
  px: string[];
  colors: Record<string, string>;
  tier?: Record<string, string>[];
  size?: number;
}

export const MOTIFS = {
  pick: {
    px: ["....kkkk....", "..kkddddkk..", ".kd..ww..dk.", ".k...ww...k.", ".....ww.....", ".....ww.....", ".....ww.....", ".....ww.....", ".....ww.....", ".....WW....."],
    colors: { k: "#7ff3e6", d: "#1fb3a8", w: "#a87442", W: "#5e3d1d" },
    tier: [
      { k: "#b5b5b5", d: "#6d6d6d" },
      { k: "#f4f4f4", d: "#a9b0b6" },
      { k: "#ffe27a", d: "#d9a32a" },
      { k: "#8ff5ea", d: "#1fb3a8" },
      { k: "#6e6472", d: "#3a323d" },
    ],
  },
  sword: {
    px: ["..........SS", ".........SsS", "........SsS.", ".......SsS..", "......SsS...", "..g..SsS....", "...gsS......", "....G.......", "...w.g......", "..w...g.....", ".w..........", "W..........."],
    colors: { S: "#1fb3a8", s: "#bff8f2", g: "#f2c94c", G: "#b8862b", w: "#a87442", W: "#5e3d1d" },
    tier: [
      { S: "#6d6d6d", s: "#c4c4c4" },
      { S: "#9aa3aa", s: "#ffffff" },
      { S: "#d9a32a", s: "#fff1a0" },
      { S: "#1fb3a8", s: "#bff8f2" },
      { S: "#3a323d", s: "#8a7f90" },
    ],
  },
  egg: {
    px: ["....bbbb....", "...bhbbbb...", "..bhbbbpbb..", "..bbbbbbbb..", ".bbbpbbbbbb.", ".bhbbbbbpbb.", ".bbbbbbbbbb.", ".bbbbpbbbbb.", ".bpbbbbbbpb.", "..bbbbbbbb..", "..bbbpbbbb..", "....bbbb...."],
    colors: { b: "#140b22", p: "#c27bff", h: "#4a2d70" },
  },
  portal: {
    px: ["oooooooo", "oqppqppo", "oppqppqo", "oqppppqo", "opqppqpo", "oppqpppo", "oqpppqpo", "oppqppqo", "opqppppo", "oooooooo"],
    colors: { o: "#100a18", p: "#8b3dff", q: "#dcaaff" },
  },
  compass: {
    px: ["....gggg....", "..ggffffgg..", ".gfffrrfffg.", ".gfffrrfffg.", "gffffrrffffg", "gffffccffffg", "gffffccffffg", "gffffwwffffg", ".gfffwwfffg.", ".gffffffffg.", "..ggffffgg..", "....gggg...."],
    colors: { g: "#d9a441", f: "#24402d", r: "#e5484d", c: "#ffffff", w: "#c9d1d9" },
  },
  house: {
    px: [".....rr.....", "....rrrr....", "...rrrrrr...", "..rrrrrrrr..", ".rrrrrrrrrr.", "..wwwwwwww..", "..wyywwyyw..", "..wyywwyyw..", "..wwwddwww..", "..wwwddwww..", "..wwwddwww.."],
    colors: { r: "#d0603f", w: "#ecc98e", y: "#ffe066", d: "#6b3e1f" },
  },
  moon: {
    px: ["....yyyy....", "..yyyy......", ".yyyy.......", ".yyy.....*..", "yyyy........", "yyyy........", "yyyy....*...", "yyyyy.......", ".yyyyy....y.", ".yyyyyyyyyy.", "..yyyyyyyy..", "....yyyy...."],
    colors: { y: "#ffe9a8", "*": "#ffffff" },
  },
  crown: {
    px: ["y....y....y", "yy..yyy..yy", "yyyyyyyyyyy", "yyrryyyrryy", "yyyyyyyyyyy", "yyyyyyyyyyy"],
    size: 5.8,
    colors: { y: "#ffd44d", r: "#e5484d" },
  },
  code: {
    px: ["..c....s.c..", ".c....s...c.", "c....s.....c", ".c..s.....c.", "..cs.....c.."],
    size: 5.6,
    colors: { c: "#c6ffd9", s: "#ffffff" },
  },
  star: {
    px: [".....y.....", ".....y.....", "....yyy....", "yyyyyyyyyyy", ".yyyyyyyyy.", "..yyyyyyy..", "...yyyyy...", "..yyy.yyy..", "..yy...yy..", ".yy.....yy.", ".y.......y."],
    colors: { y: "#fff3b0" },
  },
  flask: {
    px: ["...wwww...", "....ww....", "....ww....", "...w..w...", "..w....w..", ".wggggggw.", "wgglgggggw", "wggggglggw", "wggggggggw", ".wwwwwwww."],
    colors: { w: "#e8f4ff", g: "#6cc04a", l: "#d6ffbd" },
  },
  snow: {
    px: ["w....w....w", ".w...w...w.", "..w..w..w..", "...w.w.w...", "....www....", "wwwwwwwwwww", "....www....", "...w.w.w...", "..w..w..w..", ".w...w...w.", "w....w....w"],
    colors: { w: "#e6fbff" },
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
];

/** Profilde en çok bu kadar amblem sergilenir. */
export const SHELF_MAX = 6;
