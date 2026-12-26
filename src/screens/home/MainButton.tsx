import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { Check, ChevronDown, Loader2, type LucideIcon } from "lucide-react";
import { useT } from "../../i18n";
import { useMotionRules } from "../../lib/motion";
import type { StartMode } from "../../lib/startMode";
import { BlockMark } from "../../ui/BlockMark";
import menuStyles from "../../ui/Menu.module.css";
import { Swap } from "../../ui/Swap";
import styles from "./MainButton.module.css";

export type MainAction = {
  /** Değişince simge ve yazı yerinde değişir. Yalnız yazısı değişen (yüzde) aynı kalır. */
  id: string;
  tone: "primary" | "secondary";
  icon: LucideIcon;
  label: string;
  run: () => void;
  /** İş sürüyor: basılamaz ama sönük değil. */
  busy?: boolean;
  disabled?: boolean;
  /** Dünya açılıyor: simge yerine C, bloğu ağzında bekler. */
  opening?: boolean;
  /** ▾ menüsü: öteki başlatma yolları. */
  menu?: { options: { id: StartMode; label: string; icon: LucideIcon }[]; value: StartMode; run: (id: StartMode) => void };
};

/** Dünya açılınca blok önce yerine oturur, düğme bu kadar sonra "Durdur" olur. */
const SEATED_MS = 620;

/** Açılışın son anı: "açılıyor"dan "durdur"a geçerken eski yazı, bloğu oturmuş olarak biraz daha durur. */
function useSeated(world: string, action: MainAction): MainAction & { seated?: boolean } {
  const key = `${world}:${action.id}`;
  const [last, setLast] = useState({ key, world, action, seated: null as MainAction | null });
  if (last.key !== key) {
    const opened = last.world === world && last.action.opening && action.id === "stop";
    setLast({ key, world, action, seated: opened ? last.action : null });
  }
  useEffect(() => {
    if (!last.seated) return;
    const timer = window.setTimeout(() => setLast((s) => ({ ...s, seated: null })), SEATED_MS);
    return () => window.clearTimeout(timer);
  }, [last.seated]);
  return last.seated && last.key === key ? { ...last.seated, busy: false, run: action.run, seated: true } : action;
}

/**
 * Oyna'nın ana düğmesi. Dünya ya da durum değişince yerinde kalır: zemini renk değiştirir, simgesi ve
 * yazısı yer değiştirir (genişliği `ActionBar` yumuşatır). Seçenekleri varsa ▾ menüsü yukarı açılır.
 */
export function MainButton({ world, action: given }: { world: string; action: MainAction }) {
  const action = useSeated(world, given);
  const m = useMotionRules();
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { menu, icon: Icon, busy, opening } = action;
  const off = !!busy || !!action.disabled;

  useEffect(() => setOpen(false), [world, action.id]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={styles.power}>
      <div
        className={styles.face}
        data-tone={action.tone}
        data-menu={menu ? "" : undefined}
        data-dim={opening ? undefined : busy ? "busy" : action.disabled ? "off" : undefined}
      >
        <button type="button" className={styles.main} disabled={off} aria-busy={busy || opening || undefined} onClick={action.run}>
          <span className={styles.content}>
            <Swap id={action.id} fit layer={styles.label}>
              {opening ? (
                <BlockMark seated={!!action.seated} />
              ) : busy ? (
                <Loader2 size={20} className={styles.spin} aria-hidden />
              ) : (
                <Icon size={20} aria-hidden />
              )}
              {action.label}
            </Swap>
          </span>
        </button>
        <AnimatePresence initial={false}>
          {menu && (
            <More key="more" open={open} disabled={off} label={t.common.moreOptions} onClick={() => setOpen((v) => !v)} />
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {open && menu && (
          <motion.div className={[menuStyles.surface, styles.menu].join(" ")} role="menu" {...m.menu(true)}>
            {menu.options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="menuitem"
                className={menuStyles.option}
                onClick={() => {
                  setOpen(false);
                  menu.run(o.id);
                }}
              >
                <o.icon size={16} aria-hidden />
                <span>{o.label}</span>
                {o.id === menu.value && <Check size={16} aria-hidden className={styles.check} />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function More({ open, disabled, label, onClick }: { open: boolean; disabled: boolean; label: string; onClick: () => void }) {
  const m = useMotionRules();
  const here = useIsPresent();
  return (
    <motion.button
      type="button"
      className={styles.more}
      data-out={!here || undefined}
      disabled={disabled || !here}
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={onClick}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.14 } }}
      exit={{ opacity: 0, transition: m.leave() }}
    >
      <motion.span animate={{ rotate: open ? 180 : 0 }} transition={m.turn} className={styles.chevron}>
        <ChevronDown size={18} aria-hidden />
      </motion.span>
    </motion.button>
  );
}
