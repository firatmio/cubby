import { useEffect, useState } from "react";
import { Wrench } from "lucide-react";
import { useT } from "../i18n";
import { api, canUndo, errorMessage, type DoctorNotice } from "../lib/api";
import { listen } from "../lib/events";
import { Toast } from "../ui/Toast";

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
    <Toast
      id={notice ? "doctor" : null}
      icon={<Wrench size={16} aria-hidden />}
      action={fix && canUndo(fix) ? { label: t.undo, run: undo } : null}
      closeLabel={t.dismiss}
      onClose={() => setNotice(null)}
    >
      {notice?.text}
    </Toast>
  );
}
