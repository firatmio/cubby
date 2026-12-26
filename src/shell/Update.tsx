import { useEffect, useState, Suspense, lazy } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ArrowDownToLine, CircleArrowUp, Download, RotateCcw, Sparkles, X } from "lucide-react";
import { api, errorMessage, type UpdateView, type WhatsNew } from "../lib/api";
import { useT } from "../i18n";
import { useMotionRules } from "../lib/motion";
import { useAppStore } from "../store/appStore";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Progress } from "../ui/Progress";
import { Swap } from "../ui/Swap";
import styles from "./Update.module.css";

// Notlar için marked + DOMPurify yalnız pencere açılınca yüklenir.
const Markdown = lazy(() => import("../ui/Markdown").then((m) => ({ default: m.Markdown })));

/** İnen güncellemenin halkası; boyut bilinmiyorsa dönen yay. */
function Ring({ value }: { value: number | null }) {
  const r = 5.5;
  const c = 2 * Math.PI * r;
  return (
    <svg className={[styles.ring, value === null && styles.spin].filter(Boolean).join(" ")} viewBox="0 0 14 14" aria-hidden>
      <circle cx="7" cy="7" r={r} className={styles.ringTrack} />
      <circle
        cx="7"
        cy="7"
        r={r}
        className={styles.ringValue}
        strokeDasharray={c}
        strokeDashoffset={c * (1 - (value ?? 0.3))}
        transform="rotate(-90 7 7)"
      />
    </svg>
  );
}

/**
 * Kenar çubuğunda, Ayarlar'ın üstünde güncellemenin durumu: iniyor (dolan halka ve yüzde), hazır
 * (vurgulu satır; yeniden başlatınca kurulur) ya da kendiliğinden indirme kapalıysa "güncelleme var".
 * Güncelleme yoksa yer kaplamaz. Tıklayınca ayrıntı açılır; kullanıcının Ayarlar'a girmesi gerekmez.
 */
export function UpdateRow({ mini }: { mini: boolean }) {
  const m = useMotionRules();
  const update = useAppStore((s) => s.update);
  const openUpdate = useAppStore((s) => s.openUpdate);
  const t = useT().update;
  const s = update?.status;
  const state = s?.state;
  const shown = state === "ready" || state === "available" || state === "downloading";
  const progress = s?.state === "downloading" && s.total ? s.downloaded / s.total : null;
  const label =
    state === "ready"
      ? t.ready
      : state === "downloading"
        ? t.pillDownloading(progress === null ? null : Math.round(progress * 100))
        : t.available;
  return (
    <AnimatePresence initial={false}>
      {shown && (
        <motion.div
          className={styles.rowBox}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ ...m.base, opacity: { duration: 0.16 } }}
        >
          <button
            type="button"
            className={styles.row}
            data-seat
            data-ready={state === "ready" || undefined}
            data-tip={mini ? label : state === "ready" ? t.readyHint : undefined}
            onClick={() => openUpdate(true)}
          >
            <Swap id={state} className={styles.rowIcon} travel={0.6}>
              {state === "ready" ? (
                <CircleArrowUp size={17} aria-hidden />
              ) : state === "downloading" ? (
                <Ring value={progress} />
              ) : (
                <ArrowDownToLine size={17} aria-hidden />
              )}
            </Swap>
            <Swap id={state} className={styles.rowText}>
              {label}
            </Swap>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Açık dünyalar (kendi sunucuların): yeniden başlatınca kapanacaklar. */
function useOpenWorlds() {
  // Sayı seçilir: konsol satırı ve istatistik bu bileşeni yeniden çizmez.
  return useAppStore((s) => Object.values(s.servers).filter((r) => r.status === "running" || r.status === "starting").length);
}

/**
 * "Cubby x.y hazır": neler yeni, açık dünya / Minecraft uyarısı, yeniden başlat ya da sonra.
 * Asla kendiliğinden yeniden başlatılmaz; "Sonra" denirse kapatırken kurulur.
 */
export function UpdateDialog() {
  const open = useAppStore((s) => s.updateDialog);
  const openUpdate = useAppStore((s) => s.openUpdate);
  const update = useAppStore((s) => s.update);
  const setUpdate = useAppStore((s) => s.setUpdate);
  const openWorlds = useOpenWorlds();
  const [minecraft, setMinecraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tt = useT();
  const t = tt.update;

  useEffect(() => {
    if (!open) return;
    setError(null);
    api
      .updateStatus()
      .then((v) => {
        setUpdate(v);
        setMinecraft(v.minecraftRunning);
      })
      .catch(console.error);
  }, [open, setUpdate]);

  // Boş `AnimatePresence`: kapanan pencerenin çıkışı oynasın.
  if (!open || !update) return <AnimatePresence />;
  const s = update.status;
  if (s.state !== "ready" && s.state !== "available" && s.state !== "downloading" && s.state !== "installing" && s.state !== "error")
    return <AnimatePresence />;
  const version = "version" in s ? s.version : "";
  const notes = "notes" in s ? s.notes : "";
  const close = () => openUpdate(false);
  const risky = openWorlds > 0 || minecraft;

  const install = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.updateInstall();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  const download = async () => {
    setError(null);
    try {
      setUpdate(await api.updateDownload());
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <AnimatePresence>
      <Dialog
        title={version ? t.title(version) : t.titleShort}
        onClose={busy || s.state === "installing" ? undefined : close}
        actions={
          <>
            <Button variant="ghost" onClick={close} disabled={busy || s.state === "installing"}>
              {t.later}
            </Button>
            {s.state === "ready" && (
              <Button variant="primary" icon={RotateCcw} loading={busy} onClick={install}>
                {risky ? t.closeAndUpdate : t.restart}
              </Button>
            )}
            {s.state === "available" && (
              <Button variant="primary" icon={Download} onClick={download}>
                {t.download}
              </Button>
            )}
          </>
        }
      >
        <p className={styles.current}>{t.from(update.current)}</p>
        {s.state === "downloading" && (
          <div className={styles.progress}>
            <Progress value={s.total ? s.downloaded / s.total : null} />
            <span>{t.downloading}</span>
          </div>
        )}
        {s.state === "installing" && <p className={styles.current}>{t.installing}</p>}
        {notes.trim() && (
          <div className={styles.notes}>
            <h3>{t.whatsNew}</h3>
            <Suspense fallback={null}>
              <Markdown source={notes} />
            </Suspense>
          </div>
        )}
        {s.state === "ready" && risky && (
          <p className={styles.warn}>
            <AlertTriangle size={15} aria-hidden />
            {openWorlds > 0 ? t.worldsOpen(openWorlds) : t.minecraftOpen}
          </p>
        )}
        {s.state === "ready" && <p className={styles.hint}>{t.laterHint}</p>}
        {(error ?? (s.state === "error" ? s.message : null)) && (
          <p className={styles.error}>{error ?? (s.state === "error" ? s.message : "")}</p>
        )}
      </Dialog>
    </AnimatePresence>
  );
}

/** Güncellemeden sonraki ilk açılışta bir kez: "Cubby x.y'ye güncellendi · Neler yeni". */
export function UpdatedToast() {
  const m = useMotionRules();
  const [whatsNew, setWhatsNew] = useState<WhatsNew | null>(null);
  const [shown, setShown] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const t = useT().update;

  useEffect(() => {
    api
      .updateWhatsNew()
      .then((w) => {
        if (!w) return;
        setWhatsNew(w);
        setShown(true);
      })
      .catch(console.error);
  }, []);

  // Kendiliğinden kaybolur; notlar açılırsa beklenir.
  useEffect(() => {
    if (!shown || notesOpen) return;
    const timer = setTimeout(() => setShown(false), 9000);
    return () => clearTimeout(timer);
  }, [shown, notesOpen]);

  if (!whatsNew) return null;
  return (
    <>
      <AnimatePresence>
        {shown && (
          <motion.div
            className={styles.toast}
            role="status"
            {...m.toast}
          >
            <Sparkles size={16} aria-hidden className={styles.toastIcon} />
            <span>{t.updated(whatsNew.version)}</span>
            {whatsNew.notes.trim() && (
              <button type="button" className={styles.toastLink} onClick={() => setNotesOpen(true)}>
                {t.whatsNew}
              </button>
            )}
            <button type="button" className={styles.toastClose} aria-label={t.dismiss} onClick={() => setShown(false)}>
              <X size={14} aria-hidden />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {notesOpen && (
          <Dialog
            title={t.updated(whatsNew.version)}
            onClose={() => {
              setNotesOpen(false);
              setShown(false);
            }}
            actions={
              <Button
                variant="primary"
                onClick={() => {
                  setNotesOpen(false);
                  setShown(false);
                }}
              >
                {t.gotIt}
              </Button>
            }
          >
            <div className={styles.notes}>
              <Suspense fallback={null}>
                <Markdown source={whatsNew.notes} />
              </Suspense>
            </div>
          </Dialog>
        )}
      </AnimatePresence>
    </>
  );
}

/** Ayarlar kartının durum satırı. */
export function updateLine(u: UpdateView | null, t: ReturnType<typeof useT>["update"]): string {
  if (!u) return t.checking;
  const s = u.status;
  switch (s.state) {
    case "idle":
    case "upToDate":
      return t.upToDate;
    case "checking":
      return t.checking;
    case "available":
      return t.availableLine(s.version);
    case "downloading":
      return s.total ? t.downloadingLine(s.version, Math.round((s.downloaded / s.total) * 100)) : t.downloadingLine(s.version, null);
    case "ready":
      return t.readyLine(s.version);
    case "installing":
      return t.installing;
    case "error":
      return s.message;
    case "dev":
      return t.dev;
  }
}
