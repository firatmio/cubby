import type { Lang } from "../i18n";
import type { CreditRow } from "./api";
import { DAILY, WEEKLY } from "../../web/lib/credits-data";
import { cosmeticById } from "../../web/lib/cosmetics-data";
import { SPECIALS, TIERS, TROPHIES } from "../../web/lib/emblems-data";

/** Defter satırının kısa adı (bildirim): "Madenci Elmas", "Kurucu", görevin adı. */
export function creditLabel(row: CreditRow, lang: Lang): string {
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
    const id = row.ref.split(":").pop();
    const q = [DAILY, ...WEEKLY].find((x) => x.id === id);
    if (q) return q.name[lang];
  }
  if (row.reason === "grant") {
    const c = cosmeticById(row.ref);
    if (c) return c.name[lang];
  }
  return row.ref;
}
