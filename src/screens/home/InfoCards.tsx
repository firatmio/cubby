import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { Check, Clock, Copy, Send, Users, type LucideIcon } from "lucide-react";
import type { Instance } from "../../lib/api";
import { formatDuration, relativeTime } from "../../lib/format";
import { formatCode } from "../../lib/inviteCode";
import { useT } from "../../i18n";
import { useMotionRules } from "../../lib/motion";
import { useAppStore, useServerLive } from "../../store/appStore";
import { Swap } from "../../ui/Swap";
import { useAutoWidth } from "../../ui/useAutoWidth";
import { usePlayStats } from "./usePlayStats";
import styles from "./InfoCards.module.css";

type ItemProps = {
  icon: LucideIcon;
  label: string;
  /** Değişince yalnız bu yazı yer değiştirir; simge ve başlık durur. */
  value: string;
  /** Açıklama: üzerine gelince ipucu olarak görünür. */
  hint: string;
  /** Yapılacak bir iş varsa (ör. girmeye çalışan oyuncu) ipucu yerine değerin altında görünür. */
  alert?: boolean;
  /** Değer kod gibi tek tek okunacaksa. */
  mono?: boolean;
  onClick?: () => void;
  /** Sağda küçük bir eylem (kopyala). */
  extra?: ReactNode;
};

/** Dock'ta bir öğe: ikon, küçük başlık ve değer; açıklama ipucunda. Tıklanabilirse panel açar. */
export function InfoItem({ icon: Icon, label, value, hint, alert, mono, onClick, extra }: ItemProps) {
  const m = useMotionRules();
  const body = (
    <>
      <span className={styles.icon} aria-hidden>
        <Icon size={17} />
      </span>
      <span className={styles.text}>
        <span className={styles.label}>{label}</span>
        <Swap id={value} className={styles.value} layer={mono ? styles.mono : undefined} cut>
          {value}
        </Swap>
        <AnimatePresence initial={false}>
          {alert && (
            <motion.span
              key="alert"
              className={styles.alert}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={m.fold}
              data-tip-cut
            >
              {hint}
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </>
  );
  return (
    <motion.div className={styles.item} variants={m.swapItem}>
      {onClick ? (
        <button type="button" className={[styles.main, styles.action].join(" ")} data-tip={alert ? undefined : hint} onClick={onClick}>
          {body}
        </button>
      ) : (
        <div className={styles.main} data-tip={alert ? undefined : hint} tabIndex={0}>
          {body}
        </div>
      )}
      {extra}
    </motion.div>
  );
}

/**
 * Sol alttaki cam şerit: öğeler arasında ince ayraç. Dünya değişince yerinde kalır; `kind` değişince
 * (kendi dünyan ↔ arkadaşının dünyası) öğeleri değişir, genişliği uyar.
 */
export function InfoDock({ kind, children }: { kind: string; children: ReactNode }) {
  const m = useMotionRules();
  const ref = useAutoWidth<HTMLDivElement>();
  return (
    <motion.div ref={ref} className={styles.dock} {...m.seat()}>
      <AnimatePresence>
        <DockGroup key={kind}>{children}</DockGroup>
      </AnimatePresence>
    </motion.div>
  );
}

function DockGroup({ children }: { children: ReactNode }) {
  const m = useMotionRules();
  const here = useIsPresent();
  return (
    <motion.div className={styles.group} data-out={!here || undefined} variants={m.swapGroup} initial="hidden" animate="show" exit="exit">
      {children}
    </motion.div>
  );
}

/** Öğenin sağındaki küçük kopyalama düğmesi. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useT().common;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button type="button" className={styles.copy} aria-label={label} data-tip={copied ? t.copied : label} data-tip-live onClick={copy}>
      {copied ? <Check size={15} aria-hidden /> : <Copy size={14} aria-hidden />}
    </button>
  );
}

/** Seçili dünyanın oyuncuları, davet kodu ve son oynanma. */
export function InfoCards({ instance }: { instance: Instance }) {
  const { status, players, rejected } = useServerLive(instance.id);
  const stats = usePlayStats(instance.id, status);
  const openSheet = useAppStore((s) => s.openSheet);
  const running = status === "running";
  const tt = useT();
  const t = tt.home;
  const code = instance.shortInvite?.code ? formatCode(instance.shortInvite.code) : null;

  return (
    <>
      <InfoItem
        icon={Users}
        label={t.players}
        value={!running ? t.worldOff : players.length === 0 ? t.nobodyYet : players.join(", ")}
        hint={rejected.length > 0 ? t.triedToJoin(rejected[0]) : running ? t.inGame(players.length) : t.manageAccess}
        alert={rejected.length > 0}
        onClick={() => openSheet("players")}
      />
      <InfoItem
        icon={Send}
        label={t.invite}
        value={code ?? t.inviteNoCode}
        mono={!!code}
        hint={code ? t.inviteCardHint : t.inviteCardNoCode}
        onClick={() => openSheet("connection")}
        extra={code && <CopyButton text={code} label={t.copyCode} />}
      />
      <InfoItem
        icon={Clock}
        label={t.lastPlayedLabel}
        value={running ? t.now : !stats ? "" : stats.lastPlayedAt ? relativeTime(stats.lastPlayedAt) : t.neverPlayed}
        hint={running ? t.sessionOn : stats && stats.totalMs > 0 ? t.total(formatDuration(stats.totalMs)) : t.firstAdventure}
      />
    </>
  );
}
