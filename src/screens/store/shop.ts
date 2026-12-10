import type { Lang } from "../../i18n";
import type { CosmeticDef } from "../../../web/lib/cosmetics-data";
import { meets, onSale } from "../../../web/lib/cosmetics";
import { EVENTS, activeEvents } from "../../../web/lib/credits-data";
import type { EmblemState } from "../../../web/lib/emblems";
import { SPECIALS, TIERS, TROPHIES } from "../../../web/lib/emblems-data";

/** Sunucunun `[kod] metin` hatasından metin. */
export const errText = (e: string) => e.replace(/^\[[A-Za-z_]+\]\s*/, "");

/** Karşılanmamış koşulun metni (karşılanıyorsa null). */
export function requirementText(
  c: CosmeticDef,
  state: EmblemState,
  lang: Lang,
  t: { needSpecial: (n: string) => string; needTier: (tr: string, tier: string) => string },
): string | null {
  if (!c.requires || meets(c.requires, state)) return null;
  if ("special" in c.requires) {
    const id = c.requires.special;
    return t.needSpecial(SPECIALS.find((s) => s.id === id)?.name[lang] ?? id);
  }
  const { trophy, tier } = c.requires;
  return t.needTier(TROPHIES.find((x) => x.id === trophy)?.name[lang] ?? trophy, TIERS[tier].name[lang]);
}

/** Yalnız etkinlik göreviyle gelen eşya (satılmaz). */
export const isReward = (c: CosmeticDef) => c.price === 0 && !!c.event;

/**
 * Mağazada görünür mü: sahip olunanlar her zaman; etkinlik ödülü etkinlik sürerken; süreli satış
 * süresi içinde; rozetle gelen bedava eşyalar yalnız sahibine.
 */
export function visibleInStore(c: CosmeticDef, owned: Set<string>, now: number): boolean {
  if (owned.has(c.id)) return true;
  if (isReward(c)) return activeEvents(now).some((e) => e.id === c.event);
  if (!onSale(c, now)) return false;
  return c.price > 0;
}

export const eventOf = (id: string | undefined) => EVENTS.find((e) => e.id === id);

/** Etkinliğin bitmesine kalan gün (son gün 1). */
export function daysLeft(to: string, now: number): number {
  const end = Date.parse(`${to}T23:59:59+03:00`);
  return Math.max(1, Math.ceil((end - now) / 86_400_000));
}

/** `2027-01-15` → yerel kısa tarih. */
export const shortDate = (day: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", timeZone: "Europe/Istanbul" }).format(
    new Date(`${day}T12:00:00+03:00`),
  );
