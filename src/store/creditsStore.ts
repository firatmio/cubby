import { create } from "zustand";
import { api, type CreditRow, type CreditsView, type Equipped } from "../lib/api";
import { useProfile } from "./profileStore";

interface CreditsStore {
  /** `undefined` henüz yüklenmedi, `null` hesap yok. */
  view: CreditsView | null | undefined;
  error: boolean;
  load: () => Promise<void>;
  setView: (v: CreditsView) => void;
  /** Hata kodu (`[poor] …` gibi) ya da null. */
  buy: (id: string) => Promise<string | null>;
  equip: (slot: keyof Equipped, id: string | null) => Promise<string | null>;
  /** Sırayla gösterilecek kazanç bildirimleri. */
  queue: CreditRow[];
  push: (rows: CreditRow[]) => void;
  next: () => void;
}

/** Giyilenler hesabın görünümüne de yazılır (kenar çubuğu, profil). */
function syncAccount(equipped: Equipped) {
  const p = useProfile.getState();
  const acc = p.state?.account;
  if (!acc || JSON.stringify(acc.equipped ?? {}) === JSON.stringify(equipped)) return;
  p.apply({ account: { ...acc, equipped }, devices: p.state!.devices, offline: p.state!.offline });
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useCredits = create<CreditsStore>((set) => ({
  view: undefined,
  error: false,
  load: async () => {
    try {
      const view = await api.creditsGet();
      set({ view, error: false });
      if (view) syncAccount(view.equipped);
    } catch (e) {
      console.error(e);
      set({ error: true });
    }
  },
  setView: (view) => {
    set({ view, error: false });
    syncAccount(view.equipped);
  },
  buy: async (id) => {
    try {
      const view = await api.cosmeticsBuy(id);
      set({ view });
      return null;
    } catch (e) {
      return message(e);
    }
  },
  equip: async (slot, id) => {
    try {
      const view = await api.cosmeticsEquip(slot, id);
      set({ view });
      syncAccount(view.equipped);
      return null;
    } catch (e) {
      return message(e);
    }
  },
  queue: [],
  push: (rows) => set((s) => ({ queue: [...s.queue, ...rows] })),
  next: () => set((s) => ({ queue: s.queue.slice(1) })),
}));
