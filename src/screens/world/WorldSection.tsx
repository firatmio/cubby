import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";

/** Dünya sayfasının içerik yuvası: sayfa açıkken bölümler (Oyuncular, Dünya ayarları…) buraya çizilir. */
export const useWorldSlot = create<{ el: HTMLElement | null; setEl: (el: HTMLElement | null) => void }>((set) => ({
  el: null,
  setEl: (el) => set({ el }),
}));

/**
 * Dünya sayfasının bir bölümü. Bölümün kendi durumu (yükleme, form) bileşeninde kalır; açıkken
 * içeriği sayfanın yuvasına taşınır. Başlık, menü ve kapatma sayfanındır.
 */
export function WorldSection({ open, children }: { open: boolean; children: ReactNode }) {
  const slot = useWorldSlot((s) => s.el);
  if (!open || !slot) return null;
  return createPortal(children, slot);
}
