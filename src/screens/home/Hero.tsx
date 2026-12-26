import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Sparkles, Zap } from "lucide-react";
import { api, type Instance } from "../../lib/api";
import { kindCaption, relativeTime } from "../../lib/format";
import { useMotionRules } from "../../lib/motion";
import { useAppStore, useServerLive } from "../../store/appStore";
import { statusLabel } from "../../ui/Badge";
import { Swap } from "../../ui/Swap";
import { busyWithPregen } from "../world/PerformanceSection";
import { useT } from "../../i18n";
import { usePlayStats } from "./usePlayStats";
import styles from "./Hero.module.css";

/**
 * Seçili dünyanın kimliği: tür, büyük isim, tek satır durum. Dünya değişince kademeli belirir.
 * `compact`: dünya sayfasının üst bandı (tür satırı yok, isim küçük).
 */
export function Hero({ instance, compact }: { instance: Instance; compact?: boolean }) {
  const { status, players } = useServerLive(instance.id);
  const stats = usePlayStats(instance.id, status);
  const pregen = useAppStore((s) => s.pregen[instance.id]);
  const health = useAppStore((s) => s.health[instance.id]);
  const openPerformance = useAppStore((s) => s.openWorldPerformance);
  const boost = useAppStore((s) => s.boost[instance.id]);
  const setBoost = useAppStore((s) => s.setBoost);
  const t = useT().home;
  const m = useMotionRules();
  const live = status === "running";
  const preparing = live && (pregen?.state === "running" || pregen?.state === "paused");
  const overloaded = live && !!health?.overloaded && !(pregen && busyWithPregen(pregen));
  // Hızlandırıcı açıldıktan sonraki ilk açılış çöktü: kapatıp yeniden dene.
  const suspect = status === "crashed" && !!boost?.suspect;
  const retryWithoutBoost = async () => {
    try {
      setBoost(instance.id, await api.boostSet(instance.id, false));
      await api.startServer(instance.id);
    } catch (e) {
      console.error(e);
    }
  };

  const detail =
    status === "running"
      ? players.length > 0
        ? t.playersOnline(players.length)
        : t.friendCanJoin
      : status === "crashed"
        ? t.crashDetails
        : status === "stopped" && stats?.lastPlayedAt
          ? t.lastPlayed(relativeTime(stats.lastPlayedAt))
          : null;

  return (
    <motion.div
      className={[styles.hero, compact && styles.compact].filter(Boolean).join(" ")}
      variants={m.swapGroup} initial="hidden" animate="show" exit="exit">
      {!compact && (
        <motion.p className={styles.caption} variants={m.swapItem}>
          {kindCaption(instance)}
        </motion.p>
      )}
      <motion.h1 className={styles.name} variants={m.swapItem}>
        {instance.name}
      </motion.h1>
      <motion.p className={[styles.status, styles[status]].join(" ")} variants={m.swapItem}>
        <Swap id={status}>{statusLabel(status)}</Swap>
        <Swap id={detail ?? ""} className={styles.detail}>
          {detail}
        </Swap>
        <AnimatePresence initial={false}>
          {preparing && (
            <motion.button key="pregen" type="button" className={styles.chip} onClick={openPerformance} {...m.seat(0, 0.5)}>
              <Sparkles size={13} aria-hidden />
              {(pregen.state === "paused" ? t.pregenPausedChip : t.pregenChip)(Math.floor(pregen.percent))}
            </motion.button>
          )}
          {suspect && (
            <motion.button
              key="boost"
              type="button"
              className={[styles.chip, styles.warn].join(" ")}
              onClick={retryWithoutBoost}
              {...m.seat(0, 0.5)}
            >
              <Zap size={13} aria-hidden />
              {t.boostSuspect}
            </motion.button>
          )}
          {overloaded && (
            <motion.button
              key="slow"
              type="button"
              className={[styles.chip, styles.warn].join(" ")}
              data-tip={t.overloadedTip(health.behindMs)}
              onClick={openPerformance}
              {...m.seat(0, 0.5)}
            >
              <AlertTriangle size={13} aria-hidden />
              {t.overloadedChip}
            </motion.button>
          )}
        </AnimatePresence>
      </motion.p>
    </motion.div>
  );
}
