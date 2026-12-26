import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { useT } from "../i18n";
import { api, openExternal } from "../lib/api";
import { useAppStore } from "../store/appStore";
import { useProfile } from "../store/profileStore";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import styles from "./ReportsPrompt.module.css";

/**
 * Hata raporu izni, bir kez: tanıtım ve ilk açılış ekranı bitince (güncelleyen eski oyuncuya da).
 * Cevap verilmeden kapanmaz ve hiçbir şey gönderilmez; iki düğme eşit ağırlıkta.
 */
export function ReportsPrompt() {
  const t = useT().settings.reports;
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  // Profil sunucudan tazelenmeden ilk açılış ekranının çıkıp çıkmayacağı bilinmez.
  const [settled, setSettled] = useState(false);
  const waiting = useProfile((s) => s.tour || s.welcome !== null || s.afterTour !== null);
  const setup = useAppStore((s) => s.view === "setup");

  useEffect(() => {
    api.getSettings().then((v) => setAsk(v.settings.errorReports === null)).catch(console.error);
    const timer = setTimeout(() => setSettled(true), 6000);
    return () => clearTimeout(timer);
  }, []);

  if (!ask || !settled || waiting || setup) return <AnimatePresence />;

  const answer = async (errorReports: boolean) => {
    setBusy(true);
    try {
      // Pencere açıkken başka bir ayar değişmiş olabilir: güncel hâlinin üstüne yazılır.
      const { settings } = await api.getSettings();
      await api.updateSettings({ ...settings, errorReports });
    } catch (e) {
      // Kaydedilemedi: sonraki açılışta yeniden sorulur, o zamana dek bir şey gönderilmez.
      console.error(e);
    }
    setAsk(false);
  };

  return (
    <AnimatePresence>
      <Dialog
        title={t.askTitle}
        actions={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => answer(false)}>
              {t.no}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => answer(true)}>
              {t.yes}
            </Button>
          </>
        }
      >
        <p>{t.askText}</p>
        <dl className={styles.list}>
          <dt>{t.sent}</dt>
          <dd>{t.sentText}</dd>
          <dt>{t.notSent}</dt>
          <dd>{t.notSentText}</dd>
        </dl>
        <p className={styles.later}>
          {t.later}{" "}
          <button type="button" className={styles.link} onClick={() => openExternal("https://cubby.quacomes.com/privacy")}>
            {t.privacy}
          </button>
        </p>
      </Dialog>
    </AnimatePresence>
  );
}
