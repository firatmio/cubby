/**
 * Kozmetikler: avatar çerçeveleri, isim renkleri ve unvanlar. Bir eşyayı eklemek ya da fiyatını
 * değiştirmek için yalnız bu dosyaya dokunulur; çizim `cosmetics.ts`'te. Uygulama da bu dosyayı kullanır.
 *
 * Kimlikler kalıcıdır (defterde ve `accounts.equipped`'te durur): bir eşya kaldırılırsa sahipleri
 * onu artık giyemez ama harcanan CC geri yazılmaz; kimliği yeniden başka bir eşyaya verme.
 *
 * Elle çizilmiş çerçeve: SVG'yi `public/frames/` altına koy ve tanımın `art` alanına yaz. Oranı kare
 * olmalı; ortadaki yüzde 84'lük kare avatarın yeridir (kendi çizimimizle aynı).
 */

import type { Lang } from "./i18n.js";

type T = Record<Lang, string>;

export type Slot = "frame" | "color" | "title";

/** Eşyayı alabilmek için gereken: bir kupada en az bu derece (0 Taş … 4 Netherite) ya da bir özel rozet. */
export type Requires = { trophy: string; tier: number } | { special: string };

interface Base {
  id: string;
  slot: Slot;
  name: T;
  /** CC; 0 ise koşulu sağlayana ücretsiz. */
  price: number;
  requires?: Requires;
}

export interface FrameDef extends Base {
  slot: "frame";
  /** Metal geçişi (açık → koyu) ve kenar. */
  metal: [string, string, string];
  edge: string;
  /** Köşe perçinleri, tepedeki taş, arkadaki parıltı (canlı; hareket azaltılınca durur). */
  studs?: string;
  gem?: [string, string];
  glow?: string;
  art?: string;
}

export interface ColorDef extends Base {
  slot: "color";
  /** Tek renk ya da soldan sağa geçiş. */
  colors: string[];
}

export interface TitleDef extends Base {
  slot: "title";
}

export type CosmeticDef = FrameDef | ColorDef | TitleDef;

const STONE: [string, string, string] = ["#c4c4c4", "#858585", "#575757"];
const IRON: [string, string, string] = ["#ffffff", "#d3d9de", "#8d969e"];
const GOLD: [string, string, string] = ["#fff4b8", "#f0c24b", "#b07a1c"];
const DIAMOND: [string, string, string] = ["#efffff", "#62e6dc", "#1b8f9c"];
const NETHERITE: [string, string, string] = ["#857a8c", "#3a3140", "#17131a"];

export const FRAMES: FrameDef[] = [
  { id: "frame.stone", slot: "frame", name: { tr: "Taş çerçeve", en: "Stone frame" }, price: 20, metal: STONE, edge: "#2f2f2f" },
  { id: "frame.iron", slot: "frame", name: { tr: "Demir çerçeve", en: "Iron frame" }, price: 50, metal: IRON, edge: "#525a61" },
  { id: "frame.gold", slot: "frame", name: { tr: "Altın çerçeve", en: "Gold frame" }, price: 120, metal: GOLD, edge: "#6e4a0c", studs: "#fff4b8" },
  { id: "frame.diamond", slot: "frame", name: { tr: "Elmas çerçeve", en: "Diamond frame" }, price: 250, metal: DIAMOND, edge: "#0b5560", studs: "#efffff", gem: ["#ffffff", "#3fd0f0"] },
  { id: "frame.netherite", slot: "frame", name: { tr: "Netherite çerçeve", en: "Netherite frame" }, price: 500, metal: NETHERITE, edge: "#d4ad55", studs: "#d4ad55", gem: ["#f0d8ff", "#9b4dff"] },
  {
    id: "frame.diamond-glow",
    slot: "frame",
    name: { tr: "Parlayan elmas", en: "Shining diamond" },
    price: 400,
    requires: { trophy: "miner", tier: 3 },
    metal: DIAMOND,
    edge: "#0b5560",
    studs: "#efffff",
    gem: ["#ffffff", "#3fd0f0"],
    glow: "#62e6dc",
  },
  {
    id: "frame.netherite-glow",
    slot: "frame",
    name: { tr: "Alevli netherite", en: "Blazing netherite" },
    price: 800,
    requires: { trophy: "nether", tier: 3 },
    metal: NETHERITE,
    edge: "#d4ad55",
    studs: "#d4ad55",
    gem: ["#f0d8ff", "#9b4dff"],
    glow: "#9b4dff",
  },
  // Özel rozetlerin çerçeveleri: yalnız o rozete sahip olana, ücretsiz.
  { id: "frame.founder", slot: "frame", name: { tr: "Kurucu çerçevesi", en: "Founder frame" }, price: 0, requires: { special: "founder" }, metal: ["#fff6c9", "#f0c24b", "#9a6a12"], edge: "#4a2a06", studs: "#fff6c9", gem: ["#f0d8ff", "#9b4dff"], glow: "#f0c24b" },
  { id: "frame.dev", slot: "frame", name: { tr: "Geliştirici çerçevesi", en: "Developer frame" }, price: 0, requires: { special: "dev" }, metal: ["#d6ffe4", "#3ccf73", "#167a45"], edge: "#0a3d22", studs: "#d6ffe4" },
  { id: "frame.first", slot: "frame", name: { tr: "İlk 100 çerçevesi", en: "First 100 frame" }, price: 0, requires: { special: "first" }, metal: GOLD, edge: "#6e4a0c", studs: "#c9343b" },
  { id: "frame.tester", slot: "frame", name: { tr: "Test ekibi çerçevesi", en: "Tester frame" }, price: 0, requires: { special: "tester" }, metal: IRON, edge: "#525a61", studs: "#3fd0f0" },
  { id: "frame.winter", slot: "frame", name: { tr: "Kış çerçevesi", en: "Winter frame" }, price: 0, requires: { special: "winter" }, metal: ["#f2fdff", "#a5e8ff", "#4aa3c9"], edge: "#1f5f7d", studs: "#ffffff" },
];

export const COLORS: ColorDef[] = [
  { id: "color.red", slot: "color", name: { tr: "Kızıl", en: "Red" }, price: 30, colors: ["#ff6b6b"] },
  { id: "color.orange", slot: "color", name: { tr: "Turuncu", en: "Orange" }, price: 30, colors: ["#ffa94d"] },
  { id: "color.gold", slot: "color", name: { tr: "Altın", en: "Gold" }, price: 30, colors: ["#ffd43b"] },
  { id: "color.green", slot: "color", name: { tr: "Zümrüt", en: "Emerald" }, price: 30, colors: ["#51cf66"] },
  { id: "color.aqua", slot: "color", name: { tr: "Elmas", en: "Diamond" }, price: 30, colors: ["#3bc9db"] },
  { id: "color.purple", slot: "color", name: { tr: "Ender", en: "Ender" }, price: 30, colors: ["#b197fc"] },
  { id: "color.aurora", slot: "color", name: { tr: "Kutup ışığı", en: "Aurora" }, price: 300, colors: ["#3bc9db", "#51cf66", "#b197fc"] },
];

export const TITLES: TitleDef[] = [
  { id: "title.adventurer", slot: "title", name: { tr: "Maceracı", en: "Adventurer" }, price: 40 },
  { id: "title.builder", slot: "title", name: { tr: "Yapı ustası", en: "Master builder" }, price: 40 },
  { id: "title.farmer", slot: "title", name: { tr: "Çiftçi", en: "Farmer" }, price: 40 },
  { id: "title.redstone", slot: "title", name: { tr: "Kızıltaş mühendisi", en: "Redstone engineer" }, price: 60 },
  // Kupa unvanları: o kupada Altın derece ister.
  { id: "title.miner", slot: "title", name: { tr: "Madenci", en: "Miner" }, price: 50, requires: { trophy: "miner", tier: 2 } },
  { id: "title.explorer", slot: "title", name: { tr: "Kâşif", en: "Explorer" }, price: 50, requires: { trophy: "explorer", tier: 2 } },
  { id: "title.warrior", slot: "title", name: { tr: "Savaşçı", en: "Warrior" }, price: 50, requires: { trophy: "warrior", tier: 2 } },
  { id: "title.dragon", slot: "title", name: { tr: "Ejderha avcısı", en: "Dragon slayer" }, price: 50, requires: { trophy: "dragon", tier: 2 } },
  { id: "title.nether", slot: "title", name: { tr: "Nether yolcusu", en: "Nether traveller" }, price: 50, requires: { trophy: "nether", tier: 2 } },
  { id: "title.host", slot: "title", name: { tr: "Ev sahibi", en: "Host" }, price: 50, requires: { trophy: "host", tier: 2 } },
  { id: "title.night", slot: "title", name: { tr: "Gece kuşu", en: "Night owl" }, price: 50, requires: { trophy: "night", tier: 2 } },
  { id: "title.crowd", slot: "title", name: { tr: "Kalabalık sever", en: "Crowd pleaser" }, price: 50, requires: { trophy: "crowd", tier: 2 } },
];

export const COSMETICS: CosmeticDef[] = [...FRAMES, ...COLORS, ...TITLES];

export const cosmeticById = (id: string): CosmeticDef | undefined => COSMETICS.find((c) => c.id === id);

/** Giyilenler: yuva başına bir eşya kimliği. */
export type Equipped = Partial<Record<Slot, string>>;
