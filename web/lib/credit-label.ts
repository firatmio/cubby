/** Defter satırının okunur adı; uygulama bildiriminde ve Discord botunda aynı. */

import { cosmeticById } from "./cosmetics-data.js";
import { DAILY, PLAY_MINUTES_PER_CC, WEEKLY } from "./credits-data.js";
import { SPECIALS, TIERS, TROPHIES } from "./emblems-data.js";
import type { Lang } from "./i18n.js";

/** "Madenci · Elmas", "Kurucu", görevin ya da eşyanın adı. */
export function creditLabel(row: { reason: string; ref: string }, lang: Lang): string {
  if (row.reason === "tier") {
    const [id, n] = row.ref.split(":");
    const tr = TROPHIES.find((x) => x.id === id);
    const tier = TIERS[Number(n)];
    if (tr && tier) return `${tr.name[lang]} · ${tier.name[lang]}`;
  }
  if (row.reason === "special") {
    const sp = SPECIALS.find((x) => x.id === row.ref);
    if (sp) return sp.name[lang];
  }
  if (row.reason === "quest") {
    const q = questDef(row.ref.split(":").pop() ?? "");
    if (q) return q.name[lang];
  }
  if (row.reason === "grant" || row.reason === "buy") {
    const c = cosmeticById(row.ref);
    if (c) return c.name[lang];
  }
  if (row.reason === "play") return lang === "tr" ? `Arkadaşla oynama (${PLAY_MINUTES_PER_CC} dakikada 1 CC)` : `Playing with friends (1 CC per ${PLAY_MINUTES_PER_CC} minutes)`;
  return row.ref;
}

export const questDef = (id: string) => [DAILY, ...WEEKLY].find((x) => x.id === id);
