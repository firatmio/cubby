import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, Map, Play, Sparkles, Zap } from "lucide-react";
import { useLang, useT } from "../i18n";
import { artUrl } from "../lib/cosmeticArt";
import { useProfile } from "../store/profileStore";
import { Button } from "../ui/Button";
import { Cells } from "../ui/CodeCells";
import { CubbyLogo } from "../ui/CubbyLogo";
import { SkinFlat } from "../ui/SkinFlat";
import { Art } from "../screens/achievements/Art";
import { TIERS, TROPHIES } from "../../web/lib/emblems-data";
import { trophyArt } from "../../web/lib/emblems";
import { cosmeticById } from "../../web/lib/cosmetics-data";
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

/** Başarımlar sayfasındaki gerçek kupa (Kâşif, Altın kademe) ve mağazadaki gerçek pelerin. */
const SHOW_TROPHY = { id: "explorer", tier: 2, progress: 120 };
const SHOW_CAPE = "cape.forest";

function TrophyScene() {
  const { lang } = useLang();
  const t = useT().tour.trophy;
  const trophy = TROPHIES.find((x) => x.id === SHOW_TROPHY.id);
  const cape = cosmeticById(SHOW_CAPE);
  const capeSrc = cape?.slot === "cape" ? artUrl(cape.art) : null;
  if (!trophy) return null;
  const next = trophy.steps[SHOW_TROPHY.tier + 1];
  return (
    <div className={styles.scene}>
      <Rise i={0} className={styles.trophy}>
        <Art html={trophyArt(trophy, SHOW_TROPHY.tier)} size={64} />
        <div className={styles.trophyInfo}>
          <strong>
            {trophy.name[lang]}
            <span className={styles.tier}>{TIERS[SHOW_TROPHY.tier].name[lang]}</span>
          </strong>
          <span className={styles.bar} style={{ ["--fill" as string]: `${(SHOW_TROPHY.progress / next) * 100}%` }}>
            <i />
          </span>
          <span className={styles.small}>
            {SHOW_TROPHY.progress} / {next} {trophy.unit[lang]}
          </span>
        </div>
      </Rise>
      {cape && capeSrc && (
        <Rise i={1} className={styles.cape}>
          <span className={styles.capeArt}>
            <SkinFlat src={capeSrc} kind="cape" height={56} />
          </span>
          <div className={styles.trophyInfo}>
            <strong>{cape.name[lang]}</strong>
            <span className={styles.small}>{t.cape}</span>
          </div>
        </Rise>
      )}
    </div>
  );
}

const SCENES = [<WorldScene key="w" />, <InviteScene key="i" />, <ModsScene key="m" />, <TrophyScene key="t" />];
