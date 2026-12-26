import { create } from "zustand";

const KEY = "cubby.sidebar";
const STYLE_KEY = "cubby.sidebarStyle";

/**
 * Kenar çubuğunun görünümü (Ayarlar > Görünüm).
 * - `shelf` (Raf): sayfalar üstte tek sıra simge, dünyalar büyük.
 * - `nook` (Yuva): hep tek satır seçili ve hafif kabarık.
 * - `line` (Çizgi): seçili sayfa ve dünya, kenarda ince çizgiyle.
 */
export type SidebarStyle = "shelf" | "nook" | "line";
export const SIDEBAR_STYLES: SidebarStyle[] = ["shelf", "nook", "line"];

/** Kayıtlı görünüm; yoksa ya da bozuksa Raf. */
export function styleFrom(v: string | null | undefined): SidebarStyle {
  return SIDEBAR_STYLES.find((s) => s === v) ?? "shelf";
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Kaydedilemezse yalnız bu oturum için geçerli.
  }
}

/** Genişlik `:root[data-sidebar]` üzerinden (`--sidebar-w`); ana alan, başlık çubuğu ve bildirimler de onu izler. */
function apply(mini: boolean) {
  if (typeof document !== "undefined") document.documentElement.dataset.sidebar = mini ? "mini" : "full";
}

type SidebarStore = {
  /** Dar kenar çubuğu: yalnız simgeler, adlar üzerine gelince. */
  mini: boolean;
  style: SidebarStyle;
  toggle: () => void;
  setStyle: (style: SidebarStyle) => void;
};

/** Kenar çubuğunun açık/dar durumu ve görünümü; kullanıcının seçimi hatırlanır. */
export const useSidebar = create<SidebarStore>((set, get) => {
  const mini = read(KEY) === "mini";
  apply(mini);
  return {
    mini,
    style: styleFrom(read(STYLE_KEY)),
    toggle: () => {
      const next = !get().mini;
      write(KEY, next ? "mini" : "full");
      apply(next);
      set({ mini: next });
    },
    setStyle: (style) => {
      write(STYLE_KEY, style);
      set({ style });
    },
  };
});
