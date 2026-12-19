/**
 * Mağaza kataloğu ağ üzerinden: site `/catalog.json`'da kozmetikleri ve etkinlikleri yayınlar, uygulama
 * indirip gömülü kataloğun üstüne koyar. Böylece yeni eşya ya da etkinlik için uygulama sürümü gerekmez,
 * site yayını yeter (fiyat ve sahiplik denetimi zaten sunucuda).
 *
 * Gelen veri ağdan geldiği için her alan sıkı denetlenir: renkler `frameSvg` ile SVG dizesine,
 * `art` yolları görsel adreslerine girer. Bozuk ya da tanınmayan kalem atlanır, gerisi kullanılır; yeni
 * bir yuva eklense eski uygulama bozulmaz, yalnız onu görmez.
 */

import { COSMETICS, FRAME_STYLES, type CosmeticDef, type Requires } from "./cosmetics-data.js";
import { EVENTS, type EventDef, type QuestKind } from "./credits-data.js";

/** Biçim sürümü: uygulamanın anlamadığı (daha büyük) sürüm bütünüyle yok sayılır. */
export const CATALOG_VERSION = 1;

export interface Catalog {
  v: number;
  items: CosmeticDef[];
  events: EventDef[];
}

/** Sitenin yayınladığı katalog: gömülü verinin kendisi. */
export function catalogJson(): Catalog {
  return { v: CATALOG_VERSION, items: COSMETICS, events: EVENTS };
}

type Obj = Record<string, unknown>;

const ID = /^[a-z]+\.[a-z0-9-]{1,40}$/;
const EVENT_ID = /^[a-z0-9-]{1,40}$/;
const KEY = /^[a-z0-9-]{1,40}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ART: Record<string, RegExp> = {
  skin: /^\/skins\/[a-z0-9-]{1,40}\.png$/,
  cape: /^\/capes\/[a-z0-9-]{1,40}\.png$/,
  frame: /^\/frames\/[a-z0-9-]{1,40}\.svg$/,
};
const QUESTS: readonly QuestKind[] = ["minutes", "partners", "days", "hosted", "tiers"];

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, re: RegExp): string | undefined => (typeof v === "string" && re.test(v) ? v : undefined);
const int = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined;

/** TR + EN ad, ikisi de 1–60 karakter, satır sonu yok. */
function text(v: unknown): { tr: string; en: string } | undefined {
  if (!isObj(v)) return undefined;
  const ok = (s: unknown) => typeof s === "string" && s.trim().length > 0 && s.length <= 60 && !/[\r\n<>]/.test(s);
  return ok(v.tr) && ok(v.en) ? { tr: v.tr as string, en: v.en as string } : undefined;
}

function colors(v: unknown, n?: number): string[] | undefined {
  if (!Array.isArray(v) || v.length === 0 || v.length > 6 || (n !== undefined && v.length !== n)) return undefined;
  return v.every((c) => str(c, HEX)) ? (v as string[]) : undefined;
}

function requires(v: unknown): Requires | undefined | null {
  if (v === undefined) return undefined;
  if (!isObj(v)) return null;
  if (typeof v.special === "string") return str(v.special, KEY) ? { special: v.special } : null;
  const trophy = str(v.trophy, KEY);
  const tier = int(v.tier, 0, 4);
  return trophy !== undefined && tier !== undefined ? { trophy, tier } : null;
}

function sale(v: unknown): { from: string; to: string } | undefined | null {
  if (v === undefined) return undefined;
  if (!isObj(v)) return null;
  const from = str(v.from, DAY);
  const to = str(v.to, DAY);
  return from && to && from <= to ? { from, to } : null;
}

/** Tek kalem; geçersizse null. Bilinmeyen alanlar atılır. */
export function parseItem(v: unknown): CosmeticDef | null {
  if (!isObj(v)) return null;
  const id = str(v.id, ID);
  const name = text(v.name);
  const price = int(v.price, 0, 100000);
  const req = requires(v.requires);
  const sl = sale(v.sale);
  const event = v.event === undefined ? undefined : str(v.event, EVENT_ID);
  if (!id || !name || price === undefined || req === null || sl === null || (v.event !== undefined && !event)) return null;
  const base = {
    id,
    name,
    price,
    ...(req ? { requires: req } : {}),
    ...(sl ? { sale: sl } : {}),
    ...(event ? { event } : {}),
  };
  switch (v.slot) {
    case "frame": {
      const metal = colors(v.metal, 3);
      const edge = str(v.edge, HEX);
      if (!metal || !edge) return null;
      const opt = (k: string) => (v[k] === undefined ? undefined : str(v[k], HEX) ?? null);
      const studs = opt("studs");
      const glow = opt("glow");
      const gem = v.gem === undefined ? undefined : colors(v.gem, 2) ?? null;
      const art = v.art === undefined ? undefined : str(v.art, ART.frame) ?? null;
      const style = v.style === undefined ? undefined : FRAME_STYLES.find((x) => x === v.style) ?? null;
      if (studs === null || glow === null || gem === null || art === null || style === null) return null;
      return {
        ...base,
        slot: "frame",
        metal: metal as [string, string, string],
        edge,
        ...(studs ? { studs } : {}),
        ...(gem ? { gem: gem as [string, string] } : {}),
        ...(glow ? { glow } : {}),
        ...(art ? { art } : {}),
        ...(style ? { style } : {}),
      };
    }
    case "color": {
      const c = colors(v.colors);
      return c ? { ...base, slot: "color", colors: c } : null;
    }
    case "title":
      return { ...base, slot: "title" };
    case "skin": {
      const art = str(v.art, ART.skin);
      const model = v.model === "wide" || v.model === "slim" ? v.model : undefined;
      return art && model ? { ...base, slot: "skin", model, art } : null;
    }
    case "cape": {
      const art = str(v.art, ART.cape);
      return art ? { ...base, slot: "cape", art } : null;
    }
    default:
      return null;
  }
}

/** Tek etkinlik; geçersizse null. */
export function parseEvent(v: unknown): EventDef | null {
  if (!isObj(v)) return null;
  const id = str(v.id, EVENT_ID);
  const name = text(v.name);
  const from = str(v.from, DAY);
  const to = str(v.to, DAY);
  if (!id || !name || !from || !to || from > to) return null;
  if (v.quest === undefined) return { id, name, from, to };
  const q = v.quest;
  if (!isObj(q)) return null;
  const kind = QUESTS.find((k) => k === q.kind);
  const goal = int(q.goal, 1, 1_000_000);
  const reward = str(q.reward, ID);
  const qname = isObj(q.name) && typeof q.name.tr === "string" && typeof q.name.en === "string" && q.name.tr.length <= 120 && q.name.en.length <= 120 ? { tr: q.name.tr, en: q.name.en } : undefined;
  if (!kind || goal === undefined || !reward || !qname) return null;
  return { id, name, from, to, quest: { kind, goal, reward, name: qname } };
}

/** Ağdan gelen katalog: tanınmayan sürüm null, bozuk kalemler atlanır. */
export function parseCatalog(json: unknown): Catalog | null {
  if (!isObj(json) || json.v !== CATALOG_VERSION) return null;
  const items = (Array.isArray(json.items) ? json.items : []).map(parseItem).filter((c): c is CosmeticDef => c !== null);
  const events = (Array.isArray(json.events) ? json.events : []).map(parseEvent).filter((e): e is EventDef => e !== null);
  return { v: CATALOG_VERSION, items, events };
}

const BUILT_IN = { items: [...COSMETICS], events: [...EVENTS] };

/** `base` + `extra`: aynı kimlikte `extra` kazanır, sıra korunur, yeniler sona eklenir. */
function merge<T extends { id: string }>(base: T[], extra: T[]): T[] {
  const byId = new Map(extra.map((x) => [x.id, x]));
  const out = base.map((x) => byId.get(x.id) ?? x);
  const seen = new Set(base.map((x) => x.id));
  for (const x of extra) if (!seen.has(x.id)) out.push(x);
  return out;
}

/**
 * Uzak kataloğu gömülü olanın üstüne koyar: `COSMETICS` ve `EVENTS` yerinde değişir, böylece
 * `cosmeticById`, `activeEvents` gibi her yer yeni veriyi görür. Her çağrı gömülüden yeniden kurar.
 */
export function applyCatalog(cat: Pick<Catalog, "items" | "events"> | null): void {
  const items = merge(BUILT_IN.items, cat?.items ?? []);
  const events = merge(BUILT_IN.events, cat?.events ?? []);
  COSMETICS.splice(0, COSMETICS.length, ...items);
  EVENTS.splice(0, EVENTS.length, ...events);
}
