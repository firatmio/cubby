import { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Check, Palette, Trophy } from "lucide-react";
import { useLang, useT } from "../../i18n";
import { useAppStore } from "../../store/appStore";
import { useCredits } from "../../store/creditsStore";
import { useEmblems } from "../../store/emblemsStore";
import { useProfile } from "../../store/profileStore";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/Card";
import { PageLayout } from "../../ui/PageLayout";
import { SHELF_MAX, SPECIALS, TIERS, TROPHIES, type TrophyDef } from "../../../web/lib/emblems-data";
import { ownedKeys, specialArt, tierOf, trophyArt, type EmblemState } from "../../../web/lib/emblems";
import { DAILY, PLAY_DAY_CAP, WEEKLY } from "../../../web/lib/credits-data";
import { CosmeticsDialog } from "../profile/CosmeticsDialog";
import { Art } from "./Art";
import styles from "./AchievementsPage.module.css";

/** Kenar çubuğundaki Başarımlar sayfası: vitrin, kupalar ve özel rozetler. */
export function AchievementsPage() {
  const t = useT().achievements;
  const tf = useT().friends;
  const tc = useT().credits;
  const lang = useLang((s) => s.lang);
  const page = useAppStore((s) => s.page);
  const account = useProfile((s) => s.state?.account);
  const profileLoaded = useProfile((s) => !!s.state);
  const openWelcome = useProfile((s) => s.openWelcome);
  const { view, error, load, setShelf } = useEmblems();
  const [note, setNote] = useState<string | null>(null);
  const credits = useCredits((s) => s.view);
  const loadCredits = useCredits((s) => s.load);
  const [dressing, setDressing] = useState(false);

  // Sayfa her açıldığında taze durum (arkadaşın dünyasında kazanılan da gelsin).
  useEffect(() => {
    if (page !== "achievements") return;
    load();
    loadCredits();
  }, [page, account?.id, load, loadCredits]);

  const nf = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const state: EmblemState = view ?? { progress: {}, specials: [], shelf: [] };
  const owned = useMemo(() => new Set(ownedKeys(state)), [state]);

  // Profil henüz yüklenmedi: boş çerçeve (bir anlık "hesap yok" görünmesin).
  if (!profileLoaded) return <PageLayout title={t.title} loading>{null}</PageLayout>;

  if (!account || view === null) {
    return (
      <PageLayout title={t.title}>
        <EmptyState
          icon={Trophy}
          title={t.noAccountTitle}
          description={t.noAccountText}
          action={
            <div className={styles.row}>
              <Button variant="primary" onClick={() => openWelcome("create")}>
                {tf.createProfile}
              </Button>
              <Button variant="ghost" onClick={() => openWelcome("pair")}>
                {tf.haveAccount}
              </Button>
            </div>
          }
        />
      </PageLayout>
    );
  }

  if (error && view === undefined) {
    return (
      <PageLayout title={t.title}>
        <EmptyState icon={Trophy} title={t.error} action={<Button onClick={() => load()}>{t.retry}</Button>} />
      </PageLayout>
    );
  }

  // İlk yükleme: sıfırlı kupalar bir anlığına görünmesin.
  if (view === undefined) return <PageLayout title={t.title} subtitle={t.subtitle} loading>{null}</PageLayout>;

  const shelf = state.shelf;
  const toggle = async (key: string) => {
    if (!owned.has(key)) return;
    const on = shelf.includes(key);
    if (!on && shelf.length >= SHELF_MAX) {
      setNote(t.shelfFull);
      return;
    }
    setNote(null);
    const ok = await setShelf(on ? shelf.filter((k) => k !== key) : [...shelf, key]);
    if (!ok) setNote(t.saveError);
  };

  const got = TROPHIES.reduce((n, tr) => n + tierOf(tr, state.progress[tr.id] ?? 0) + 1, 0);
  const artOf = (key: string) => {
    const sp = SPECIALS.find((s) => s.id === key);
    if (sp) return { html: specialArt(sp), name: sp.name[lang] };
    // Bu sürümün tanımadığı amblem (sonraki sürümde eklenmiş): vitrinde boş yuva gibi.
    const tr = TROPHIES.find((x) => x.id === key);
    if (!tr) return null;
    const k = tierOf(tr, state.progress[key] ?? 0);
    return { html: trophyArt(tr, k), name: tr.name[lang], sub: TIERS[Math.max(k, 0)].name[lang] };
  };

  const card = (tr: TrophyDef) => {
    const v = state.progress[tr.id] ?? 0;
    const k = tierOf(tr, v);
    const next = tr.steps[k + 1];
    const on = shelf.includes(tr.id);
    const pct = next ? Math.min(100, (v / next) * 100) : 100;
    return (
      <button
        key={tr.id}
        type="button"
        className={styles.card}
        data-on={on || undefined}
        disabled={k < 0}
        aria-pressed={k < 0 ? undefined : on}
        data-tip={k < 0 ? undefined : on ? t.remove : t.add}
        onClick={() => toggle(tr.id)}
      >
        <Art html={trophyArt(tr, k)} off={k < 0} size={64} />
        <div className={styles.info}>
          <div className={styles.name}>
            <b>{tr.name[lang]}</b>
            {k >= 0 && <span className={styles.tier}>{`${TIERS[k].name[lang]} · ${TIERS[k].roman}`}</span>}
          </div>
          <p className={styles.value}>{`${nf.format(v)} ${tr.unit[lang]}`}</p>
          <span className={styles.bar} aria-hidden>
            <i style={{ width: `${pct.toFixed(0)}%` }} />
          </span>
          <p className={styles.next}>{next === undefined ? t.top : t.left(nf.format(next - v), TIERS[k + 1].name[lang])}</p>
        </div>
      </button>
    );
  };

  const specials = SPECIALS.filter((s) => state.specials.includes(s.id));

  return (
    <PageLayout
      title={t.title}
      subtitle={t.subtitle}
      actions={<span className={styles.count}>{t.unlocked(got, TROPHIES.length * TIERS.length)}</span>}
    >
      <div className={styles.stack}>
        {credits && (
          <section className={styles.credits} aria-labelledby="ach-credits">
            <div className={styles.wallet}>
              <h2 id="ach-credits" className={styles.walletLabel}>
                {tc.name}
              </h2>
              <p className={styles.walletAmount}>
                {nf.format(credits.balance)}
                <span>CC</span>
              </p>
              <p className={styles.walletHint}>{tc.balanceHint}</p>
              <Button icon={Palette} size="sm" onClick={() => setDressing(true)}>
                {tc.spend}
              </Button>
            </div>
            <div className={styles.quests}>
              <div className={styles.head}>
                <h3>{tc.week}</h3>
                <span>{tc.weekHint}</span>
              </div>
              <ul>
                {credits.quests.map((q) => {
                  const def = [DAILY, ...WEEKLY].find((d) => d.id === q.id);
                  const pct = Math.min(100, (q.progress / q.goal) * 100);
                  return (
                    <li key={`${q.scope}-${q.id}`} className={styles.quest} data-done={q.done || undefined}>
                      <span className={styles.questScope}>{q.scope === "daily" ? tc.daily : tc.weekly}</span>
                      <span className={styles.questName}>{def?.name[lang] ?? q.id}</span>
                      <span className={styles.questCc}>
                        {q.done ? <Check size={14} aria-label={tc.done} /> : null}+{q.cc} CC
                      </span>
                      <span className={styles.bar} aria-hidden>
                        <i style={{ width: `${pct.toFixed(0)}%` }} />
                      </span>
                      <span className={styles.questCount}>{`${nf.format(q.progress)}/${nf.format(q.goal)}`}</span>
                    </li>
                  );
                })}
              </ul>
              <p className={styles.today} data-tip={tc.playHint}>
                {tc.today(credits.today.minutes, credits.today.cc, PLAY_DAY_CAP)}
              </p>
            </div>
          </section>
        )}

        <section className={styles.shelf} aria-labelledby="ach-shelf">
          <div className={styles.head}>
            <h2 id="ach-shelf">{t.shelf}</h2>
            <span>{t.shelfHint(shelf.length, SHELF_MAX)}</span>
          </div>
          <div className={styles.slots}>
            {Array.from({ length: SHELF_MAX }, (_, i) => {
              const key = shelf[i];
              const a = key ? artOf(key) : null;
              if (!a) return <span key={`e${i}`} className={styles.slot} data-empty />;
              return (
                <button key={key} type="button" className={styles.slot} data-tip={t.remove} onClick={() => toggle(key)}>
                  <Art html={a.html} size={56} />
                  <span className={styles.slotName}>{a.name}</span>
                  {a.sub && <span className={styles.slotSub}>{a.sub}</span>}
                </button>
              );
            })}
          </div>
          <p className={styles.note} role="status">
            {note ?? (shelf.length === 0 ? t.shelfEmpty : "")}
          </p>
        </section>

        <section aria-labelledby="ach-game">
          <div className={styles.head}>
            <h2 id="ach-game">{t.game}</h2>
            <span>{t.gameHint}</span>
          </div>
          <div className={styles.grid}>{TROPHIES.filter((x) => x.source === "game").map(card)}</div>
        </section>

        <section aria-labelledby="ach-cubby">
          <div className={styles.head}>
            <h2 id="ach-cubby">{t.cubby}</h2>
            <span>{t.cubbyHint}</span>
          </div>
          <div className={styles.grid}>{TROPHIES.filter((x) => x.source === "cubby").map(card)}</div>
        </section>

        {specials.length > 0 && (
          <section aria-labelledby="ach-specials">
            <div className={styles.head}>
              <h2 id="ach-specials">{t.specials}</h2>
            </div>
            <div className={styles.grid}>
              {specials.map((s) => {
                const on = shelf.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={styles.card}
                    data-on={on || undefined}
                    aria-pressed={on}
                    data-tip={on ? t.remove : t.add}
                    onClick={() => toggle(s.id)}
                  >
                    <Art html={specialArt(s)} size={56} />
                    <div className={styles.info}>
                      <div className={styles.name}>
                        <b>{s.name[lang]}</b>
                      </div>
                      <p className={styles.value}>{s.desc[lang]}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
      <AnimatePresence>{dressing && <CosmeticsDialog onClose={() => setDressing(false)} />}</AnimatePresence>
    </PageLayout>
  );
}
