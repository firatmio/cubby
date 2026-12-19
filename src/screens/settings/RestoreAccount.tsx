import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { locale, useT } from "../../i18n";
import { api, errorMessage } from "../../lib/api";
import { relativeTime } from "../../lib/format";
import { useProfile } from "../../store/profileStore";
import { Button } from "../../ui/Button";
import styles from "./RestoreAccount.module.css";

// "Az önce" cümle ortasında: "@ad az önce silindi".
const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase(locale()) + s.slice(1);

/**
 * Bu bilgisayardan silinmiş hesap (30 gün içinde): tek tıkla kupaları, CC'si ve arkadaşlarıyla geri gelir.
 * Hesap yokken gösterilen her yerde (ilk açılış, Ayarlar › Hesap, profil sayfası) en üstte.
 */
export function RestoreAccount({ onDone }: { onDone?: () => void }) {
  const t = useT().profile;
  const r = useProfile((s) => (s.state?.account ? null : (s.state?.restorable ?? null)));
  const apply = useProfile((s) => s.apply);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!r) return null;

  const restore = async () => {
    setBusy(true);
    setError(null);
    try {
      apply({ ...(await api.profileRestore()), restorable: null });
      onDone?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.box} role="status">
      <div className={styles.text}>
        <strong>{t.restoreTitle}</strong>
        <span>{t.restoreText(r.handle, lowerFirst(relativeTime(r.deletedAt * 1000)))}</span>
        {error && <span className={styles.error}>{error}</span>}
      </div>
      <Button size="sm" variant="primary" icon={RotateCcw} loading={busy} onClick={restore}>
        {t.restoreButton}
      </Button>
    </div>
  );
}
