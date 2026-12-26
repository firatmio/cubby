import { Suspense, useDeferredValue, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { useMotionRules } from "../lib/motion";
import { PageShown } from "../lib/pageShown";
import { watchFrames } from "../lib/perf";
import { useAppStore, type Page } from "../store/appStore";
import { useSidebar } from "../store/sidebarStore";
import styles from "./Pages.module.css";

export const PAGES: Page[] = ["play", "discover", "friends", "achievements", "store", "settings", "profile"];

/** Sayfanın kodu gelip ilk kez çizilince haber verir (`Suspense` beklerken çalışmaz). */
function Ready({ tell }: { tell: () => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(tell, []);
  return null;
}

/**
 * Kenar çubuğunun sayfaları. Hepsi bir kez açıldıktan sonra monte kalır: geçişte yeniden yükleme
 * olmaz, kaydırma ve arama yerinde kalır. Görünmeyen sayfa çizilmez (visibility). İçeriği daha
 * hazır olmayan sayfanın yerinde eskisi durur: arada boş ekran görünmez.
 */
export function Pages(props: Record<Page, ReactNode>) {
  const page = useAppStore((s) => s.page);
  const setPage = useAppStore((s) => s.setPage);
  const m = useMotionRules();
  // Hiç açılmamış sayfa monte edilmez (Ayarlar ve Arkadaşlar açılışı yavaşlatmasın).
  const [seen, setSeen] = useState<ReadonlySet<Page>>(() => new Set([page]));
  const [ready, setReady] = useState<ReadonlySet<Page>>(() => new Set());
  const [shown, setShown] = useState(page);
  // İlk kez açılan sayfa parça parça kurulur: kenar çubuğunun işareti bu sırada takılmaz.
  const next = useDeferredValue(page);
  if (!seen.has(next)) setSeen(new Set(seen).add(next));
  if (shown !== page && ready.has(page)) setShown(page);

  // Kare ölçümü yalnız daha önce açılmış sayfada: ilk açılışta kod ve veri de yüklenir, o kareler
  // ekran kartını göstermez ve oturumu boş yere sadeye düşürür.
  const measured = useRef(new Set<Page>());
  useEffect(() => {
    if (measured.current.has(shown)) watchFrames(400);
    else measured.current.add(shown);
  }, [shown]);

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
            variants={m.page}
            initial={false}
            animate={p === shown ? "show" : "hidden"}
          >
            <PageShown value={active || p === shown}>
              <Suspense fallback={null}>
                {props[p]}
                <Ready tell={() => setReady((s) => new Set(s).add(p))} />
              </Suspense>
            </PageShown>
          </motion.section>
        );
      })}
    </div>
  );
}
