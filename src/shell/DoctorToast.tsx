import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Wrench, X } from "lucide-react";
import { useT } from "../i18n";
import { api, canUndo, errorMessage, type DoctorNotice } from "../lib/api";
import { listen } from "../lib/events";
import { spring } from "../lib/motion";
import styles from "./FriendsToast.module.css";
import toast from "./Update.module.css";

/** Kontrolcü bir şeyi düzeltince üstte kısa bildirim; düzeltme geri alınabilir. */
export function DoctorToast() {
  const t = useT().settings.doctor;
  const [notice, setNotice] = useState<DoctorNotice | null>(null);

  useEffect(() => {
    const off = listen<DoctorNotice>("doctor://fixed", ({ payload }) => setNotice(payload));
    return () => void off.then((f) => f());
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 12000);
    return () => clearTimeout(timer);
  }, [notice]);

  const fix = notice?.fix;
  const undo = () => {
    if (!fix) return;
    setNotice(null);
    api.doctorUndo(fix.id).catch((e) => setNotice({ text: errorMessage(e), fix: null }));
  };

  return (
    <AnimatePresence>
      {notice && (
        <motion.div
          className={toast.toast}
          role="status"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={spring}
        >
          <Wrench size={16} aria-hidden className={toast.toastIcon} />
          <span className={styles.text} title={notice.text}>
            {notice.text}
          </span>
          {fix && canUndo(fix) && (
            <button type="button" className={toast.toastLink} onClick={undo}>
              {t.undo}
            </button>
          )}
          <button type="button" className={toast.toastClose} aria-label={t.dismiss} onClick={() => setNotice(null)}>
            <X size={14} aria-hidden />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
