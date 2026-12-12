import { create } from "zustand";
import { api } from "../lib/api";
import { artUrl } from "../lib/cosmeticArt";
import { applyCatalog, parseCatalog } from "../../web/lib/catalog";
import { COSMETICS } from "../../web/lib/cosmetics-data";

/**
 * Mağaza kataloğu: gömülü kozmetik ve etkinliklerin üstüne siteden indirilen katalog (`catalog.rs`)
 * konur. Veri `COSMETICS` ve `EVENTS` dizilerinde yerinde değişir; listeyi gösteren yerler
 * `version`'a abone olup yeniden çizilir.
 */
interface CatalogStore {
  version: number;
  bump: () => void;
}

export const useCatalog = create<CatalogStore>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));

/** Elle çizilmiş çerçevenin sitedeki yolu (`/frames/x.svg`) uygulamadaki adrese çevrilir. */
function resolveFrameArt() {
  COSMETICS.forEach((c, i) => {
    if (c.slot !== "frame" || !c.art?.startsWith("/")) return;
    const url = artUrl(c.art);
    const { art: _, ...rest } = c;
    COSMETICS[i] = url ? { ...c, art: url } : rest;
  });
}

/** Son indirilen kataloğu yükler (yoksa yalnız gömülü olan); açılışta ve katalog değişince. */
export async function loadCatalog(): Promise<void> {
  const json = await api.catalogGet().catch(() => null);
  applyCatalog(json ? parseCatalog(json) : null);
  resolveFrameArt();
  useCatalog.getState().bump();
}
