import { useLayoutEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useMotionRules } from "../lib/motion";
import styles from "./Section.module.css";

/**
 * Bir sayfada yerini başkasına bırakan bölüm. Giden göründüğü yerde söner, yenisi kaydırma alanının
 * başından yerine oturur. Kabı tek hücreli ızgaradır (`Sections` ya da dünya sayfasının yuvası),
 * `AnimatePresence` içinde `key` ile durur.
 */
export function Section({ className, children }: { className?: string; children: ReactNode }) {
  const m = useMotionRules();
  const here = useIsPresent();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const area = here ? null : el?.closest<HTMLElement>("[data-fade], [data-scroll]");
    if (!el || !area || !area.scrollTop) return;
    el.style.top = `${-area.scrollTop}px`;
    area.scrollTop = 0;
  }, [here]);
  return (
    <motion.div
      ref={ref}
      className={[styles.section, className].filter(Boolean).join(" ")}
      data-out={!here || undefined}
      aria-hidden={!here || undefined}
      {...m.swap(0, 0.7)}
    >
      {children}
    </motion.div>
  );
}

/** `id` değişince içerik bölüm olarak değişir. `null`: içerik daha gelmedi; gelince yerine oturur. */
export function Sections({ id, fill, children }: { id: string | null; fill?: boolean; children: ReactNode }) {
  return (
    <div className={styles.cell} data-fill={fill || undefined}>
      <AnimatePresence initial={false}>{id !== null && <Section key={id}>{children}</Section>}</AnimatePresence>
    </div>
  );
}
