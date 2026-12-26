import { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Check, Coins, Lock, Sparkles } from "lucide-react";
import { useLang, useT } from "../../i18n";
import { useAppStore } from "../../store/appStore";
import { useCatalog } from "../../store/catalogStore";
import { useCredits } from "../../store/creditsStore";
import { useEmblems } from "../../store/emblemsStore";
import { useProfile } from "../../store/profileStore";
import { artUrl, withBody } from "../../lib/cosmeticArt";
import { Avatar, avatarUrl } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { NameTag } from "../../ui/Cosmetic";
import { Dialog } from "../../ui/Dialog";
import { PageLayout } from "../../ui/PageLayout";
import { PillTabs } from "../../ui/PillTabs";
import { SkinFlat } from "../../ui/SkinFlat";
import { SkinViewer } from "../../ui/SkinViewer";
import { COSMETICS, cosmeticById, type CosmeticDef, type Slot } from "../../../web/lib/cosmetics-data";
import { onSale } from "../../../web/lib/cosmetics";
import { activeEvents } from "../../../web/lib/credits-data";
import { daysLeft, errText, eventOf, isReward, requirementText, shortDate, visibleInStore } from "./shop";
import styles from "./StorePage.module.css";

const ORDER: Slot[] = ["skin", "cape", "frame", "color", "title"];

/**
 * Mağaza: skinler, pelerinler ve profil görünümü CC ile. Üstte süren etkinlik (süreli satışlar ve
 * görevi), solda eşyalar, sağda seçilenin önizlemesi ve alma/giyme.
 */
export function StorePage() {
  const t = useT().store;
  const tc = useT().credits;
  const lang = useLang((s) => s.lang);
  // Siteden yeni katalog gelince liste yeniden çizilsin.
  useCatalog((s) => s.version);
  const page = useAppStore((s) => s.page);
  const setPage = useAppStore((s) => s.setPage);
  const account = useProfile((s) => s.state?.account);
  const web = useProfile((s) => s.state?.web ?? null);
  const emblems = useEmblems((s) => s.view);
  const loadEmblems = useEmblems((s) => s.load);
  const { view, load, buy, equip } = useCredits();
  const [slot, setSlot] = useState<Slot>("skin");
  const [picked, setPicked] = useState<string | null>(null);
  const [asking, setAsking] = useState<CosmeticDef | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Skin giyilmemişken önizlemedeki karakter: kendi avatarın, gövdesi tamamlanmış.
  const [own, setOwn] = useState<string | null>(null);
  const ownUrl = account ? avatarUrl(account.avatar, account.id, account.avatarVersion, web) : null;
  useEffect(() => {
    if (!ownUrl) return;
    let gone = false;
    withBody(ownUrl).then((u) => !gone && setOwn(u));
    return () => {
      gone = true;
    };
  }, [ownUrl]);

  useEffect(() => {
    if (page !== "store") return;
    load();
    if (!emblems) loadEmblems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const state = emblems ?? { progress: {}, specials: [], shelf: [] };
  const owned = useMemo(() => new Set(view?.owned ?? []), [view]);
  const equipped = view?.equipped ?? account?.equipped ?? {};
  const balance = view?.balance ?? 0;
  // Sunucunun saati: süreli satış cihazın saatine göre şaşmasın.
  const now = view?.now ?? Date.now();
  const nf = new Intl.NumberFormat(lang);

  if (!account) {
    return (
      <PageLayout title={t.title} subtitle={t.subtitle}>
        <p className={styles.empty}>{tc.error}</p>
      </PageLayout>
    );
  }

  const items = COSMETICS.filter((c) => c.slot === slot && visibleInStore(c, owned, now));
  const sel = (picked && cosmeticById(picked)?.slot === slot ? cosmeticById(picked) : undefined) ?? undefined;

  const statusOf = (c: CosmeticDef): { text: string; tone?: "owned" | "on" | "locked" } => {
    if (equipped[c.slot] === c.id) return { text: t.wearing, tone: "on" };
    if (owned.has(c.id)) return { text: t.owned, tone: "owned" };
    const req = requirementText(c, state, lang, tc);
    if (req) return { text: req, tone: "locked" };
    if (isReward(c)) return { text: t.eventOnly, tone: "locked" };
    if (!onSale(c, now)) return { text: t.closed, tone: "locked" };
    return { text: tc.cc(nf.format(c.price)) };
  };

  // Önizleme: seçili eşya, yoksa giyilen; skin yoksa kendi avatarının skin'i.
  const skinDef = cosmeticById((slot === "skin" ? sel?.id : undefined) ?? equipped.skin ?? "");
  const capeDef = cosmeticById((slot === "cape" ? sel?.id : undefined) ?? equipped.cape ?? "");
  const skinSrc = skinDef?.slot === "skin" ? artUrl(skinDef.art) : own;
  const capeSrc = capeDef?.slot === "cape" ? artUrl(capeDef.art) : null;
  const shown = {
    ...equipped,
    ...(sel && (sel.slot === "frame" || sel.slot === "color" || sel.slot === "title") ? { [sel.slot]: sel.id } : {}),
  };

  const wear = async (c: CosmeticDef, on: boolean) => {
    setBusy(true);
    setNote(null);
    const e = await equip(c.slot, on ? c.id : null);
    setBusy(false);
    if (e) setNote(errText(e));
  };

  const confirmBuy = async () => {
    const c = asking;
    if (!c) return;
    setBusy(true);
    setNote(null);
    const e = await buy(c.id);
    setAsking(null);
    if (e) {
      setBusy(false);
      setNote(errText(e));
      return;
    }
    // Alınan eşya hemen giyilir.
    const e2 = await equip(c.slot, c.id);
    setBusy(false);
    if (e2) setNote(errText(e2));
  };

  const art = (c: CosmeticDef, big = false) => {
    if (c.slot === "skin" || c.slot === "cape") {
      const src = artUrl(c.art);
      return src ? <SkinFlat src={src} kind={c.slot} slim={c.slot === "skin" && c.model === "slim"} height={big ? 128 : 88} /> : null;
    }
    if (c.slot === "frame") return <Avatar profile={account} size={big ? 72 : 52} frame={c.id} />;
    if (c.slot === "color") return <NameTag name={account.displayName} equipped={{ color: c.id }} />;
    return <span className={styles.titleArt}>{c.name[lang]}</span>;
  };

  const action = (c: CosmeticDef) => {
    const st = statusOf(c);
    if (st.tone === "on")
      return (
        <Button variant="ghost" loading={busy} onClick={() => wear(c, false)}>
          {tc.takeOff}
        </Button>
      );
    if (st.tone === "owned")
      return (
        <Button variant="primary" loading={busy} onClick={() => wear(c, true)}>
          {tc.wear}
        </Button>
      );
    if (st.tone === "locked") return null;
    const short = c.price - balance;
    return (
      <>
        <Button variant="primary" icon={Coins} disabled={busy || short > 0} onClick={() => setAsking(c)}>
          {tc.buy(c.price)}
        </Button>
        {short > 0 && <p className={styles.short}>{tc.short(short)}</p>}
      </>
    );
  };

  const events = activeEvents(now);
  const eventViews = view?.events ?? [];

  const pick = (c: CosmeticDef) => {
    setSlot(c.slot);
    setPicked(c.id);
    setNote(null);
  };

  return (
    <PageLayout
      title={t.title}
      subtitle={t.subtitle}
      actions={
        <span className={styles.balance} data-tip={tc.balanceHint} data-tip-side="bottom">
          <Coins size={14} aria-hidden />
          {tc.cc(nf.format(balance))}
        </span>
      }
    >
      <div className={styles.stack}>
        {events.map((e) => {
          const ev = eventViews.find((x) => x.id === e.id);
          const sale = COSMETICS.filter((c) => c.event === e.id && !isReward(c) && onSale(c, now));
          const reward = e.quest ? cosmeticById(e.quest.reward) : undefined;
          const q = ev?.quest;
          const pct = q ? Math.min(100, (q.progress / q.goal) * 100) : 0;
          return (
            <section key={e.id} className={styles.event} aria-labelledby={`ev-${e.id}`}>
              <div className={styles.eventHead}>
                <span className={styles.eventTag}>
                  <Sparkles size={13} aria-hidden />
                  {t.event}
                </span>
                <h2 id={`ev-${e.id}`}>{e.name[lang]}</h2>
                <span className={styles.eventLeft}>{t.daysLeft(daysLeft(e.to, now))}</span>
              </div>
              <div className={styles.eventBody}>
                {sale.length > 0 && (
                  <div className={styles.eventPart}>
                    <h3>{t.onSale}</h3>
                    <div className={styles.eventItems}>
                      {sale.map((c) => (
                        <button key={c.id} type="button" className={styles.eventItem} onClick={() => pick(c)}>
                          <span className={styles.eventArt}>{art(c)}</span>
                          <span className={styles.eventName}>{c.name[lang]}</span>
                          <span className={styles.eventPrice}>{statusOf(c).text}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {e.quest && reward && (
                  <div className={styles.eventPart}>
                    <h3>{t.eventQuest}</h3>
                    <button type="button" className={styles.questCard} data-done={q?.done || undefined} onClick={() => pick(reward)}>
                      <span className={styles.eventArt}>{art(reward)}</span>
                      <span className={styles.questText}>
                        <b>{e.quest.name[lang]}</b>
                        <span>{t.reward(reward.name[lang])}</span>
                        <span className={styles.bar} aria-hidden>
                          <i style={{ width: `${pct.toFixed(0)}%` }} />
                        </span>
                        <span className={styles.questCount}>
                          {q?.done ? (
                            <>
                              <Check size={13} aria-hidden /> {tc.done}
                            </>
                          ) : (
                            `${nf.format(q?.progress ?? 0)}/${nf.format(e.quest.goal)}`
                          )}
                        </span>
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </section>
          );
        })}

        <div className={styles.shop}>
          <div className={styles.list}>
            <PillTabs
              tabs={ORDER.map((s) => ({
                id: s,
                label: { skin: t.tabSkin, cape: t.tabCape, frame: t.tabFrame, color: t.tabColor, title: t.tabTitle }[s],
              }))}
              active={slot}
              onChange={(s) => {
                setSlot(s);
                setPicked(null);
                setNote(null);
              }}
            />
            <div className={styles.grid} data-slot={slot}>
              {items.map((c) => {
                const st = statusOf(c);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={styles.card}
                    aria-pressed={sel?.id === c.id}
                    data-tone={st.tone}
                    onClick={() => pick(c)}
                  >
                    <span className={styles.art}>{art(c)}</span>
                    <span className={styles.name}>{c.name[lang]}</span>
                    <span className={styles.status}>
                      {st.tone === "locked" && <Lock size={11} aria-hidden />}
                      {st.tone === "on" && <Check size={12} aria-hidden />}
                      {!st.tone && <Coins size={12} aria-hidden />}
                      {st.text}
                    </span>
                    {c.sale && onSale(c, now) && !owned.has(c.id) && (
                      <span className={styles.limited}>{t.limited(shortDate(c.sale.to, lang))}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <aside className={styles.preview} aria-live="polite">
            {slot === "skin" || slot === "cape" ? (
              <div className={styles.stage}>
                <SkinViewer
                  skin={skinSrc}
                  cape={capeSrc}
                  slim={skinDef?.slot === "skin" && skinDef.model === "slim"}
                  label={t.preview3d(sel?.name[lang] ?? account.displayName)}
                />
                <span className={styles.stageHint}>{skinDef?.slot === "skin" ? t.previewHint : t.noSkin}</span>
              </div>
            ) : (
              <div className={styles.me}>
                <Avatar profile={account} size={72} frame={shown.frame ?? null} />
                <span className={styles.meName}>
                  <NameTag name={account.displayName} equipped={shown} title />
                </span>
                <span className={styles.meHint}>{tc.preview}</span>
              </div>
            )}
            {sel ? (
              <div className={styles.detail}>
                <h2>{sel.name[lang]}</h2>
                <p className={styles.detailStatus} data-tone={statusOf(sel).tone}>
                  {statusOf(sel).text}
                </p>
                {sel.sale && onSale(sel, now) && <p className={styles.detailNote}>{t.limited(shortDate(sel.sale.to, lang))}</p>}
                {sel.event && <p className={styles.detailNote}>{eventOf(sel.event)?.name[lang]}</p>}
                <div className={styles.detailAction}>{action(sel)}</div>
              </div>
            ) : (
              <p className={styles.pick}>{t.pick}</p>
            )}
            {(slot === "skin" || slot === "cape") && <p className={styles.inGame}>{t.inGame}</p>}
            <p className={styles.note} role="status">
              {note ?? ""}
            </p>
            <button type="button" className={styles.link} onClick={() => setPage("achievements")}>
              {t.howToEarn}
            </button>
          </aside>
        </div>
      </div>

      <AnimatePresence>
        {asking && (
          <Dialog
            title={tc.confirmTitle(asking.name[lang])}
            onClose={() => setAsking(null)}
            actions={
              <>
                <Button variant="ghost" onClick={() => setAsking(null)} disabled={busy}>
                  {tc.cancel}
                </Button>
                <Button variant="primary" loading={busy} onClick={confirmBuy}>
                  {tc.confirm}
                </Button>
              </>
            }
          >
            <p>{tc.confirmText(asking.price, balance - asking.price)}</p>
          </Dialog>
        )}
      </AnimatePresence>
    </PageLayout>
  );
}
