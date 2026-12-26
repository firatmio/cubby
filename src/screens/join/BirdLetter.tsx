import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { BIRD_BADGE, BIRD_TEXT } from "../../../web/lib/bird";
import { SHELF_MAX, SPECIALS } from "../../../web/lib/emblems-data";
import { specialArt } from "../../../web/lib/emblems";
import cover from "../../../web/public/site/kus.webp";
import { useLang } from "../../i18n";
import { api } from "../../lib/api";
import { useAppStore } from "../../store/appStore";
import { useCredits } from "../../store/creditsStore";
import { useEmblems } from "../../store/emblemsStore";
import { useProfile } from "../../store/profileStore";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Art } from "../achievements/Art";
import styles from "./BirdLetter.module.css";

const badge = specialArt(SPECIALS.find((s) => s.id === BIRD_BADGE)!);

/**
 * Videolardaki kod (`K7M-2QX`) yazılınca gelen kuş: bir kez "412 Gün" rozetini verir. Kart internetsiz de
 * açılır; rozet hesap ister, hesap yoksa açılınca kaldığı yerden alınır.
 */
export function BirdLetter({ onClose }: { onClose: () => void }) {
  const lang = useLang((s) => s.lang);
  const t = BIRD_TEXT[lang];
  const account = useProfile((s) => s.state?.account);
  const openWelcome = useProfile((s) => s.openWelcome);
  const welcome = useProfile((s) => s.welcome);
  const view = useEmblems((s) => s.view);
  const loadEmblems = useEmblems((s) => s.load);
  const setShelf = useEmblems((s) => s.setShelf);
  const setView = useAppStore((s) => s.setView);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Rozet istendi ama hesap yoktu. */
  const waiting = useRef(false);

  useEffect(() => {
    void loadEmblems();
  }, [loadEmblems, account?.id]);

  const has = !!account && !!view?.specials.includes(BIRD_BADGE);

  const take = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      const v = await api.emblemsBird();
      useEmblems.getState().setView(v);
      setFresh(true);
      void useCredits.getState().load();
    } catch (e) {
      console.error(e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (welcome || !waiting.current) return;
    // Hesap ekranı kapandı: hesap açıldıysa rozet alınır, vazgeçildiyse kart olduğu gibi kalır.
    waiting.current = false;
    if (account) void take();
  }, [welcome, account, take]);

  const press = () => {
    if (account) return void take();
    waiting.current = true;
    openWelcome("create");
  };

  const ownWorld = () => {
    onClose();
    setView("setup");
  };

  // Hesap ekranı açıkken kart onun önünde durmasın; kapanınca geri gelir.
  if (welcome) return <AnimatePresence propagate />;

  const shelf = view?.shelf ?? [];
  const canShelve = has && !shelf.includes(BIRD_BADGE) && shelf.length < SHELF_MAX;

  return (
    <AnimatePresence propagate>
      <Dialog
        title={has ? (fresh ? t.gotTitle : t.hadTitle) : t.title}
        onClose={onClose}
        cover={
          <div className={styles.cover}>
            <div className={styles.image}>
              <img src={cover} alt={t.alt} draggable={false} />
            </div>
            <div className={styles.badge}>
              <Art html={badge} size={92} />
            </div>
          </div>
        }
        actions={
          has ? (
            <>
              {canShelve && (
                <Button variant="ghost" onClick={() => void setShelf([...shelf, BIRD_BADGE])}>
                  {t.toShelf}
                </Button>
              )}
              <Button variant="primary" onClick={ownWorld}>
                {t.ownWorld}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={ownWorld}>
                {t.ownWorld}
              </Button>
              <Button variant="primary" loading={busy} onClick={press}>
                {t.take}
              </Button>
            </>
          )
        }
      >
        <p>{has ? (fresh ? t.gotText : t.hadText) : t.text}</p>
        {!account && <p>{t.needAccount}</p>}
        {failed && (
          <p className={styles.failed} role="alert">
            {t.failed}
          </p>
        )}
      </Dialog>
    </AnimatePresence>
  );
}
