import { create } from "zustand";
import { api, type ProfileState, type ProfileView } from "../lib/api";

/** İlk açılış ekranı: profil oluşturma ya da başka bilgisayardaki hesaba bağlanma. */
export type WelcomeMode = "create" | "pair" | "link";

interface ProfileStore {
  state: ProfileState | null;
  welcome: WelcomeMode | null;
  /** İlk kullanım tanıtımı açık. */
  tour: boolean;
  /** Tanıtım kapanınca açılacak ilk açılış ekranı. */
  afterTour: WelcomeMode | null;
  /** `refresh`: sunucudan tazele (yoksa yalnız önbellek). */
  load: (refresh: boolean) => Promise<ProfileState>;
  /** Komutların döndürdüğü görünüm. */
  apply: (v: ProfileView) => void;
  openWelcome: (mode: WelcomeMode | null) => void;
  openTour: () => void;
  /** Tanıtımı kapatır (görüldü sayılır); sırada bekleyen ilk açılış ekranı varsa onu açar. */
  closeTour: () => void;
}

export const useProfile = create<ProfileStore>((set, get) => ({
  state: null,
  welcome: null,
  tour: false,
  afterTour: null,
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
  openTour: () => set({ tour: true }),
  closeTour: () => {
    api.tourSeen().catch(console.error);
    set((s) => ({ tour: false, afterTour: null, welcome: s.afterTour ?? s.welcome }));
  },
}));

/**
 * Açılışta: önce önbellek, sonra sunucu; profil yoksa ve ekran görülmediyse ilk açılış ekranı.
 * Cubby'yi ilk kez açan (hiç dünyası ve profili olmayan, ekranları görmemiş) önce tanıtımı görür;
 * güncelleyen eski kullanıcılar görmez.
 */
export async function bootProfile() {
  const { load, openWelcome } = useProfile.getState();
  const cached = await load(false);
  if (!cached.tourSeen && !cached.promptSeen && !cached.account) {
    const worlds = await api.listInstances().catch(() => []);
    if (worlds.length === 0) useProfile.setState({ tour: true });
    else api.tourSeen().catch(console.error);
  }
  const s = await load(true);
  if (!s.account && !s.promptSeen && !s.offline) {
    if (useProfile.getState().tour) useProfile.setState({ afterTour: "create" });
    else openWelcome("create");
  }
}
