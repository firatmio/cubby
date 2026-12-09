import styles from "./AchievementsPage.module.css";

/**
 * Amblem çizimi sitedeki kodla aynı kaynaktan (`web/lib/emblems.ts`): yalnız sabit verilerden
 * üretilen SVG dizesi, kullanıcı metni içermez. Başarımlar ve profil sayfası ortak kullanır.
 */
export function Art({ html, off, size }: { html: string; off?: boolean; size: number }) {
  return <span className={styles.art} data-off={off || undefined} style={{ width: size }} dangerouslySetInnerHTML={{ __html: html }} />;
}
