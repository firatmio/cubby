import type { ReactNode } from "react";
import { motion } from "motion/react";
import { useMotionRules } from "../lib/motion";

/**
 * Yüksekliğiyle açılıp kapanan satır: altındaki içerik zıplamaz, kayar. `AnimatePresence` içinde `key`
 * ile durur. `gap`: kabın satır arası (px); kapanınca o da kapanır.
 */
export function Fold({ gap = 0, className, children }: { gap?: number; className?: string; children: ReactNode }) {
  const m = useMotionRules();
  const shut = { height: 0, opacity: 0, marginBottom: -gap };
  return (
    <motion.div
      className={className}
      style={{ overflow: "hidden", flexShrink: 0 }}
      initial={shut}
      animate={{ height: "auto", opacity: 1, marginBottom: 0 }}
      exit={shut}
      transition={m.fold}
    >
      {children}
    </motion.div>
  );
}
