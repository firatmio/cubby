import { ShieldAlert } from "lucide-react";
import { useT } from "../../i18n";
import type { HostMod } from "../../lib/api";
import { formatBytesMb } from "../../lib/format";
import { Toggle } from "../../ui/Toggle";
import styles from "./HostMods.module.css";

/**
 * Modrinth'te olmayan, arkadaşın bilgisayarından gelecek modlar: açık uyarı, liste ve onay. Onay
 * verilmeden bu modlar kurulmaz (Rust tarafı da `trust` listesinde olmayanı indirmez).
 */
export function HostMods({
  mods,
  trusted,
  onTrust,
  disabled,
}: {
  mods: HostMod[];
  trusted: boolean;
  onTrust: (on: boolean) => void;
  disabled?: boolean;
}) {
  const t = useT().join;
  if (!mods.length) return null;
  return (
    <div className={styles.box} role="alert">
      <div className={styles.head}>
        <ShieldAlert size={18} aria-hidden />
        <strong>{t.hostTitle(mods.length)}</strong>
      </div>
      <p>{t.hostText}</p>
      <ul className={styles.list}>
        {mods.map((m) => (
          <li key={m.sha1}>
            {m.title}
            <span>{formatBytesMb(m.size)} MB</span>
          </li>
        ))}
      </ul>
      <Toggle checked={trusted} onChange={onTrust} label={t.hostTrust} disabled={disabled} />
    </div>
  );
}
