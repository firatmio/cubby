import { useEffect, useMemo, useState } from "react";
import { Check, ShoppingBag } from "lucide-react";
import { useLang, useT } from "../../i18n";
import type { Equipped } from "../../lib/api";
import { useAppStore } from "../../store/appStore";
import { useCatalog } from "../../store/catalogStore";
import { useCredits } from "../../store/creditsStore";
import { useEmblems } from "../../store/emblemsStore";
import { useProfile } from "../../store/profileStore";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { NameTag } from "../../ui/Cosmetic";
import { Dialog } from "../../ui/Dialog";
import { PillTabs } from "../../ui/PillTabs";
import { SkinFlat } from "../../ui/SkinFlat";
import { artUrl } from "../../lib/cosmeticArt";
import { COSMETICS, type CosmeticDef, type Slot } from "../../../web/lib/cosmetics-data";
import { errText } from "../store/shop";
import styles from "./CosmeticsDialog.module.css";

/**
 * Profilin görünümü: sahip olunan çerçeve, isim rengi, unvan, skin ve pelerinler giyilir; her eşya
 * canlı önizlenir. Alışveriş Mağaza sayfasında.
 */
export function CosmeticsDialog({ onClose }: { onClose: () => void }) {
  const t = useT().credits;
  const lang = useLang((s) => s.lang);
  useCatalog((s) => s.version);
  const account = useProfile((s) => s.state?.account);
  const emblems = useEmblems((s) => s.view);
  const loadEmblems = useEmblems((s) => s.load);
  const setPage = useAppStore((s) => s.setPage);
  const { view, load, equip } = useCredits();
  const [slot, setSlot] = useState<Slot>("frame");
  // Önizlenen (tıklanan) eşya; giyilmeden de görünür.
  const [hover, setHover] = useState<Partial<Record<Slot, string | null>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    load();
    if (!emblems) loadEmblems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const owned = useMemo(() => new Set(view?.owned ?? []), [view]);
  const equipped: Equipped = view?.equipped ?? account?.equipped ?? {};
  const shown: Equipped = { ...equipped };
  for (const s of ["frame", "color", "title", "skin", "cape"] as Slot[]) {
    if (hover[s] !== undefined) {
      if (hover[s]) shown[s] = hover[s]!;
      else delete shown[s];
    }
  }

  if (!account) return null;
  const balance = view?.balance ?? 0;

  // Yalnız sahip olunanlar; alışveriş Mağaza'da.
  const items = COSMETICS.filter((c) => c.slot === slot && owned.has(c.id));

  const wear = async (id: string | null) => {
    setBusy(id ?? "none");
    setNote(null);
    const e = await equip(slot, id);
    setBusy(null);
    if (e) setNote(errText(e));
    else setHover((h) => ({ ...h, [slot]: undefined }));
  };

  const preview = (c: CosmeticDef | null) => {
    if (c && (c.slot === "skin" || c.slot === "cape")) {
      const src = artUrl(c.art);
      return src ? <SkinFlat src={src} kind={c.slot} slim={c.slot === "skin" && c.model === "slim"} height={56} /> : null;
    }
    if (slot === "skin" || slot === "cape") return <span className={styles.titlePreview}>—</span>;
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
    const selected = (hover[slot] !== undefined ? hover[slot] : (equipped[slot] ?? null)) === id;
    const status = c && c.price === 0 && !c.event ? t.free : "";
    return (
      <div key={id ?? "none"} className={styles.tile} data-on={on || undefined} data-selected={selected || undefined}>
        <button type="button" className={styles.look} onClick={() => setHover((h) => ({ ...h, [slot]: id }))} aria-pressed={selected}>
          <span className={styles.art}>{preview(c)}</span>
          <span className={styles.name}>{c ? c.name[lang] : t.none}</span>
          {status && <span className={styles.status}>{status}</span>}
        </button>
        {on ? (
          <span className={styles.wearing}>
            <Check size={13} aria-hidden />
            {t.wearing}
          </span>
        ) : (
          <Button size="sm" variant="ghost" loading={busy === (id ?? "none")} disabled={!!busy} onClick={() => wear(id)}>
            {c ? t.wear : t.takeOff}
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
            <Button
              variant="ghost"
              icon={ShoppingBag}
              onClick={() => {
                onClose();
                setPage("store");
              }}
            >
              {t.goStore}
            </Button>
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
            { id: "skin" as Slot, label: t.tabSkin },
            { id: "cape" as Slot, label: t.tabCape },
          ]}
          active={slot}
          onChange={setSlot}
        />
        <div className={styles.grid}>
          {tile(null)}
          {items.map(tile)}
        </div>
        {items.length === 0 && <p className={styles.emptyOwned}>{t.emptyOwned}</p>}
        <p className={styles.note} role="status">
          {note ?? ""}
        </p>
      </Dialog>
    </>
  );
}
