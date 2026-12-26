import { useEffect } from "react";
import { Coins } from "lucide-react";
import { useLang, useT } from "../i18n";
import { creditLabel } from "../lib/credits";
import { useAppStore } from "../store/appStore";
import { useCredits } from "../store/creditsStore";
import { useEmblems } from "../store/emblemsStore";
import { useFriends } from "../store/friendsStore";
import { TIERS, TROPHIES } from "../../web/lib/emblems-data";
import { trophyArt } from "../../web/lib/emblems";
import { Toast } from "../ui/Toast";
import styles from "./AchievementToast.module.css";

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

  const key = up && trophy ? `${up.trophy}-${up.tier}-${queue.length}` : cc ? `cc-${cc.id}` : null;

  return (
    <Toast
      id={key}
      icon={
        up && trophy ? (
          <span className={styles.art} dangerouslySetInnerHTML={{ __html: trophyArt(trophy, up.tier) }} />
        ) : (
          <Coins size={18} aria-hidden className={styles.coin} />
        )
      }
      action={{ label: t.see, run: see }}
      closeLabel={t.dismiss}
      onClose={up ? next : ccNext}
    >
      {up && trophy
        ? t.toast(trophy.name[lang], TIERS[up.tier].name[lang])
        : cc && (cc.reason === "grant" ? tc.got(creditLabel(cc, lang)) : tc.toast(cc.amount, creditLabel(cc, lang)))}
    </Toast>
  );
}
