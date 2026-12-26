import { motion } from "motion/react";
import { useMotionRules } from "../lib/motion";
import styles from "./BlockMark.module.css";

/**
 * Logodaki C, iş sürerken: yeşil blok ağzında bekler, `seated` olunca yerine oturur. Sade ve kapalıda
 * blok gidip gelmez, yavaşça sönüp parlar.
 */
export function BlockMark({ seated }: { seated: boolean }) {
  const m = useMotionRules();
  // Bloğun yeri `x` ile verilir (öznitelik değil): Motion ikisini karıştırır. Yuvası 66.
  const wait = m.level === "full" ? { x: [92, 81, 92], opacity: 1 } : { x: 86, opacity: [1, 0.4, 1] };
  const loop = { duration: 1.4, repeat: Infinity, ease: "easeInOut" } as const;
  const waiting = m.level === "full" ? { x: loop, opacity: { duration: 0.2 } } : { x: { duration: 0 }, opacity: loop };
  return (
    <svg viewBox="20.5 20.5 59 59" className={styles.mark} aria-hidden>
      <motion.path
        d="M72 28H44A16 16 0 0 0 28 44V56A16 16 0 0 0 44 72H72"
        fill="none"
        stroke="currentColor"
        strokeWidth={15}
        strokeLinecap="round"
        animate={{ x: seated && m.springy ? [0, -4, 0] : 0 }}
        transition={{ duration: 0.3, delay: 0.08 }}
      />
      <motion.rect
        y="43"
        width="14"
        height="14"
        rx="5"
        className={styles.block}
        initial={{ x: 106, opacity: 0 }}
        animate={seated ? { x: 66, opacity: 1 } : wait}
        transition={seated ? { ...m.spring(0.22, 0.4), opacity: { duration: 0.12 } } : waiting}
      />
    </svg>
  );
}
