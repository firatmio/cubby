import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "motion/react";
import { create } from "zustand";
import { Section } from "../../ui/Section";
import styles from "./WorldPage.module.css";

/** Dünya sayfasının içerik yuvası: sayfa açıkken bölümler (Oyuncular, Dünya ayarları…) buraya çizilir. */
export const useWorldSlot = create<{ el: HTMLElement | null; setEl: (el: HTMLElement | null) => void }>((set) => ({
  el: null,
  setEl: (el) => set({ el }),
}));

/**
 * Dünya sayfasının bir bölümü. Bölümün kendi durumu (yükleme, form) bileşeninde kalır; açıkken
 * içeriği sayfanın yuvasına taşınır. Başlık, menü ve kapatma sayfanındır. Sayfayla birlikte açılan
 * bölüm ayrıca oynamaz, sayfa zaten oturur. `ready` olana kadar yeri boş durur; gelince oturur.
 */
export function WorldSection({ open, ready = true, children }: { open: boolean; ready?: boolean; children: ReactNode }) {
  const slot = useWorldSlot((s) => s.el);
  if (!slot) return null;
  return createPortal(
    <AnimatePresence initial={false}>
      {open && ready && (
        <Section key="section" className={styles.section}>
          {children}
        </Section>
      )}
    </AnimatePresence>,
    slot,
  );
}
