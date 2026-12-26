import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Check, ChevronDown, Copy, Link2, Loader2, RotateCcw, Send } from "lucide-react";
import { api, errorMessage, type AccessView, type Instance, type InviteLinks, type Route } from "../../lib/api";
import { EVENT_INVITE_SHORT, listen } from "../../lib/events";
import { useT } from "../../i18n";
import { useMotionRules } from "../../lib/motion";
import { useAppStore, useSelected, useServerStatus } from "../../store/appStore";
import { useProfile } from "../../store/profileStore";
import { useFriends } from "../../store/friendsStore";
import { PersonAvatar } from "../../ui/Avatar";
import { presenceLine, sortFriends } from "../friends/friendsLib";
import { Button } from "../../ui/Button";
import { CodeDisplay } from "../../ui/CodeCells";
import { Dialog } from "../../ui/Dialog";
import { IconButton } from "../../ui/IconButton";
import { WorldSection } from "../world/WorldSection";
import { Toggle } from "../../ui/Toggle";
import { useConnection } from "./useConnection";
import { useScrollFade } from "../../ui/useScrollFade";
import { SharedCard } from "../players/SharedCard";
import styles from "./ConnectionSheet.module.css";

/** "Kopyalandı" bir süre görünür. */
function useCopied<T extends string>() {
  const [copied, setCopied] = useState<T | null>(null);
  const copy = async (what: T, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 1600);
  };
  return [copied, copy] as const;
}

function Address({ address }: { address: string }) {
  const [copied, copy] = useCopied<"address">();
  const tt = useT();
  return (
    <div className={styles.address}>
      <span className={styles.addressText}>{address}</span>
      <IconButton
        icon={copied ? Check : Copy}
        size="sm"
        variant="ghost"
        label={copied ? tt.common.copied : tt.connection.copy}
        tipLive
        onClick={() => copy("address", address)}
      />
    </div>
  );
}

/**
 * Davetin kendisi: arkadaşın kodu Cubby'de Katıl'a yazar ya da linke tıklar; modem ayarı gerekmez.
 * Kod davet sunucusundan alınır; ulaşılamazsa "Tekrar dene".
 */
function Invite({ id }: { id: string }) {
  const replaceInstance = useAppStore((s) => s.replaceInstance);
  const [links, setLinks] = useState<InviteLinks | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, copy] = useCopied<"code" | "link">();
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tt = useT();
  const t = tt.connection;

  const got = useCallback(
    (l: InviteLinks) => {
      setLinks(l);
      // Ana ekrandaki davet kartı da kodu göstersin.
      if (l.short) api.getInstance(id).then(replaceInstance).catch(() => {});
    },
    [id, replaceInstance],
  );

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    api
      .createInvite(id)
      .then(got)
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [id, got]);

  useEffect(() => {
    setLinks(null);
    load();
  }, [load]);

  // Süresi dolmuş kod arkada yenilenirse panel de güncellenir.
  useEffect(() => {
    let off: (() => void) | undefined;
    let live = true;
    void listen<{ id: string; links: InviteLinks }>(EVENT_INVITE_SHORT, (e) => {
      if (e.payload.id === id) got(e.payload.links);
    }).then((u) => (live ? (off = u) : u()));
    return () => {
      live = false;
      off?.();
    };
  }, [id, got]);

  const reset = async () => {
    setError(null);
    try {
      got(await api.resetInvite(id));
      setConfirmReset(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const failed = !loading && !links?.short;

  return (
    <section className={styles.invite}>
      <CodeDisplay code={links?.short ?? null} label={t.inviteCode} />
      <p className={styles.inviteHint}>{failed ? t.shortFailed : t.inviteHint}</p>
      <div className={styles.inviteActions}>
        {failed ? (
          <Button variant="primary" icon={RotateCcw} onClick={load}>
            {t.retryShort}
          </Button>
        ) : (
          <>
            <Button
              variant="primary"
              icon={copied === "code" ? Check : Copy}
              disabled={!links?.short}
              onClick={() => links?.short && copy("code", links.short)}
            >
              {copied === "code" ? tt.common.copied : t.copyCode}
            </Button>
            <Button
              icon={copied === "link" ? Check : Link2}
              disabled={!links?.web}
              onClick={() => links?.web && copy("link", links.web)}
            >
              {copied === "link" ? tt.common.copied : t.copyLink}
            </Button>
          </>
        )}
      </div>
      {links?.short && (
        <button type="button" className={styles.quiet} onClick={() => setConfirmReset(true)}>
          <RotateCcw size={13} aria-hidden /> {t.resetInvite}
        </button>
      )}
      {error && <p className={styles.error}>{error}</p>}
      <AnimatePresence>
        {confirmReset && (
          <Dialog
            title={t.resetInvite}
            onClose={() => setConfirmReset(false)}
            actions={
              <>
                <Button variant="ghost" onClick={() => setConfirmReset(false)}>
                  {tt.common.cancel}
                </Button>
                <Button variant="danger" onClick={reset}>
                  {t.reset}
                </Button>
              </>
            }
          >
            <p>{t.resetText}</p>
          </Dialog>
        )}
      </AnimatePresence>
    </section>
  );
}

/** "Profilimde göster": yalnız bu cihazın hesabı varsa ve dünyanın kısa kodu alındıysa. */
function ProfileListing({ instance }: { instance: Instance }) {
  const replaceInstance = useAppStore((s) => s.replaceInstance);
  const account = useProfile((s) => s.state?.account ?? null);
  const applyProfile = useProfile((s) => s.apply);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const all = useT();
  const t = all.connection;

  if (!account || !instance.shortInvite || instance.shared?.role === "member") return null;
  const listed = !!instance.showOnProfile;

  const guard = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const set = (on: boolean) => guard(async () => replaceInstance(await api.setProfileListed(instance.id, on)));
  // Profil sayfasındaki "Herkese aç" ile aynı işlem; Ayarlar'a gönderip aratmaz.
  const makePublic = () => guard(async () => applyProfile(await api.profileUpdate({ public: true })));

  return (
    <section className={styles.listing}>
      <Toggle
        checked={listed}
        onChange={set}
        disabled={busy}
        label={t.showOnProfile}
        description={t.showOnProfileText}
      />
      {listed && !account.profilePublic && (
        <p className={styles.hint}>
          {t.profilePrivate}{" "}
          <button type="button" className={styles.link} disabled={busy} onClick={makePublic}>
            {all.profilePage.makePublic}
          </button>
        </p>
      )}
      {error && <p className={styles.error}>{error}</p>}
    </section>
  );
}

/** "Arkadaşını davet et": çevrimiçi arkadaşlar, tek tıkla davet (yalnız hesap varsa). */
function InviteFriends({ instance }: { instance: Instance }) {
  const account = useProfile((s) => s.state?.account ?? null);
  const view = useFriends((s) => s.view);
  const setPage = useAppStore((s) => s.setPage);
  const [busy, setBusy] = useState<string | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const t = useT().friends;

  if (!account || !view?.account || instance.shared?.role === "member") return null;
  const online = sortFriends(view.friends).filter((f) => f.presence);

  const invite = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await api.friendInvite(id, instance.id);
      setSent((s) => [...s, id]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className={styles.friends}>
      <div className={styles.friendsHead}>
        <h3>{t.inviteFriends}</h3>
        <button type="button" className={styles.quiet} onClick={() => setPage("friends")}>
          {t.openFriends}
        </button>
      </div>
      {online.length === 0 ? (
        <p className={styles.hint}>{view.friends.length ? t.noOnline : t.empty}</p>
      ) : (
        <>
          <p className={styles.hint}>{t.inviteFriendsText}</p>
          {online.map((f) => (
            <div key={f.id} className={styles.friend}>
              <PersonAvatar avatar={f.avatar} size={28} />
              <div className={styles.friendWho}>
                <strong>{f.name || `@${f.handle}`}</strong>
                <span>{presenceLine(f)}</span>
              </div>
              {sent.includes(f.id) ? (
                <span className={styles.sent}>
                  <Check size={13} aria-hidden /> {t.invited}
                </span>
              ) : (
                <Button size="sm" icon={Send} loading={busy === f.id} disabled={!!busy} onClick={() => invite(f.id)}>
                  {t.invite}
                </Button>
              )}
            </div>
          ))}
        </>
      )}
      {error && <p className={styles.error}>{error}</p>}
    </section>
  );
}

/**
 * "İnternete aç" şimdilik kapalı (arka uçta da net::INTERNET_ENABLED). Cubby'si olmayanlar için
 * genel çözüm gelince yeniden açılacak; o zamana kadar uzaktaki arkadaş Cubby ile davetle girer.
 */
const INTERNET = false;

/** Modem üzerinden açılan adres (UPnP) ya da neden açılamadığı. */
function RouterAddress({ id, route }: { id: string; route: Route }) {
  const t = useT().connection;
  const setConnection = useAppStore((s) => s.setConnection);
  const [howTo, setHowTo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowFirewall = async () => {
    setBusy(true);
    setError(null);
    try {
      setConnection(id, await api.netAllowFirewall(id));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  if (route.state === "working") {
    return (
      <p className={styles.working}>
        <Loader2 size={15} className={styles.spin} aria-hidden />
        {t.checkingRouter}
      </p>
    );
  }
  if (route.state === "ok" && route.address) {
    return (
      <>
        <Address address={route.address} />
        {route.reachable === true && (
          <p className={styles.reachable}>
            <Check size={14} aria-hidden /> {t.reachable}
          </p>
        )}
        {route.reachable === false && (
          <div className={styles.warn}>
            <AlertTriangle size={15} aria-hidden />
            <span>
              {route.firewall === false ? t.unreachableFirewall : t.unreachable}{" "}
              {route.firewall === false && (
                <button type="button" className={styles.link} disabled={busy} onClick={allowFirewall}>
                  {t.allowFirewall}
                </button>
              )}
            </span>
          </div>
        )}
        {error && <p className={styles.error}>{error}</p>}
        <p className={styles.hint}>{t.routerHint}</p>
      </>
    );
  }
  if (route.state === "error") {
    // "UPnP'yi aç" ipucu yalnız modem bulunamadıysa; çift NAT ve CGNAT'ta işe yaramaz.
    const upnpTip = !route.reason || route.reason === "noGateway";
    const tip = route.reason === "doubleNat" ? t.doubleNatTip : route.reason === "cgnat" ? t.cgnatTip : null;
    return (
      <>
        <p className={styles.hint}>
          {route.message}{" "}
          {upnpTip && (
            <button type="button" className={styles.link} onClick={() => setHowTo((v) => !v)} aria-expanded={howTo}>
              {t.howToOpen}
            </button>
          )}
        </p>
        {tip && <p className={styles.hint}>{tip}</p>}
        {upnpTip && howTo && (
          <p className={styles.hint}>
            {t.upnpTipBefore}
            <b>UPnP</b>
            {t.upnpTipAfter}
          </p>
        )}
        <p className={styles.hint}>{t.orInstallCubby}</p>
      </>
    );
  }
  return null;
}

/**
 * Cubby'si olmayan arkadaş için: Minecraft'ta Sunucu Ekle'ye yazılacak adres (aynı ev ya da modem
 * üzerinden internet). Kapalı başlar; internete açıksa açık gelir.
 */
function WithoutCubby({ id }: { id: string }) {
  const m = useMotionRules();
  const openSheet = useAppStore((s) => s.openSheet);
  const setConnection = useAppStore((s) => s.setConnection);
  const status = useServerStatus(id);
  const view = useConnection(id);
  const [open, setOpen] = useState(false);
  const [access, setAccess] = useState<AccessView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useT().connection;

  useEffect(() => {
    if (view?.internet) setOpen(true);
  }, [view?.internet]);

  useEffect(() => {
    if (!open) return;
    api.worldAccess(id).then(setAccess).catch(() => setAccess(null));
  }, [open, id]);

  const setInternet = async (on: boolean) => {
    setBusy(true);
    setError(null);
    try {
      setConnection(id, await api.setInternet(id, on));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!view) return null;
  const openToEveryone = access && !access.offlineMode && !access.whitelistEnabled;

  return (
    <section className={styles.more}>
      <button type="button" className={styles.moreHead} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span>
          <b>{t.withoutCubby}</b>
          <span className={styles.hint}>{t.withoutCubbyText}</span>
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={m.turn}>
          <ChevronDown size={18} aria-hidden />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className={styles.moreBody}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={m.fold}
          >
            <div className={styles.moreInner}>
              <div className={styles.group}>
                <span className={styles.groupTitle}>{t.sameHome}</span>
                {view.lan ? <Address address={view.lan} /> : <p className={styles.hint}>{t.noLan}</p>}
                {!INTERNET && <p className={styles.hint}>{t.elsewhereInstall}</p>}
              </div>

              {INTERNET && (
              <div className={styles.group}>
                <Toggle
                  checked={view.internet}
                  onChange={setInternet}
                  disabled={busy}
                  label={t.openInternet}
                  description={t.openInternetText}
                />
                {error && <p className={styles.error}>{error}</p>}
                <AnimatePresence initial={false}>
                  {view.internet && (
                    <motion.div className={styles.group} variants={m.item} initial="hidden" animate="show" exit="exit">
                      {status === "running" ? (
                        <RouterAddress id={id} route={view.direct} />
                      ) : (
                        <p className={styles.hint}>{t.startToOpen}</p>
                      )}
                      {openToEveryone && (
                        <div className={styles.warn}>
                          <AlertTriangle size={15} aria-hidden />
                          <span>
                            {t.whitelistOff}{" "}
                            <button type="button" className={styles.link} onClick={() => openSheet("players")}>
                              {t.turnOnWhitelist}
                            </button>
                          </span>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** Arkadaşını davet et: önce kod; Cubby'si olmayanlar için adresler katlanmış altta. */
export function ConnectionSheet() {
  const fade = useScrollFade();
  const open = useAppStore((s) => s.sheet === "connection");
  const instance = useSelected();

  return (
    <WorldSection open={open && !!instance}>
      {instance && (
        <div ref={fade} className={styles.scroll}>
          <Invite id={instance.id} />
          <InviteFriends instance={instance} />
          <ProfileListing instance={instance} />
          {/* Ortak dünya: arkadaşlar sen yokken dünyayı kendi bilgisayarında açar (paylaşma işi). */}
          <SharedCard instance={instance} />
          <WithoutCubby id={instance.id} />
        </div>
      )}
    </WorldSection>
  );
}
