import { create } from "zustand";

const KEY = "cubby.sidebar";

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "mini";
  } catch {
    return false;
  }
}

/** Genişlik `:root[data-sidebar]` üzerinden (`--sidebar-w`); ana alan ve başlık çubuğu da onu izler. */
function apply(mini: boolean) {
  document.documentElement.dataset.sidebar = mini ? "mini" : "full";
}

type SidebarStore = {
  /** Dar kenar çubuğu: yalnız simgeler, adlar üzerine gelince. */
  mini: boolean;
  toggle: () => void;
};

/** Kenar çubuğunun açık/dar durumu; kullanıcının seçimi hatırlanır. */
export const useSidebar = create<SidebarStore>((set, get) => {
  const mini = read();
  apply(mini);
  return {
    mini,
    toggle: () => {
      const next = !get().mini;
      try {
        localStorage.setItem(KEY, next ? "mini" : "full");
      } catch {
        // Kaydedilemezse yalnız bu oturum için geçerli.
      }
      apply(next);
      set({ mini: next });
    },
  };
});
