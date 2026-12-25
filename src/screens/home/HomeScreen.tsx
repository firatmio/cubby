import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAppStore, useSelected, useSelectedJoined } from "../../store/appStore";
import { WorldPage } from "../world/WorldPage";
import { JoinedActions, JoinedCards, JoinedHero } from "../join/JoinedHome";
import { ActionBar } from "./ActionBar";
import { EmptyHome } from "./EmptyHome";
import { Hero } from "./Hero";
import { InfoCards } from "./InfoCards";
import { useToolbarSlot } from "../../shell/toolbarSlot";
import styles from "./HomeScreen.module.css";

/** Oyna: seçili dünyanın kimliği (sol alt), bilgi kartları ve ana eylem (sağ alt). Dünyalar kenar çubuğunda. */
export function HomeScreen() {
  const instances = useAppStore((s) => s.instances);
  const joinedCount = useAppStore((s) => s.joined.length);
  const selected = useSelected();
  const joined = useSelectedJoined();
  const sheet = useAppStore((s) => s.sheet);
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

  if ((instances.length === 0 && joinedCount === 0) || (!selected && !joined)) return <EmptyHome />;

  // Dünya araçlarından biri açıksa Oyna'nın yerinde dünyanın kendi sayfası; aralarında geçiş var.
  return (
    <AnimatePresence mode="wait" initial={false}>
      {sheet && selected ? (
        <WorldPage key={`page-${selected.id}`} instance={selected} />
      ) : (
        <motion.div
          key="home"
          className={styles.home}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
          transition={{ duration: 0.2 }}
        >
          <div className={styles.hero}>
            <AnimatePresence mode="wait">
              {selected ? (
                <Hero key={selected.id} instance={selected} />
              ) : (
                joined && <JoinedHero key={joined.world.id} view={joined} />
              )}
            </AnimatePresence>
          </div>
          <div className={styles.bottom}>
            <AnimatePresence mode="wait">
              {selected ? (
                <InfoCards key={selected.id} instance={selected} />
              ) : (
                joined && <JoinedCards key={joined.world.id} view={joined} />
              )}
            </AnimatePresence>
            {selected ? (
              <ActionBar key={`a-${selected.id}`} instance={selected} toolbar={toolbar} />
            ) : (
              joined && <JoinedActions key={`a-${joined.world.id}`} view={joined} toolbar={toolbar} />
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
