import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { create } from "zustand";
import { useMotionRules } from "../lib/motion";
import styles from "./Toast.module.css";

const useSlot = create<{ el: HTMLElement | null; setEl: (el: HTMLElement | null) => void }>((set) => ({
  el: null,
  setEl: (el) => set({ el }),
}));

/** Kısa bildirimlerin yeri; uygulamada bir tane. Aynı anda gelenler üst üste binmez, alt alta durur. */
export function ToastHost() {
  const setEl = useSlot((s) => s.setEl);
  return <div ref={setEl} className={styles.host} />;
}

/**
 * Üstteki kısa bildirim: yukarıdan inip yerine oturur, kapanınca aşağı söner. `id` değişince eskisi
 * gider, yenisi gelir; `null` = bildirim yok.
 */
export function Toast({
  id,
  icon,
  action,
  closeLabel,
  onClose,
  children,
}: {
  id: string | null;
  icon: ReactNode;
  action?: { label: string; run: () => void } | null;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const m = useMotionRules();
  const slot = useSlot((s) => s.el);
  if (!slot) return null;
  return createPortal(
    <AnimatePresence mode="wait">
      {id !== null && (
        <motion.div key={id} layout="position" className={styles.toast} role="status" {...m.toast} transition={m.base}>
          {icon}
          <span className={styles.text} data-tip-cut>
            {children}
          </span>
          {action && (
            <button type="button" className={styles.link} onClick={action.run}>
              {action.label}
            </button>
          )}
          <button type="button" className={styles.close} aria-label={closeLabel} onClick={onClose}>
            <X size={14} aria-hidden />
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    slot,
  );
}
