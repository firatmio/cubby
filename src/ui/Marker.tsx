import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { useMotionRules } from "../lib/motion";

/** İşaretin kaplayacağı aralık (kabın içinde, px). */
export type Span = { from: number; to: number };

/**
 * Seçilinin yerini gösteren kayan işaret (hap sekmeler, kenar çubuğu). Gittiği yöndeki kenarı önden
 * gider, arkadaki yayla yetişir: işaret yolda esner, vardığında yerine oturur. Kabı konumlu olmalı.
 * `appear`: ilk çizimde belirsin (sayfa açılırken zaten seçili olan için gerekmez).
 */
export function Marker({ at, axis, className, appear }: { at: Span; axis: "x" | "y"; className: string; appear?: boolean }) {
  const m = useMotionRules();
  const last = useRef(at);
  const forward = at.from >= last.current.from;
  useEffect(() => {
    last.current = at;
  }, [at]);
  const [start, end] = axis === "x" ? (["left", "right"] as const) : (["top", "bottom"] as const);
  const place = { [start]: at.from, [end]: `calc(100% - ${at.to}px)` };
  const trail = m.trail(Math.abs(at.from - last.current.from));
  return (
    <motion.span
      className={className}
      initial={appear ? { ...place, opacity: 0 } : false}
      animate={{ ...place, opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ opacity: { duration: 0.12 }, [start]: forward ? trail : m.lead, [end]: forward ? m.lead : trail }}
      aria-hidden
    />
  );
}
