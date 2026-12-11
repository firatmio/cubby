import type { ReactNode } from "react";
import { HelpTip } from "./HelpTip";
import styles from "./SettingRow.module.css";

/** Ayar satırı: solda ad ve "?" açıklaması (balonda), sağda eylemler. Altına açılan paneller `children` sonrası gelir. */
export function SettingRow({
  label,
  help,
  muted,
  children,
}: {
  label: string;
  help: string;
  /** Kilitli ayar: ad soluk. */
  muted?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={styles.row}>
      <span className={styles.label} data-muted={muted || undefined}>
        {label}
        <HelpTip text={help} label={`${label}: ${help}`} />
      </span>
      <span className={styles.actions}>{children}</span>
    </div>
  );
}

/** Satırları ince çizgiyle ayıran blok; satırın altındaki açılır paneller de bloğun içinde kalır. */
export function SettingBlock({ children }: { children: ReactNode }) {
  return <div className={styles.block}>{children}</div>;
}
