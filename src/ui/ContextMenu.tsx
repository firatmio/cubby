import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { Check } from "lucide-react";
import { placeMenu, useContextMenu, type Menu, type MenuItem } from "./menuStore";
import styles from "./ContextMenu.module.css";

/** Açık menünün klavye dinleyicisi; hiçbiri açık değilse null. */
let keys: ((e: KeyboardEvent) => void) | null = null;

/**
 * Uygulamanın tek sağ tık menüsü. App'te en önce çizilir: klavye dinleyicisi pencerelerinkinden
 * önce kaydolur, Esc önce menüyü kapatır.
 */
export function ContextMenuHost() {
  const menu = useContextMenu((s) => s.menu);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys?.(e);
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  if (!menu) return null;
  return createPortal(<MenuView key={`${menu.owner ?? ""}:${menu.x}:${menu.y}`} menu={menu} />, document.body);
}

function MenuView({ menu }: { menu: Menu }) {
  const close = useContextMenu((s) => s.close);
  const uid = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [active, setActive] = useState(-1);
  const [done, setDone] = useState(-1);
  const groups = menu.groups.filter((g) => g.length > 0);
  const items = groups.flat();

  useLayoutEffect(() => {
    const el = ref.current!;
    setPos(
      placeMenu(menu, { w: el.offsetWidth, h: el.offsetHeight }, { w: window.innerWidth, h: window.innerHeight }),
    );
    if (menu.keepFocus) return;
    const before = document.activeElement as HTMLElement | null;
    el.focus({ preventScroll: true });
    return () => {
      // Seçilen eylem odağı başka yere (pencere, sayfa) taşıdıysa ona dokunulmaz.
      const now = document.activeElement;
      if (before?.isConnected && (now === document.body || el.contains(now))) before.focus({ preventScroll: true });
    };
  }, [menu]);

  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const run = async (item: MenuItem, index: number) => {
    if (item.disabled || done >= 0) return;
    if (!item.done) {
      close();
      void item.onSelect();
      return;
    }
    try {
      await item.onSelect();
    } catch (e) {
      console.error(e);
      close();
      return;
    }
    setDone(index);
    timer.current = window.setTimeout(close, 700);
  };

  useEffect(() => {
    const step = (from: number, delta: number) => {
      for (let i = 1; i <= items.length; i++) {
        const next = (from + delta * i + items.length * 2) % items.length;
        if (!items[next].disabled) return next;
      }
      return from;
    };
    const onKeys = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Tab") close();
      else if (e.key === "ArrowDown") setActive((a) => step(a, 1));
      else if (e.key === "ArrowUp") setActive((a) => step(a < 0 ? 0 : a, -1));
      else if (e.key === "Home") setActive(step(-1, 1));
      else if (e.key === "End") setActive(step(0, -1));
      else if ((e.key === "Enter" || e.key === " ") && items[active]) void run(items[active], active);
      else if (menu.keepFocus) return close(); // yazmaya devam: menü çekilir, tuş alana gider
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    keys = onKeys;
    return () => {
      if (keys === onKeys) keys = null;
    };
  });

  useEffect(() => {
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("wheel", outside, { capture: true, passive: true });
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("wheel", outside, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, [close]);

  let index = -1;
  return (
    <motion.div
      ref={ref}
      className={styles.menu}
      role="menu"
      aria-label={menu.label}
      aria-activedescendant={active >= 0 ? `${uid}-${active}` : undefined}
      tabIndex={-1}
      data-context-menu
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.11, ease: "easeOut" }}
      // Tıklama odağı yazı alanından almasın.
      onMouseDown={(e) => e.preventDefault()}
      onPointerLeave={() => setActive(-1)}
    >
      {menu.header && (
        <div className={styles.header}>
          <span className={styles.thumb}>{menu.header.thumb}</span>
          <span className={styles.text}>
            <span className={styles.title}>{menu.header.title}</span>
            <span className={styles.sub}>{menu.header.sub}</span>
          </span>
        </div>
      )}
      {groups.map((group, g) => (
        <div key={g} role="group" className={styles.group}>
          {group.map((item) => {
            const i = ++index;
            const Icon = done === i ? Check : item.icon;
            return (
              <button
                key={item.label}
                id={`${uid}-${i}`}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={styles.item}
                disabled={item.disabled}
                data-active={active === i || undefined}
                data-primary={item.primary || undefined}
                data-danger={item.danger || undefined}
                data-done={done === i || undefined}
                onPointerMove={() => setActive(i)}
                onClick={() => void run(item, i)}
              >
                <Icon size={16} aria-hidden />
                <span>{done === i ? item.done : item.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </motion.div>
  );
}
