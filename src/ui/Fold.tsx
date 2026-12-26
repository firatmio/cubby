import type { ReactNode } from "react";
import { motion } from "motion/react";
import { useMotionRules } from "../lib/motion";
import styles from "./Fold.module.css";

/**
 * Yüksekliğiyle açılıp kapanan satır: altındaki içerik zıplamaz, kayar. `AnimatePresence` içinde `key`
 * ile durur. `gap`: kabın satır arası (px); kapanınca o da kapanır.
 */
export function Fold({ gap = 0, className, children }: { gap?: number; className?: string; children: ReactNode }) {
  const m = useMotionRules();
  const shut = { height: 0, opacity: 0, ...(gap ? { marginBottom: -gap } : {}) };
  return (
    <motion.div
      className={[styles.fold, className].filter(Boolean).join(" ")}
      initial={shut}
      animate={{ height: "auto", opacity: 1, ...(gap ? { marginBottom: 0 } : {}) }}
      exit={shut}
      transition={m.fold}
    >
      {children}
    </motion.div>
  );
}
