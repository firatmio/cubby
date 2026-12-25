import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { create } from "zustand";

export type MenuItem = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void | Promise<void>;
  /** Asıl eylem: simgesi vurgu renginde. */
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** Seçilince menü kapanmadan kısa süre bu yazı görünür ("Kopyalandı"). */
  done?: string;
};

export type Menu = {
  x: number;
  y: number;
  /** Menünün ait olduğu şey (satır açık menüsünü belli eder). */
  owner?: string;
  label: string;
  header?: { thumb: ReactNode; title: string; sub: string };
  /** Aralarına çizgi konan öbekler; boş öbek çizilmez. */
  groups: MenuItem[][];
  /** Yazı alanı menüsü: odak alanda kalır ki seçim bozulmasın. */
  keepFocus?: boolean;
};

type ContextMenuStore = {
  menu: Menu | null;
  open: (menu: Menu) => void;
  close: () => void;
};

export const useContextMenu = create<ContextMenuStore>((set) => ({
  menu: null,
  open: (menu) => set({ menu }),
  close: () => set({ menu: null }),
}));

const MARGIN = 8;
/** Menü imlecin hemen yanında başlar: tuş bırakılınca altındaki satır yanlışlıkla seçilmez. */
const GAP = 3;

/** Menünün sol üst köşesi: sağa sığmazsa sola açılır, aşağı sığmazsa yalnız gerektiği kadar yukarı kayar. */
export function placeMenu(at: { x: number; y: number }, size: { w: number; h: number }, view: { w: number; h: number }) {
  const right = at.x + GAP;
  const left = right + size.w + MARGIN <= view.w ? right : at.x - GAP - size.w;
  const top = Math.min(at.y, view.h - size.h - MARGIN);
  return { left: Math.max(MARGIN, left), top: Math.max(MARGIN, top) };
}
