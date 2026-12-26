import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { SIDEBAR_STYLES, useSidebar, type SidebarStyle } from "../../store/sidebarStore";
import styles from "./SidebarStyles.module.css";

/** Dünya satırı: kapak ve iki yazı çizgisi. */
const World = ({ y, size, lit }: { y: number; size: number; lit?: boolean }) => (
  <g opacity={lit ? 1 : 0.55}>
    <rect x="8" y={y} width={size} height={size} rx="2" className={lit ? styles.accent : styles.piece} />
    <rect x={8 + size + 3} y={y + size / 2 - 2.6} width={lit ? 17 : 14} height="2" rx="1" className={styles.text} />
    <rect x={8 + size + 3} y={y + size / 2 + 0.8} width="10" height="1.6" rx="0.8" className={styles.dim} />
  </g>
);

/** Sayfa satırı: simge ve ad. */
const Page = ({ y, lit }: { y: number; lit?: boolean }) => (
  <g opacity={lit ? 1 : 0.55}>
    <rect x="9" y={y} width="4" height="4" rx="1.2" className={styles.text} />
    <rect x="16.5" y={y + 1} width="15" height="2" rx="1" className={styles.text} />
  </g>
);

/** Her görünümün küçük çizimi: seçili satırı nasıl gösterdiği okunur. */
const DRAWINGS: Record<SidebarStyle, ReactNode> = {
  shelf: (
    <>
      <rect x="5" y="7" width="36" height="9" rx="4.5" className={styles.sunk} />
      <rect x="6.5" y="8.5" width="8" height="6" rx="3" className={styles.raised} />
      {[10.5, 17.6, 24.7, 31.8].map((x, i) => (
        <circle key={x} cx={x} cy="11.5" r="1.5" className={styles.text} opacity={i ? 0.5 : 1} />
      ))}
      <rect x="5" y="21" width="36" height="15" rx="4.5" className={styles.raised} />
      <rect x="42.2" y="27" width="2.8" height="2.8" rx="1" className={styles.accent} />
      <World y={23.5} size={10} lit />
      <World y={39.5} size={10} />
      <World y={53} size={10} />
    </>
  ),
  nook: (
    <>
      <Page y={8} />
      <Page y={15} />
      <Page y={22} />
      <rect x="5" y="31" width="36" height="12" rx="4" className={styles.raised} />
      <rect x="42.2" y="35.6" width="2.8" height="2.8" rx="1" className={styles.accent} />
      <World y={33.5} size={7} lit />
      <World y={46} size={7} />
      <World y={56} size={7} />
    </>
  ),
  line: (
    <>
      <rect x="5" y="6" width="36" height="8" rx="2.5" className={styles.flat} />
      <rect x="0.8" y="7.6" width="1.6" height="4.8" rx="0.8" className={styles.accent} />
      <Page y={8} lit />
      <Page y={17} />
      <Page y={24} />
      <rect x="5" y="32" width="36" height="11" rx="2.5" className={styles.flat} />
      <rect x="0.8" y="34.4" width="1.6" height="6.2" rx="0.8" className={styles.accent} />
      <World y={34} size={7} lit />
      <World y={46} size={7} />
      <World y={56} size={7} />
    </>
  ),
};

/** Kenar çubuğunun görünümü: üç küçük çizim. Seçilen, yandaki gerçek çubukta hemen uygulanır. */
export function SidebarStyles() {
  const t = useT().sidebar;
  const style = useSidebar((s) => s.style);
  const setStyle = useSidebar((s) => s.setStyle);
  return (
    <div className={styles.choices} role="radiogroup" aria-label={t.style}>
      {SIDEBAR_STYLES.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={style === id}
          className={styles.choice}
          onClick={() => setStyle(id)}
        >
          <svg viewBox="0 0 104 68" className={styles.drawing} aria-hidden>
            <rect width="104" height="68" className={styles.window} />
            <rect width="46.5" height="68" className={styles.bar} />
            <rect x="54" y="50" width="20" height="3" rx="1.5" className={styles.dim} />
            <rect x="54" y="56" width="42" height="6" rx="3" className={styles.dim} />
            {DRAWINGS[id]}
          </svg>
          {t.styles[id]}
        </button>
      ))}
    </div>
  );
}
