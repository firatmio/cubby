import type { ReactNode } from "react";
import { Sections } from "./Section";
import { useScrollFade } from "./useScrollFade";
import styles from "./PageLayout.module.css";

/**
 * Kenar çubuğu sayfalarının (Arkadaşlar, Ayarlar) ortak çerçevesi: üstte başlık ve alt başlık,
 * altında kenarları solan kaydırılabilir içerik. `aside` verilirse içeriğin solunda bölüm menüsü,
 * `section` seçili bölümün adı. `loading`: içerik daha gelmedi; gelince yerine oturur.
 */
export function PageLayout({
  title,
  subtitle,
  actions,
  aside,
  section = "all",
  loading,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  aside?: ReactNode;
  section?: string;
  loading?: boolean;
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
        {aside}
        <div ref={fade} className={styles.scroll}>
          <div className={styles.content}>
            <Sections id={loading ? null : section}>{children}</Sections>
          </div>
        </div>
      </div>
    </div>
  );
}
