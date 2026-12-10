import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { useMotionLevel, watchFrames } from "../lib/perf";
import { useAppStore, type Page } from "../store/appStore";
import { useSidebar } from "../store/sidebarStore";
import styles from "./Pages.module.css";

export const PAGES: Page[] = ["play", "discover", "friends", "achievements", "store", "settings", "profile"];

/** Yeni sayfa hafifçe yükselerek belirir. */
const ENTER = { type: "spring", stiffness: 380, damping: 34 } as const;

/**
 * Kenar çubuğunun sayfaları. Hepsi bir kez açıldıktan sonra monte kalır: geçişte yeniden yükleme
 * olmaz, kaydırma ve arama yerinde kalır. Görünmeyen sayfa çizilmez (visibility).
 */
export function Pages(props: Record<Page, ReactNode>) {
  const page = useAppStore((s) => s.page);
  const setPage = useAppStore((s) => s.setPage);
  const level = useMotionLevel();
  // Hiç açılmamış sayfa monte edilmez (Ayarlar ve Arkadaşlar açılışı yavaşlatmasın).
  const [seen, setSeen] = useState<Set<Page>>(() => new Set([page]));

  useEffect(() => {
    setSeen((s) => (s.has(page) ? s : new Set(s).add(page)));
    if (level !== "off") watchFrames(400);
  }, [page, level]);

  // Ctrl+1..7 ve farenin geri tuşu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.shiftKey) return;
      // Ctrl+B: kenar çubuğunu daralt/genişlet.
      if (e.key.toLowerCase() === "b") {
        useSidebar.getState().toggle();
        e.preventDefault();
        return;
      }
      const p = PAGES[Number(e.key) - 1];
      if (!p) return;
      setPage(p);
      e.preventDefault();
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) setPage("play");
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mouseup", onMouse);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mouseup", onMouse);
    };
  }, [setPage]);

  const still = level === "off";
  return (
    <div className={styles.root}>
      {PAGES.filter((p) => seen.has(p)).map((p) => {
        const active = p === page;
        return (
          <motion.section
            key={p}
            className={styles.page}
            inert={!active}
            aria-hidden={!active}
            data-hidden={!active || undefined}
            initial={false}
            animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: still ? 0 : 10 }}
            transition={active ? (still ? { duration: 0.15 } : ENTER) : { duration: 0 }}
          >
            {props[p]}
          </motion.section>
        );
      })}
    </div>
  );
}
