import { create } from "zustand";
import { api, type ProfileState, type ProfileView } from "../lib/api";

/** İlk açılış ekranı: profil oluşturma ya da başka bilgisayardaki hesaba bağlanma. */
export type WelcomeMode = "create" | "pair" | "link";

interface ProfileStore {
  state: ProfileState | null;
  welcome: WelcomeMode | null;
  /** `refresh`: sunucudan tazele (yoksa yalnız önbellek). */
  load: (refresh: boolean) => Promise<ProfileState>;
  /** Komutların döndürdüğü görünüm. */
  apply: (v: ProfileView) => void;
  openWelcome: (mode: WelcomeMode | null) => void;
}

export const useProfile = create<ProfileStore>((set, get) => ({
  state: null,
  welcome: null,
  load: async (refresh) => {
    const s = await api.profileView(refresh);
    set({ state: s });
    return s;
  },
  apply: (v) => {
    const cur = get().state;
    if (cur) set({ state: { ...cur, ...v } });
  },
  openWelcome: (welcome) => set({ welcome }),
}));

/** Açılışta: önce önbellek, sonra sunucu; profil yoksa ve ekran görülmediyse ilk açılış ekranı. */
export async function bootProfile() {
  const { load, openWelcome } = useProfile.getState();
  await load(false);
  const s = await load(true);
  if (!s.account && !s.promptSeen && !s.offline) openWelcome("create");
}
