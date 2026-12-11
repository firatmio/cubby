import type { ReactNode } from "react";
import { HelpTip } from "./HelpTip";
import styles from "./SettingRow.module.css";

/**
 * Ayar satırı: solda ad ve "?" açıklaması (balonda), istenirse altında kısa bilgi (ör. klasör yolu);
 * sağda eylemler.
 */
export function SettingRow({
  label,
  help,
  detail,
  muted,
  children,
}: {
  label: string;
  /** Uzun açıklama: "?" balonunda. */
  help?: string;
  /** Adın altında tek satır, soluk; taşarsa kısalır (tamamı üzerine gelince). */
  detail?: string;
  /** Kilitli ayar: ad soluk. */
  muted?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={styles.row}>
      <span className={styles.text}>
        <span className={styles.label} data-muted={muted || undefined}>
          {label}
          {help && <HelpTip text={help} label={`${label}: ${help}`} />}
        </span>
        {detail && (
          <span className={styles.detail} title={detail}>
            {detail}
          </span>
        )}
      </span>
      <span className={styles.actions}>{children}</span>
    </div>
  );
}

/** Satırları ince çizgiyle ayıran blok; satırın altındaki açılır paneller de bloğun içinde kalır. */
export function SettingBlock({ children }: { children: ReactNode }) {
  return <div className={styles.block}>{children}</div>;
}

/** Yalnız satırlardan oluşan kartın gövdesi: ilk satırın üstünde çizgi olmaz. */
export function SettingList({ children }: { children: ReactNode }) {
  return <div className={styles.list}>{children}</div>;
}
