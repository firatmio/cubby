/**
 * Cubby Kredisi (CC): ne kadar, nereden. Kazanç yalnız buradan ayarlanır; defter `credits.ts`'te.
 * CC yalnız kazanılır (satın alınmaz). Uygulama da bu dosyayı kullanır (görevlerin adları, tutarlar).
 */

import type { Lang } from "./i18n.js";

type T = Record<Lang, string>;

/** Kupa derecesi başına (Taş, Demir, Altın, Elmas, Netherite). */
export const TIER_CC = [10, 25, 50, 100, 200] as const;
/** Özel rozet başına (bir kez). */
export const SPECIAL_CC = 100;
/** Arkadaşla oynama: bu kadar doğrulanmış etkin dakikada 1 CC, günde en çok `PLAY_DAY_CAP`. */
export const PLAY_MINUTES_PER_CC = 10;
export const PLAY_DAY_CAP = 30;

/** Gün ve hafta Türkiye saatiyle (UTC+3, yaz saati yok): günlük görev gece yarısı yenilenir. */
const OFFSET_MS = 3 * 60 * 60 * 1000;

/** `2026-12-10` biçiminde gün. */
export function dayOf(ms: number): string {
  return new Date(ms + OFFSET_MS).toISOString().slice(0, 10);
}

/** ISO hafta: `2026-W50`. */
export function weekOf(ms: number): string {
  const d = new Date(ms + OFFSET_MS);
  // Haftanın Perşembesi hangi yıldaysa hafta o yılındır.
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const year = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Haftanın ilk günü (Pazartesi) ve son günü, `dayOf` biçiminde. */
export function weekDays(ms: number): [string, string] {
  const d = new Date(ms + OFFSET_MS);
  const day = (d.getUTCDay() + 6) % 7;
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  return [iso(monday), iso(monday + 6 * 86_400_000)];
}

/** Görevin ölçtüğü şey (hepsi arkadaşla, doğrulanmış etkin süreden). */
export type QuestKind =
  | "minutes" // toplam dakika
  | "partners" // farklı arkadaş
  | "days" // farklı gün
  | "hosted" // dünyanda ağırladığın farklı arkadaş
  | "tiers"; // atlanan kupa derecesi

export interface QuestDef {
  id: string;
  kind: QuestKind;
  goal: number;
  cc: number;
  name: T;
}

/** Günlük görev (her gün aynı). */
export const DAILY: QuestDef = {
  id: "daily",
  kind: "minutes",
  goal: 30,
  cc: 10,
  name: { tr: "Bugün bir arkadaşınla 30 dakika oyna", en: "Play with a friend for 30 minutes today" },
};

/** Haftalık görev havuzu: her hafta bunlardan `WEEKLY_COUNT` tanesi, herkese aynı. */
export const WEEKLY: QuestDef[] = [
  { id: "partners3", kind: "partners", goal: 3, cc: 40, name: { tr: "3 farklı arkadaşınla oyna", en: "Play with 3 different friends" } },
  { id: "hours2", kind: "minutes", goal: 120, cc: 30, name: { tr: "Arkadaşlarınla toplam 2 saat oyna", en: "Play with friends for 2 hours in total" } },
  { id: "host1", kind: "hosted", goal: 1, cc: 30, name: { tr: "Dünyanda bir arkadaşını ağırla", en: "Host a friend in your world" } },
  { id: "tier1", kind: "tiers", goal: 1, cc: 25, name: { tr: "Bir kupada derece atla", en: "Reach a new tier on a trophy" } },
  { id: "days3", kind: "days", goal: 3, cc: 35, name: { tr: "3 ayrı gün arkadaşınla oyna", en: "Play with a friend on 3 different days" } },
  { id: "host2", kind: "hosted", goal: 2, cc: 40, name: { tr: "Dünyanda 2 farklı arkadaşını ağırla", en: "Host 2 different friends in your world" } },
];
export const WEEKLY_COUNT = 3;

/** Haftanın görevleri: haftaya göre karıştırılmış havuzun ilk `WEEKLY_COUNT` tanesi (aynı türden ikisi olmaz). */
export function weeklyQuests(week: string): QuestDef[] {
  let seed = 0;
  for (const c of week) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rand = () => {
    seed = (seed * 1_103_515_245 + 12_345) >>> 0;
    return seed / 2 ** 32;
  };
  const pool = [...WEEKLY];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out: QuestDef[] = [];
  for (const q of pool) {
    if (out.length === WEEKLY_COUNT) break;
    if (!out.some((o) => o.kind === q.kind)) out.push(q);
  }
  return out;
}

/**
 * Etkinlikler: süreli satışlar (eşyanın `sale` alanı) ve isteğe bağlı bir görev. Görev etkinlik
 * süresince (Türkiye saatiyle `from`…`to`, iki uç dahil) arkadaşla oynanan süreden ölçülür; bitince
 * ödül eşya bedava verilir. Süre bitince ödül artık verilmez, kazananlarda kalır.
 */
export interface EventDef {
  id: string;
  name: T;
  from: string;
  to: string;
  quest?: { kind: QuestKind; goal: number; reward: string; name: T };
}

export const EVENTS: EventDef[] = [
  {
    id: "winter-2026",
    name: { tr: "Kış 2026", en: "Winter 2026" },
    from: "2026-12-15",
    to: "2027-01-15",
    quest: {
      kind: "minutes",
      goal: 300,
      reward: "cape.snow",
      name: { tr: "Etkinlik boyunca arkadaşlarınla 5 saat oyna", en: "Play with friends for 5 hours during the event" },
    },
  },
];

/** Şu an süren etkinlikler. */
export const activeEvents = (ms: number): EventDef[] => {
  const day = dayOf(ms);
  return EVENTS.filter((e) => day >= e.from && day <= e.to);
};
