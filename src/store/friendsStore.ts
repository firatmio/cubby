import { create } from "zustand";
import { api, type FriendsFresh, type FriendsView } from "../lib/api";

/** Panelde görülmüş davetler: rozet yalnız yenileri sayar. */
const SEEN_KEY = "friendsSeenInvites";

function loadSeen(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface FriendsStore {
  view: FriendsView | null;
  setView: (v: FriendsView) => void;
  /** `refresh`: sunucudan şimdi al. */
  load: (refresh: boolean) => Promise<FriendsView>;
  seenInvites: string[];
  /** Panel açıkken: şu anki davetler görüldü. */
  markInvitesSeen: () => void;
  /** Uygulama içi kısa bildirim (yeni istek, davet ya da açılan dünya). */
  toast: FriendsFresh | null;
  showToast: (f: FriendsFresh | null) => void;
}

export const useFriends = create<FriendsStore>((set, get) => ({
  view: null,
  setView: (view) => set({ view }),
  load: async (refresh) => {
    const view = await api.friendsView(refresh);
    set({ view });
    return view;
  },
  seenInvites: loadSeen(),
  markInvitesSeen: () => {
    const ids = get().view?.invites.map((i) => i.id) ?? [];
    // Yalnız listede olanlar tutulur (kayıt büyümesin).
    const cur = get().seenInvites;
    if (ids.length === cur.length && ids.every((id) => cur.includes(id))) return;
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids));
    set({ seenInvites: ids });
  },
  toast: null,
  showToast: (toast) => set({ toast }),
}));

/** Başlık çubuğundaki rozet: gelen istekler + panelde görülmemiş davetler. */
export function useFriendsBadge(): number {
  return useFriends((s) => {
    const v = s.view;
    if (!v?.account) return 0;
    return v.incoming.length + v.invites.filter((i) => !s.seenInvites.includes(i.id)).length;
  });
}
