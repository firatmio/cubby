import { create } from "zustand";
import { api, type EmblemsView } from "../lib/api";
import { TIERS, TROPHIES } from "../../web/lib/emblems-data";
import { tierOf } from "../../web/lib/emblems";

/** Bir kupanın yeni derecesi (bildirim için). */
export interface TierUp {
  trophy: string;
  tier: number;
}

/** Önceki ve yeni değerlere göre derecesi artan kupalar (küçükten büyüğe). */
export function tierUps(before: Record<string, number>, after: Record<string, number>): TierUp[] {
  const out: TierUp[] = [];
  for (const t of TROPHIES) {
    const a = tierOf(t, before[t.id] ?? 0);
    const b = tierOf(t, after[t.id] ?? 0);
    // Birden çok derece atlandıysa yalnız ulaşılan derece duyurulur.
    if (b > a) out.push({ trophy: t.id, tier: Math.min(b, TIERS.length - 1) });
  }
  return out;
}

interface EmblemsStore {
  /** `undefined` henüz yüklenmedi, `null` hesap yok. */
  view: EmblemsView | null | undefined;
  error: boolean;
  load: () => Promise<void>;
  setView: (v: EmblemsView) => void;
  /** Vitrin: önce yerelde, sonra sunucuda; olmazsa geri alınır. */
  setShelf: (keys: string[]) => Promise<boolean>;
  /** Sırayla gösterilecek derece bildirimleri. */
  queue: TierUp[];
  push: (ups: TierUp[]) => void;
  next: () => void;
}

export const useEmblems = create<EmblemsStore>((set, get) => ({
  view: undefined,
  error: false,
  load: async () => {
    try {
      set({ view: await api.emblemsGet(), error: false });
    } catch (e) {
      console.error(e);
      set({ error: true });
    }
  },
  setView: (view) => set({ view, error: false }),
  setShelf: async (keys) => {
    const prev = get().view;
    if (!prev) return false;
    set({ view: { ...prev, shelf: keys } });
    try {
      const shelf = await api.emblemsSetShelf(keys);
      const cur = get().view;
      if (cur) set({ view: { ...cur, shelf } });
      return true;
    } catch (e) {
      console.error(e);
      set({ view: prev });
      return false;
    }
  },
  queue: [],
  push: (ups) => set((s) => ({ queue: [...s.queue, ...ups] })),
  next: () => set((s) => ({ queue: s.queue.slice(1) })),
}));
