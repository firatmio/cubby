import { useEffect, useMemo, useState } from "react";
import { Check, Lock } from "lucide-react";
import { useLang, useT } from "../../i18n";
import type { Equipped } from "../../lib/api";
import { useCredits } from "../../store/creditsStore";
import { useEmblems } from "../../store/emblemsStore";
import { useProfile } from "../../store/profileStore";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { NameTag } from "../../ui/Cosmetic";
import { Dialog } from "../../ui/Dialog";
import { PillTabs } from "../../ui/PillTabs";
import { COSMETICS, type CosmeticDef, type Slot } from "../../../web/lib/cosmetics-data";
import { meets } from "../../../web/lib/cosmetics";
import { SPECIALS, TIERS, TROPHIES } from "../../../web/lib/emblems-data";
import styles from "./CosmeticsDialog.module.css";

/** Sunucunun `[kod] metin` hatasından metin. */
const errText = (e: string) => e.replace(/^\[[a-z_]+\]\s*/, "");

/**
 * Profilin görünümü: çerçeve, isim rengi, unvan. Her eşya canlı önizlenir; sahip olunan giyilir,
 * olunmayan CC ile alınır (onayla). Koşullu eşyada koşul yazar.
 */
export function CosmeticsDialog({ onClose }: { onClose: () => void }) {
  const t = useT().credits;
  const lang = useLang((s) => s.lang);
  const account = useProfile((s) => s.state?.account);
  const emblems = useEmblems((s) => s.view);
  const loadEmblems = useEmblems((s) => s.load);
  const { view, load, buy, equip } = useCredits();
  const [slot, setSlot] = useState<Slot>("frame");
  // Önizlenen (tıklanan) eşya; giyilmeden de görünür.
  const [hover, setHover] = useState<Partial<Record<Slot, string | null>>>({});
  const [asking, setAsking] = useState<CosmeticDef | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    load();
    if (!emblems) loadEmblems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const state = emblems ?? { progress: {}, specials: [], shelf: [] };
  const owned = useMemo(() => new Set(view?.owned ?? []), [view]);
  const equipped: Equipped = view?.equipped ?? account?.equipped ?? {};
  const shown: Equipped = { ...equipped };
  for (const s of ["frame", "color", "title"] as Slot[]) {
    if (hover[s] !== undefined) {
      if (hover[s]) shown[s] = hover[s]!;
      else delete shown[s];
    }
  }

  if (!account) return null;
  const balance = view?.balance ?? 0;

  const requirement = (c: CosmeticDef): string | null => {
    if (!c.requires || meets(c.requires, state)) return null;
    if ("special" in c.requires) {
      const id = c.requires.special;
      return t.needSpecial(SPECIALS.find((s) => s.id === id)?.name[lang] ?? id);
    }
    const { trophy, tier } = c.requires;
    return t.needTier(TROPHIES.find((x) => x.id === trophy)?.name[lang] ?? trophy, TIERS[tier].name[lang]);
  };

  // Bedava rozet eşyaları yalnız sahibine görünür; diğerleri herkese (koşuluyla).
  const items = COSMETICS.filter((c) => c.slot === slot && (c.price > 0 || owned.has(c.id)));

  const wear = async (id: string | null) => {
    setBusy(id ?? "none");
    setNote(null);
    const e = await equip(slot, id);
    setBusy(null);
    if (e) setNote(errText(e));
    else setHover((h) => ({ ...h, [slot]: undefined }));
  };

  const confirmBuy = async () => {
    const c = asking;
    if (!c) return;
    setBusy(c.id);
    setNote(null);
    const e = await buy(c.id);
    setAsking(null);
    if (e) {
      setBusy(null);
      setNote(errText(e));
      return;
    }
    // Alınan eşya hemen giyilir.
    const e2 = await equip(c.slot, c.id);
    setBusy(null);
    if (e2) setNote(errText(e2));
    else setHover((h) => ({ ...h, [c.slot]: undefined }));
  };

  const preview = (c: CosmeticDef | null) => {
    if (slot === "frame") return <Avatar profile={account} size={48} frame={c?.id ?? null} />;
    if (slot === "color")
      return (
        <span className={styles.namePreview}>
          <NameTag name={account.displayName} equipped={c ? { color: c.id } : {}} />
        </span>
      );
    return <span className={styles.titlePreview}>{c ? c.name[lang] : "—"}</span>;
  };

  const tile = (c: CosmeticDef | null) => {
    const id = c?.id ?? null;
    const on = (equipped[slot] ?? null) === id;
    const has = !c || owned.has(c.id);
    const req = c ? requirement(c) : null;
    const short = c && !has && !req ? c.price - balance : 0;
    const selected = (hover[slot] !== undefined ? hover[slot] : (equipped[slot] ?? null)) === id;
    let status: string;
    if (!c) status = "";
    else if (has) status = c.price === 0 ? t.free : "";
    else if (req) status = req;
    else if (short > 0) status = t.short(short);
    else status = t.cc(String(c.price));
    return (
      <div key={id ?? "none"} className={styles.tile} data-on={on || undefined} data-selected={selected || undefined}>
        <button type="button" className={styles.look} onClick={() => setHover((h) => ({ ...h, [slot]: id }))} aria-pressed={selected}>
          <span className={styles.art}>{preview(c)}</span>
          <span className={styles.name}>{c ? c.name[lang] : t.none}</span>
          {status && (
            <span className={styles.status} data-locked={req ? true : undefined}>
              {req && <Lock size={11} aria-hidden />}
              {status}
            </span>
          )}
        </button>
        {on ? (
          <span className={styles.wearing}>
            <Check size={13} aria-hidden />
            {t.wearing}
          </span>
        ) : has ? (
          <Button size="sm" variant="ghost" loading={busy === (id ?? "none")} disabled={!!busy} onClick={() => wear(id)}>
            {c ? t.wear : t.takeOff}
          </Button>
        ) : (
          <Button size="sm" variant="secondary" disabled={!!busy || !!req || short > 0} onClick={() => setAsking(c)}>
            {t.buy(c!.price)}
          </Button>
        )}
      </div>
    );
  };

  return (
    <>
      <Dialog
        title={t.appearanceTitle}
        onClose={onClose}
        wide
        actions={
          <>
            <span className={styles.balance}>{t.cc(new Intl.NumberFormat(lang).format(balance))}</span>
            <Button variant="primary" onClick={onClose}>
              {t.close}
            </Button>
          </>
        }
      >
        <div className={styles.me}>
          <Avatar profile={account} size={64} frame={shown.frame ?? null} />
          <div className={styles.meText}>
            <span className={styles.meName}>
              <NameTag name={account.displayName} equipped={shown} title />
            </span>
            <span className={styles.meHint}>{t.preview}</span>
          </div>
        </div>
        <PillTabs
          tabs={[
            { id: "frame" as Slot, label: t.tabFrame },
            { id: "color" as Slot, label: t.tabColor },
            { id: "title" as Slot, label: t.tabTitle },
          ]}
          active={slot}
          onChange={setSlot}
        />
        <div className={styles.grid}>
          {tile(null)}
          {items.map(tile)}
        </div>
        <p className={styles.note} role="status">
          {note ?? ""}
        </p>
      </Dialog>
      {asking && (
        <Dialog
          title={t.confirmTitle(asking.name[lang])}
          onClose={() => setAsking(null)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setAsking(null)} disabled={!!busy}>
                {t.cancel}
              </Button>
              <Button variant="primary" loading={busy === asking.id} onClick={confirmBuy}>
                {t.confirm}
              </Button>
            </>
          }
        >
          <p>{t.confirmText(asking.price, balance - asking.price)}</p>
        </Dialog>
      )}
    </>
  );
}
