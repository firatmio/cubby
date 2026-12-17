import { create } from "zustand";

/**
 * Başlık satırındaki dünya araçları yuvası: başlık çubuğu yuvayı kaydeder, Oyna'nın eylem çubuğu
 * araçlarını oraya taşır (`createPortal`).
 */
export const useToolbarSlot = create<{ el: HTMLElement | null; set: (el: HTMLElement | null) => void }>((set) => ({
  el: null,
  set: (el) => set({ el }),
}));
