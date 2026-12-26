import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMotionRules } from "../../lib/motion";
import { useAppStore, useSelected, useSelectedJoined } from "../../store/appStore";
import { WorldPage } from "../world/WorldPage";
import { JoinedCards, JoinedHero } from "../join/JoinedHome";
import { ActionBar } from "./ActionBar";
import { EmptyHome } from "./EmptyHome";
import { Hero } from "./Hero";
import { InfoCards, InfoDock } from "./InfoCards";
import { useToolbarSlot } from "../../shell/toolbarSlot";
import styles from "./HomeScreen.module.css";

/** Oyna: seçili dünyanın kimliği (sol alt), bilgi kartları ve ana eylem (sağ alt). Dünyalar kenar çubuğunda. */
export function HomeScreen() {
  const instances = useAppStore((s) => s.instances);
  const joinedCount = useAppStore((s) => s.joined.length);
  const selected = useSelected();
  const joined = useSelectedJoined();
  const sheet = useAppStore((s) => s.sheet);
  const m = useMotionRules();
  // Dünya araçları (Oyuncular, Dünya ayarları…) başlık satırında; düğmeleri eylem çubuğu oraya taşır.
  const toolbar = useToolbarSlot((s) => s.el);

  // ↑/↓ ile dünyalar arasında gezin (kenar çubuğundaki sırayla) (panel açıkken ya da yazı yazarken değil).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useAppStore.getState();
      const typing = (e.target as HTMLElement).closest("input, textarea");
      if (st.sheet || typing || st.page !== "play" || document.querySelector('[aria-modal="true"]')) return;
      if (e.key === "ArrowDown") st.selectStep(1);
      if (e.key === "ArrowUp") st.selectStep(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const empty = (instances.length === 0 && joinedCount === 0) || (!selected && !joined);

  // Dünya araçlarından biri açıksa Oyna'nın yerinde dünyanın kendi sayfası; aralarında geçiş var.
  return (
    <AnimatePresence initial={false}>
      {empty ? (
        <motion.div key="empty" className={styles.layer} variants={m.screen} initial="hidden" animate="show" exit="exit">
          <EmptyHome />
        </motion.div>
      ) : sheet && selected ? (
        <WorldPage key={`page-${selected.id}`} instance={selected} />
      ) : (
        <motion.div
          key="home"
          className={styles.home}
          variants={m.screen}
          initial="hidden"
          animate="show"
          exit="exit"
        >
          <div className={styles.hero}>
            <AnimatePresence>
              {selected ? (
                <Hero key={selected.id} instance={selected} />
              ) : (
                joined && <JoinedHero key={joined.world.id} view={joined} />
              )}
            </AnimatePresence>
          </div>
          {/* Şerit ve düğme dünya değişince yerinde kalır; yalnız içleri değişir. */}
          <div className={styles.bottom}>
            <InfoDock kind={selected ? "own" : "joined"}>
              {selected ? <InfoCards instance={selected} /> : joined && <JoinedCards view={joined} />}
            </InfoDock>
            <ActionBar own={selected ?? null} joined={selected ? null : joined ?? null} toolbar={toolbar} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
