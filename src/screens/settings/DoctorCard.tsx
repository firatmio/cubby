import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import { api, canUndo, errorMessage, type DoctorFix } from "../../lib/api";
import { listen } from "../../lib/events";
import { relativeTime } from "../../lib/format";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { SettingBlock, SettingRow } from "../../ui/SettingRow";
import styles from "./DoctorCard.module.css";

/** Ayarlar › Hakkında: "Sorunları gider" — elle denetim ve kontrolcünün son düzeltmeleri (geri alınabilir). */
export function DoctorCard() {
  const t = useT().settings.doctor;
  const [fixes, setFixes] = useState<DoctorFix[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    api.doctorFixes().then(setFixes).catch(() => setFixes([]));
    const off = listen("doctor://fixed", () => void api.doctorFixes().then(setFixes));
    return () => void off.then((f) => f());
  }, []);

  const check = async () => {
    setBusy(true);
    setResult(null);
    try {
      const r = await api.doctorCheck();
      setFixes(r.fixes);
      setResult(r.fixed.length ? t.fixed(r.fixed.length) : t.ok);
    } catch (e) {
      setResult(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const undo = async (id: string) => {
    try {
      setFixes(await api.doctorUndo(id));
    } catch (e) {
      setResult(errorMessage(e));
    }
  };

  return (
    <Card
      title={t.title}
      description={t.description}
      actions={
        <Button size="sm" variant="secondary" loading={busy} onClick={check}>
          {busy ? t.running : t.run}
        </Button>
      }
    >
      {result && <p className={styles.result}>{result}</p>}
      <h4 className={styles.heading}>{t.recent}</h4>
      {fixes && fixes.length === 0 && <p className={styles.empty}>{t.none}</p>}
      {fixes?.map((f) => (
        <SettingBlock key={f.id}>
          <SettingRow label={f.title} detail={relativeTime(f.at)} muted={f.undone}>
            {f.undone ? (
              <span className={styles.undone}>{t.undone}</span>
            ) : (
              canUndo(f) && (
                <Button size="sm" variant="ghost" onClick={() => undo(f.id)}>
                  {t.undo}
                </Button>
              )
            )}
          </SettingRow>
        </SettingBlock>
      ))}
    </Card>
  );
}
