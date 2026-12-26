import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMotionRules } from "../lib/motion";
import styles from "./Swap.module.css";

/**
 * Yerinde değişen içerik (yazı, simge): `id` değişince eskisi aşağı sönerken yenisi yukarıdan yerine
 * oturur. `order` yan yana birkaç parça değişirken sırası, `travel` yolun oranı.
 */
export function Swap({
  id,
  order = 0,
  travel = 0.5,
  className,
  layer,
  children,
}: {
  id: string;
  order?: number;
  travel?: number;
  className?: string;
  /** İçeriğin kendi sınıfı (hizalama, taşma). */
  layer?: string;
  children: ReactNode;
}) {
  const m = useMotionRules();
  return (
    <span className={[styles.stack, className].filter(Boolean).join(" ")}>
      <AnimatePresence initial={false}>
        <motion.span key={id} className={[styles.layer, layer].filter(Boolean).join(" ")} {...m.seat(order, travel)}>
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
