import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, Map, Moon, Play, Sparkles, Trophy, Zap } from "lucide-react";
import { useT } from "../i18n";
import { useProfile } from "../store/profileStore";
import { Button } from "../ui/Button";
import { Cells } from "../ui/CodeCells";
import { CubbyLogo } from "../ui/CubbyLogo";
import styles from "./Tour.module.css";

/**
 * İlk kullanım tanıtımı: dört adım, her birinde uygulamanın kendi parçalarından küçük bir sahne. Bir kez
 * kendiliğinden açılır (`bootProfile`), sonra Ayarlar → Hakkında'dan. Kapanınca sırada bekleyen profil
 * ekranı açılır.
 */
export function Tour() {
  const open = useProfile((s) => s.tour);
  const close = useProfile((s) => s.closeTour);
  const t = useT().tour;
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const last = t.steps.length - 1;

  const go = useCallback(
    (to: number) => {
      if (to < 0) return;
      if (to > last) {
        close();
        return;
      }
      setDir(to > step ? 1 : -1);
      setStep(to);
    },
    [close, last, step],
  );

  useEffect(() => {
    if (!open) return;
    setStep(0);
    // Tanıtım bütün pencereyi kaplar; başlık çubuğu (sürükleme, pencere düğmeleri) üstünde kalır.
    const root = document.documentElement;
    root.dataset.tour = "";
    return () => {
      delete root.dataset.tour;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "Enter") go(step + 1);
      else if (e.key === "ArrowLeft") go(step - 1);
      else if (e.key === "Escape") close();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, step, go, close]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className={styles.backdrop}
          role="dialog"
          aria-modal="true"
          aria-label={t.label}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <div className={styles.glow} aria-hidden />
          <div className={styles.frame}>
            <header className={styles.top}>
              <span className={styles.brand}>
                <CubbyLogo size={22} />
                Cubby
              </span>
              <span className={styles.count}>{t.step(step + 1, t.steps.length)}</span>
            </header>

            <div className={styles.body}>
              <AnimatePresence mode="wait" custom={dir} initial={false}>
                <motion.div
                  key={step}
                  className={styles.slide}
                  custom={dir}
                  initial={{ opacity: 0, x: dir * 28 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: dir * -28 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className={styles.text}>
                    <h2 className={styles.title}>{t.steps[step].title}</h2>
                    <p className={styles.lead}>{t.steps[step].body}</p>
                  </div>
                  <div className={styles.stage} aria-hidden>
                    {SCENES[step]}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            <footer className={styles.bottom}>
              <div className={styles.dots}>
                {t.steps.map((s, i) => (
                  <button
                    key={s.title}
                    type="button"
                    className={styles.dot}
                    data-on={i === step || undefined}
                    aria-label={t.step(i + 1, t.steps.length)}
                    aria-current={i === step || undefined}
                    onClick={() => go(i)}
                  />
                ))}
              </div>
              <div className={styles.actions}>
                {step < last && (
                  <Button variant="ghost" onClick={close}>
                    {t.skip}
                  </Button>
                )}
                {step > 0 && <Button onClick={() => go(step - 1)}>{t.back}</Button>}
                <Button variant="primary" onClick={() => go(step + 1)} autoFocus>
                  {step === last ? t.start : t.next}
                </Button>
              </div>
            </footer>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Sahnelerdeki parçalar sırayla belirir (CSS animasyonu; animasyonlar kapalıysa hemen görünür). */
function Rise({ i, children, className }: { i: number; children: ReactNode; className?: string }) {
  return (
    <div className={[styles.rise, className].filter(Boolean).join(" ")} style={{ animationDelay: `${120 + i * 90}ms` }}>
      {children}
    </div>
  );
}

function WorldScene() {
  const t = useT().tour.world;
  return (
    <div className={styles.scene}>
      <Rise i={0} className={styles.world}>
        <div className={styles.cover}>
          <span className={styles.hills} />
          <span className={styles.status}>
            <i />
            {t.status}
          </span>
        </div>
        <div className={styles.worldInfo}>
          <strong>{t.name}</strong>
          <span>{t.meta}</span>
        </div>
      </Rise>
      <Rise i={1} className={styles.playRow}>
        <span className={styles.play}>
          <Play size={16} fill="currentColor" />
          {t.play}
        </span>
      </Rise>
    </div>
  );
}

const FRIENDS = [
  { name: "Mehmet", color: "#4c9bf0" },
  { name: "Ela", color: "#e58a4a" },
];

function InviteScene() {
  const t = useT().tour.invite;
  return (
    <div className={styles.scene}>
      <Rise i={0} className={styles.invite}>
        <span className={styles.caption}>{t.label}</span>
        <div className={styles.code}>
          <Cells value="NF7" length={3} />
          <span className={styles.dash}>-</span>
          <Cells value="FWU" length={3} />
        </div>
      </Rise>
      {FRIENDS.map((f, i) => (
        <Rise key={f.name} i={i + 1} className={styles.joined}>
          <span className={styles.avatar} style={{ background: f.color }}>
            {f.name[0]}
          </span>
          {t.joined(f.name)}
          <Check size={16} className={styles.ok} />
        </Rise>
      ))}
    </div>
  );
}

const MOD_ICONS = [
  { icon: Map, color: "#4c9bf0" },
  { icon: Zap, color: "#f0b44c" },
  { icon: Sparkles, color: "#b48cf0" },
];

function ModsScene() {
  const t = useT().tour.mods;
  return (
    <div className={styles.scene}>
      {t.items.map((name, i) => {
        const { icon: Icon, color } = MOD_ICONS[i];
        const done = i < 2;
        return (
          <Rise key={name} i={i} className={styles.mod}>
            <span className={styles.modIcon} style={{ background: color }}>
              <Icon size={20} />
            </span>
            <strong>{name}</strong>
            <span className={styles.modState} data-done={done || undefined}>
              {done && <Check size={14} />}
              {done ? t.installed : t.install}
            </span>
          </Rise>
        );
      })}
    </div>
  );
}

function TrophyScene() {
  const t = useT().tour.trophy;
  return (
    <div className={styles.scene}>
      <Rise i={0} className={styles.trophy}>
        <span className={styles.badge}>
          <Trophy size={26} />
        </span>
        <div className={styles.trophyInfo}>
          <strong>
            <Moon size={14} />
            {t.name}
          </strong>
          <span className={styles.bar}>
            <i />
          </span>
          <span className={styles.small}>{t.progress}</span>
        </div>
      </Rise>
      <Rise i={1} className={styles.cape}>
        <span className={styles.capeArt} />
        <strong>{t.cape}</strong>
      </Rise>
    </div>
  );
}

const SCENES = [<WorldScene key="w" />, <InviteScene key="i" />, <ModsScene key="m" />, <TrophyScene key="t" />];
