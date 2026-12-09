import type { ReactNode } from "react";
import { useScrollFade } from "./useScrollFade";
import styles from "./PageLayout.module.css";

/**
 * Kenar çubuğu sayfalarının (Arkadaşlar, Ayarlar) ortak çerçevesi: üstte başlık ve alt başlık,
 * altında kenarları solan kaydırılabilir içerik. `aside` verilirse içerik solunda sabit bir sütun.
 */
export function PageLayout({
  title,
  subtitle,
  actions,
  aside,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const fade = useScrollFade<HTMLDivElement>();
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </header>
      <div className={styles.body} data-aside={aside ? "" : undefined}>
        {aside && <nav className={styles.aside}>{aside}</nav>}
        <div ref={fade} className={styles.scroll}>
          <div className={styles.content}>{children}</div>
        </div>
      </div>
    </div>
  );
}
