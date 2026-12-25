import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./Dialog.module.css";
import { useScrollFade } from "./useScrollFade";

type Props = {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  /** Esc ve karartmaya tıklama bunu çağırır; verilmezse (ör. "Kapanıyor") pencere böyle kapanmaz. */
  onClose?: () => void;
  /** Başlığın üstünde, pencerenin kenarlarına dayanan görsel. */
  cover?: ReactNode;
  /** Geniş pencere (ızgara içerik). */
  wide?: boolean;
};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Sayfa düzeninden etkilenmesin diye `body`'ye portal ile çizilir. Açılınca odak pencereye gelir,
 * Tab içeride döner, kapanınca odak eski yerine döner. Üst üste pencerede yalnız en üstteki dinler.
 */
export function Dialog({ title, children, actions, onClose, wide, cover }: Props) {
  const fade = useScrollFade();
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // İçerideki bir alan kendini odaklamadıysa pencerenin kendisi odak alır (Esc ve Tab çalışsın).
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true });
    const topmost = () => {
      const all = document.querySelectorAll('[aria-modal="true"]');
      return all[all.length - 1] === root.current;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!topmost()) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close.current?.();
      } else if (e.key === "Tab" && box.current) {
        const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (!items.length) return e.preventDefault();
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      ref={root}
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      // Yalnız karartmanın kendisine basılınca: pencerenin içinden dışarı sürüklenen seçim kapatmasın.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close.current?.();
      }}
    >
      <div ref={box} className={styles.dialog} data-wide={wide || undefined} tabIndex={-1}>
        {cover && <div className={styles.cover}>{cover}</div>}
        <h2 className={styles.title}>{title}</h2>
        {/* Başlık ve düğmeler sabit; uzun içerik (mod listesi, notlar) aradaki gövdede kayar. */}
        <div ref={fade} className={styles.body}>
          {children}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}
