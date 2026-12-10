import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Coins, X } from "lucide-react";
import { useLang, useT } from "../i18n";
import { creditLabel } from "../lib/credits";
import { spring } from "../lib/motion";
import { useAppStore } from "../store/appStore";
import { useCredits } from "../store/creditsStore";
import { useEmblems } from "../store/emblemsStore";
import { useFriends } from "../store/friendsStore";
import { TIERS, TROPHIES } from "../../web/lib/emblems-data";
import { trophyArt } from "../../web/lib/emblems";
import styles from "./AchievementToast.module.css";
import toast from "./Update.module.css";

/**
 * Kupa derece atlayınca ve CC kazanılınca üstte kısa bildirim; birden çoksa sırayla: önce
 * arkadaş bildirimi, sonra kupalar, sonra CC.
 */
export function AchievementToast() {
  const t = useT().achievements;
  const tc = useT().credits;
  const lang = useLang((s) => s.lang);
  const queue = useEmblems((s) => s.queue);
  const next = useEmblems((s) => s.next);
  const ccQueue = useCredits((s) => s.queue);
  const ccNext = useCredits((s) => s.next);
  const setPage = useAppStore((s) => s.setPage);
  // Arkadaş bildirimi aynı yerde: o kapanınca sıra gelir.
  const busy = useFriends((s) => !!s.toast);
  const up = busy ? undefined : queue[0];
  const trophy = up && TROPHIES.find((x) => x.id === up.trophy);
  const cc = busy || up ? undefined : ccQueue[0];

  useEffect(() => {
    if (!up) return;
    const timer = setTimeout(next, 7000);
    return () => clearTimeout(timer);
  }, [up, next]);

  useEffect(() => {
    if (!cc) return;
    const timer = setTimeout(ccNext, 6000);
    return () => clearTimeout(timer);
  }, [cc, ccNext]);

  const see = () => {
    useEmblems.setState({ queue: [] });
    useCredits.setState({ queue: [] });
    setPage("achievements");
  };

  const body =
    up && trophy ? (
      <>
        <span className={styles.art} dangerouslySetInnerHTML={{ __html: trophyArt(trophy, up.tier) }} />
        <span className={styles.text}>{t.toast(trophy.name[lang], TIERS[up.tier].name[lang])}</span>
      </>
    ) : cc ? (
      <>
        <Coins size={18} aria-hidden className={styles.coin} />
        <span className={styles.text}>
          {cc.reason === "grant" ? tc.got(creditLabel(cc, lang)) : tc.toast(cc.amount, creditLabel(cc, lang))}
        </span>
      </>
    ) : null;

  const key = up ? `${up.trophy}-${up.tier}-${queue.length}` : cc ? `cc-${cc.id}` : "none";

  return (
    <AnimatePresence mode="wait">
      {body && (
        <motion.div
          key={key}
          className={toast.toast}
          role="status"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={spring}
        >
          {body}
          <button type="button" className={toast.toastLink} onClick={see}>
            {t.see}
          </button>
          <button type="button" className={toast.toastClose} aria-label={t.dismiss} onClick={up ? next : ccNext}>
            <X size={14} aria-hidden />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
