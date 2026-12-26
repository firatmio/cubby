import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Loader2, type LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { useMotionRules } from "../lib/motion";
import menu from "./Menu.module.css";
import styles from "./SplitButton.module.css";

type Option<T extends string> = { id: T; label: string; icon: LucideIcon };

type Props<T extends string> = {
  options: Option<T>[];
  /** Ana butonun yaptığı (son seçilen). */
  value: T;
  /** Bir seçenek çalıştırıldı (ana buton ya da menüden); menüden seçilen yeni varsayılan olur. */
  onRun: (id: T) => void;
  loading?: boolean;
  className?: string;
};

/** Ana eylem + ▾ menü. Menü yukarı açılır; dışarı tıklayınca ya da Esc ile kapanır. */
export function SplitButton<T extends string>({ options, value, onRun, loading, className }: Props<T>) {
  const t = useT();
  const m = useMotionRules();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.id === value) ?? options[0];
  const Icon = loading ? Loader2 : current.icon;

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
    <div ref={ref} className={[styles.split, className].filter(Boolean).join(" ")} data-loading={loading || undefined}>
      <button type="button" className={styles.main} disabled={loading} onClick={() => onRun(current.id)}>
        <Icon size={20} aria-hidden className={loading ? styles.spin : undefined} />
        {current.label}
      </button>
      <button
        type="button"
        className={styles.more}
        disabled={loading}
        aria-label={t.common.moreOptions}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={m.turn} className={styles.chevron}>
          <ChevronDown size={18} aria-hidden />
        </motion.span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            className={[menu.surface, styles.menu].join(" ")}
            role="menu"
            {...m.menu(true)}
          >
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="menuitem"
                className={menu.option}
                onClick={() => {
                  setOpen(false);
                  onRun(o.id);
                }}
              >
                <o.icon size={16} aria-hidden />
                <span>{o.label}</span>
                {o.id === value && <Check size={16} aria-hidden className={styles.check} />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
