import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useLang, useT } from "../i18n";
import { spring } from "../lib/motion";
import { useAppStore } from "../store/appStore";
import { useEmblems } from "../store/emblemsStore";
import { useFriends } from "../store/friendsStore";
import { TIERS, TROPHIES } from "../../web/lib/emblems-data";
import { trophyArt } from "../../web/lib/emblems";
import styles from "./AchievementToast.module.css";
import toast from "./Update.module.css";

/** Kupa derece atlayınca üstte kısa bildirim; birden çoksa sırayla, arkadaş bildiriminden sonra. */
export function AchievementToast() {
  const t = useT().achievements;
  const lang = useLang((s) => s.lang);
  const queue = useEmblems((s) => s.queue);
  const next = useEmblems((s) => s.next);
  const setPage = useAppStore((s) => s.setPage);
  // Arkadaş bildirimi aynı yerde: o kapanınca sıra gelir.
  const busy = useFriends((s) => !!s.toast);
  const up = busy ? undefined : queue[0];
  const trophy = up && TROPHIES.find((x) => x.id === up.trophy);

  useEffect(() => {
    if (!up) return;
    const timer = setTimeout(next, 7000);
    return () => clearTimeout(timer);
  }, [up, next]);

  return (
    <AnimatePresence mode="wait">
      {up && trophy && (
        <motion.div
          key={`${up.trophy}-${up.tier}-${queue.length}`}
          className={toast.toast}
          role="status"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={spring}
        >
          <span className={styles.art} dangerouslySetInnerHTML={{ __html: trophyArt(trophy, up.tier) }} />
          <span className={styles.text}>{t.toast(trophy.name[lang], TIERS[up.tier].name[lang])}</span>
          <button
            type="button"
            className={toast.toastLink}
            onClick={() => {
              useEmblems.setState({ queue: [] });
              setPage("achievements");
            }}
          >
            {t.see}
          </button>
          <button type="button" className={toast.toastClose} aria-label={t.dismiss} onClick={next}>
            <X size={14} aria-hidden />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
