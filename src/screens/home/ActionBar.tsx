import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import type { LucideIcon } from "lucide-react";
import type { Instance, JoinedView } from "../../lib/api";
import { useMotionRules } from "../../lib/motion";
import { useAppStore } from "../../store/appStore";
import { Button } from "../../ui/Button";
import { ToolButton } from "../../ui/ToolButton";
import { useAutoWidth } from "../../ui/useAutoWidth";
import { JoinedActions } from "../join/JoinedHome";
import { MainButton, type MainAction } from "./MainButton";
import { NoticeBar } from "./NoticeBar";
import { OwnActions } from "./OwnActions";
import type { GameNotice } from "./useGameNotice";
import styles from "./ActionBar.module.css";

type Extra = { icon: LucideIcon; label: string; loading?: boolean; disabled?: boolean; run: () => void };
type Tool = { id: string; icon: LucideIcon; label: string; disabled?: boolean; run: () => void };

/** Seçili dünyanın eylemleri: ne yazacağı ve ne yapacağı. Çizen `ActionBar`. */
export type WorldActions = {
  world: string;
  kind: "own" | "joined";
  notice: GameNotice | null;
  main: MainAction;
  /** Ana düğmenin üstündeki ve altındaki ek düğme. */
  above?: Extra | false;
  below?: Extra | false;
  /** Başlık satırındaki dünya araçları. */
  tools: Tool[];
};

/** Eylemleri hesaplayan parçanın sonucu buraya verilir (`useLayoutEffect`, her çizimde). */
export type Publish = (actions: WorldActions) => void;

/**
 * Sağ alt: ana düğme (Başlat/Durdur/Oyna) ve varsa ek düğmeler. Dünya değişince bu parça yerinde
 * kalır, yalnız içi değişir. Dünyaya bağlı durum (seçilen başlatma yolu, hata, süren iş, pencereler)
 * `OwnActions` ve `JoinedActions`'tadır; onlar her dünyada baştan kurulur, durum ötekine sızmaz.
 * `toolbar`: dünya araçlarının taşındığı yer (Oyna'nın üstü).
 */
export function ActionBar({ own, joined, toolbar }: { own: Instance | null; joined: JoinedView | null; toolbar: HTMLElement | null }) {
  const [view, setView] = useState<WorldActions | null>(null);
  const bar = useAutoWidth<HTMLDivElement>();
  // Oyna öteki sayfalarda da kurulu durur; araçları yalnız kendi sayfasında görünür.
  const play = useAppStore((s) => s.page === "play" && !s.sheet);
  return (
    <div ref={bar} className={styles.bar}>
      {view && (
        <>
          <NoticeBar notice={view.notice} />
          <ExtraButton at="above" action={view.above} />
          <MainButton world={view.world} action={view.main} />
          <ExtraButton at="below" action={view.below} />
          {toolbar &&
            createPortal(<AnimatePresence>{play && <Tools key="tools" kind={view.kind} tools={view.tools} />}</AnimatePresence>, toolbar)}
        </>
      )}
      {own ? (
        <OwnActions key={own.id} instance={own} publish={setView} />
      ) : (
        joined && <JoinedActions key={joined.world.id} view={joined} publish={setView} />
      )}
    </div>
  );
}

function ExtraButton({ at, action }: { at: "above" | "below"; action: Extra | false | undefined }) {
  return (
    <AnimatePresence initial={false}>
      {action && (
        <Fold key={at} at={at}>
          <Button
            icon={action.icon}
            loading={action.loading}
            disabled={action.disabled}
            className={styles.extraButton}
            onClick={action.run}
          >
            {action.label}
          </Button>
        </Fold>
      )}
    </AnimatePresence>
  );
}

function Fold({ at, children }: { at: "above" | "below"; children: ReactNode }) {
  const m = useMotionRules();
  const here = useIsPresent();
  return (
    <motion.div
      className={styles.extra}
      data-at={at}
      data-out={!here || undefined}
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={m.fold}
    >
      <div>{children}</div>
    </motion.div>
  );
}

/** Başlık satırındaki kapsül. Kendi dünyan ile arkadaşınınki arasında geçerken araçları değişir. */
function Tools({ kind, tools }: Pick<WorldActions, "kind" | "tools">) {
  const m = useMotionRules();
  const ref = useAutoWidth<HTMLDivElement>();
  return (
    <motion.div ref={ref} className={styles.tools} {...m.seat(0, 0.6)}>
      <AnimatePresence initial={false}>
        <ToolGroup key={kind} tools={tools} />
      </AnimatePresence>
    </motion.div>
  );
}

function ToolGroup({ tools }: { tools: Tool[] }) {
  const m = useMotionRules();
  const here = useIsPresent();
  return (
    <motion.div className={styles.toolGroup} data-out={!here || undefined} {...m.swap(0, 0.4)}>
      {tools.map((t) => (
        <ToolButton key={t.id} icon={t.icon} disabled={t.disabled || !here} onClick={t.run}>
          {t.label}
        </ToolButton>
      ))}
    </motion.div>
  );
}
