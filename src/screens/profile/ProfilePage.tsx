import { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { ArrowRight, Check, ExternalLink, ImageIcon, Lock, Palette, Pencil, Sparkles, UserRound } from "lucide-react";
import { useLang, useT } from "../../i18n";
import { api, errorMessage, mediaUrl, openExternal, type Instance, type ProfileView } from "../../lib/api";
import { KIND_COLORS } from "../../lib/format";
import { useAppStore, useServerStatus } from "../../store/appStore";
import { useEmblems } from "../../store/emblemsStore";
import { useFriends } from "../../store/friendsStore";
import { useProfile } from "../../store/profileStore";
import { Avatar, avatarUrl } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/Card";
import { nameStyle, useTitle } from "../../ui/Cosmetic";
import { Dialog } from "../../ui/Dialog";
import { LoaderLogo } from "../../ui/LoaderLogo";
import { SHELF_MAX, SPECIALS, TIERS, TROPHIES } from "../../../web/lib/emblems-data";
import { specialArt, tierOf, trophyArt, type EmblemState } from "../../../web/lib/emblems";
import { Art } from "../achievements/Art";
import { EditProfile } from "../settings/ProfileCard";
import { CosmeticsDialog } from "./CosmeticsDialog";
import styles from "./ProfilePage.module.css";
import { RestoreAccount } from "../settings/RestoreAccount";

const EMPTY: EmblemState = { progress: {}, specials: [], shelf: [] };

/** Kısa kod sunucudaki biçimde: büyük harf, tiresiz. */
const codeOf = (i: Instance) => i.shortInvite?.code.toUpperCase().replace(/[\s-]/g, "") ?? null;

/** Kapak olabilecek dünyalar: profilde gösterilen, kısa kodu ve kapağı olan. */
const coverable = (listed: Instance[]) => listed.filter((i) => i.cover && codeOf(i));

/**
 * Kendi profilin (kenar çubuğunun altındaki kafa): üstte dünyanın kapağı, kafa kapağa taşar;
 * altında vitrin ve profilde gösterilen dünyalar, yanda sayılar. Sitedeki profilin masaüstü hâli.
 */
export function ProfilePage() {
  const all = useT();
  const t = all.profilePage;
  const lang = useLang((s) => s.lang);
  const page = useAppStore((s) => s.page);
  const setPage = useAppStore((s) => s.setPage);
  const openSettings = useAppStore((s) => s.openSettings);
  const instances = useAppStore((s) => s.instances);
  // Yalnız çalışan dünyaların kimlikleri (metin): konsol satırı profili yeniden çizmesin.
  const running = useAppStore((s) =>
    Object.keys(s.servers)
      .filter((id) => s.servers[id].status === "running")
      .join(" "),
  );
  const state = useProfile((s) => s.state);
  const openWelcome = useProfile((s) => s.openWelcome);
  const { view, load } = useEmblems();
  const friendsView = useFriends((s) => s.view);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [dressing, setDressing] = useState(false);

  const account = state?.account ?? null;
  const title = useTitle(account?.equipped);

  // Sayfa her açıldığında taze vitrin; arkadaş listesi hiç alınmadıysa bir kez.
  useEffect(() => {
    if (page !== "profile" || !account) return;
    load();
    if (!useFriends.getState().view) useFriends.getState().load(false).catch(() => {});
  }, [page, account?.id, load]);

  const listed = useMemo(() => instances.filter((i) => i.showOnProfile), [instances]);
  // Kapak (sitedekiyle aynı kural): seçilen dünya, yoksa açık olan, yoksa kapağı olan ilk dünya;
  // hiçbiri yoksa sitenin varsayılan kapağı.
  const live = listed.find((i) => running.split(" ").includes(i.id)) ?? null;
  const chosen = coverable(listed).find((i) => codeOf(i) === account?.profileCover) ?? null;
  const coverOf = chosen ?? (live?.cover ? live : (listed.find((i) => i.cover) ?? null));
  const coverImage = coverOf?.cover
    ? mediaUrl(`cover/${coverOf.id}`, coverOf.cover.version)
    : state?.web
      ? `${state.web}/site/kapak.webp`
      : null;

  const since = useMemo(
    () => (account ? new Intl.DateTimeFormat(lang, { month: "long", year: "numeric" }).format(account.createdAt * 1000) : ""),
    [account, lang],
  );

  if (!state) return <div className={styles.page} />;

  if (!account) {
    return (
      <div className={styles.page}>
        <div className={styles.empty}>
          <RestoreAccount />
          <EmptyState
            icon={UserRound}
            title={all.achievements.noAccountTitle}
            description={all.achievements.noAccountText}
            action={
              <div className={styles.row}>
                <Button variant="primary" onClick={() => openWelcome("create")}>
                  {all.friends.createProfile}
                </Button>
                <Button variant="ghost" onClick={() => openWelcome("pair")}>
                  {all.friends.haveAccount}
                </Button>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  const emblems = view ?? EMPTY;
  const got = view ? TROPHIES.reduce((n, tr) => n + tierOf(tr, emblems.progress[tr.id] ?? 0) + 1, 0) : null;
  const artOf = (key: string) => {
    const sp = SPECIALS.find((s) => s.id === key);
    if (sp) return { html: specialArt(sp), name: sp.name[lang], sub: undefined };
    const tr = TROPHIES.find((x) => x.id === key);
    if (!tr) return null;
    const k = tierOf(tr, emblems.progress[key] ?? 0);
    return { html: trophyArt(tr, k), name: tr.name[lang], sub: TIERS[Math.max(k, 0)].name[lang] };
  };
  const friendCount = friendsView?.friends.length;

  return (
    <div className={styles.page}>
      <div className={styles.cover} style={coverImage ? { backgroundImage: `url("${coverImage}")` } : undefined}>
        <div className={styles.coverBar}>
          {live && (
            <span className={styles.live}>
              <i aria-hidden />
              {t.live(live.name)}
            </span>
          )}
          <button type="button" className={styles.coverButton} onClick={() => setPicking(true)}>
            <ImageIcon size={14} aria-hidden />
            {t.coverChange}
          </button>
        </div>
      </div>

      <div className={styles.inner}>
        <header className={styles.who}>
          <span className={styles.head}>
            <Avatar profile={account} size={104} />
          </span>
          <div className={styles.names}>
            {title && <span className={styles.title}>{title}</span>}
            <h1 style={nameStyle(account.equipped)}>{account.displayName}</h1>
            <p>
              @{account.handle} · {t.joined(since)}
            </p>
          </div>
          <div className={styles.actions}>
            {state.web && (
              <Button icon={ExternalLink} onClick={() => openExternal(`${state.web}/u/${account.handle}`)}>
                {t.openWeb}
              </Button>
            )}
            <Button icon={Palette} onClick={() => setDressing(true)}>
              {all.credits.appearance}
            </Button>
            <Button variant="primary" icon={Pencil} onClick={() => setEditing(true)}>
              {t.edit}
            </Button>
          </div>
        </header>

        {!account.profilePublic && (
          <p className={styles.private}>
            <Lock size={13} aria-hidden />
            {t.private}
            <button type="button" onClick={() => openSettings("account")}>
              {t.makePublic}
            </button>
          </p>
        )}

        <div className={styles.grid}>
          <div className={styles.main}>
            <section aria-labelledby="profile-shelf">
              <div className={styles.sectionHead}>
                <h2 id="profile-shelf">{t.shelf}</h2>
                <button type="button" className={styles.link} onClick={() => setPage("achievements")}>
                  {t.shelfEdit}
                </button>
              </div>
              <div className={styles.slots}>
                {Array.from({ length: SHELF_MAX }, (_, i) => {
                  const key = emblems.shelf[i];
                  const a = key ? artOf(key) : null;
                  if (!a) return <span key={`e${i}`} className={styles.slot} data-empty />;
                  return (
                    <button key={key} type="button" className={styles.slot} data-tip={a.name} onClick={() => setPage("achievements")}>
                      <Art html={a.html} size={52} />
                      <span className={styles.slotName}>{a.name}</span>
                      {a.sub && <span className={styles.slotSub}>{a.sub}</span>}
                    </button>
                  );
                })}
              </div>
              {view && emblems.shelf.length === 0 && <p className={styles.hint}>{t.shelfEmpty}</p>}
            </section>

            <section aria-labelledby="profile-worlds">
              <div className={styles.sectionHead}>
                <h2 id="profile-worlds">{t.worlds}</h2>
              </div>
              {listed.length === 0 ? (
                <p className={styles.hint}>{t.worldsEmpty}</p>
              ) : (
                <div className={styles.worlds}>
                  {listed.map((i) => (
                    <WorldCard key={i.id} instance={i} />
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className={styles.stats}>
            <Stat value={friendCount} label={t.friends} onClick={() => setPage("friends")} />
            <Stat value={listed.length} label={t.worldsStat} />
            <Stat value={got === null ? undefined : `${got}/${TROPHIES.length * TIERS.length}`} label={t.tiers} onClick={() => setPage("achievements")} />
            <button type="button" className={styles.link} onClick={() => setPage("achievements")}>
              {t.allTrophies}
              <ArrowRight size={14} aria-hidden />
            </button>
          </aside>
        </div>
      </div>

      <AnimatePresence>{editing && <EditDialog onClose={() => setEditing(false)} />}</AnimatePresence>
      <AnimatePresence>{dressing && <CosmeticsDialog onClose={() => setDressing(false)} />}</AnimatePresence>
      <AnimatePresence>{picking && <CoverDialog worlds={coverable(listed)} current={chosen ? codeOf(chosen) : null} onClose={() => setPicking(false)} />}</AnimatePresence>
    </div>
  );
}

function Stat({ value, label, onClick }: { value: number | string | undefined; label: string; onClick?: () => void }) {
  const body = (
    <>
      <b>{value ?? "–"}</b>
      <span>{label}</span>
    </>
  );
  return onClick ? (
    <button type="button" className={styles.stat} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={styles.stat}>{body}</div>
  );
}

function WorldCard({ instance }: { instance: Instance }) {
  const t = useT().profilePage;
  const status = useServerStatus(instance.id);
  const select = useAppStore((s) => s.select);
  const setPage = useAppStore((s) => s.setPage);
  const running = status === "running";
  return (
    <button
      type="button"
      className={styles.world}
      aria-label={t.play(instance.name)}
      onClick={() => {
        select(instance.id);
        setPage("play");
      }}
    >
      <span className={styles.worldCover} style={{ background: instance.cover?.color ?? KIND_COLORS[instance.loader] }}>
        {instance.cover ? (
          <img src={mediaUrl(`cover/${instance.id}`, instance.cover.version)} alt="" draggable={false} />
        ) : (
          <LoaderLogo kind={instance.loader} size={28} />
        )}
      </span>
      <span className={styles.worldText}>
        <b>{instance.name}</b>
        <span data-on={running || undefined}>
          {running ? t.open : t.closed} · {instance.mcVersion}
        </span>
      </span>
    </button>
  );
}

/** Ayarlar › Hesap'taki düzenleme formu, bir diyalogda. */
function EditDialog({ onClose }: { onClose: () => void }) {
  const t = useT().profilePage;
  const state = useProfile((s) => s.state);
  const apply = useProfile((s) => s.apply);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const account = state?.account;
  if (!account) return null;

  const run = async (f: () => Promise<ProfileView>) => {
    setBusy(true);
    setError(null);
    try {
      apply(await f());
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const skinUrl = account.avatar === "skin" ? avatarUrl("skin", account.id, account.avatarVersion, state?.web ?? null) : null;

  return (
    <Dialog title={t.edit} onClose={busy ? undefined : onClose}>
      <EditProfile
        busy={busy}
        skinUrl={skinUrl}
        onCancel={onClose}
        onSave={async (v) => {
          if (await run(() => api.profileUpdate(v))) onClose();
        }}
        onAvatar={(avatar) => run(() => api.profileUpdate({ avatar }))}
        onFile={(path) => run(() => api.profileSkinFile(path))}
        onPremium={(name) => run(() => api.profileSkinPremium(name))}
      />
      {error && <p className={styles.error}>{error}</p>}
    </Dialog>
  );
}

/** Profil kapağı seçimi: otomatik ya da profilde gösterilen, kapağı olan bir dünya. */
function CoverDialog({ worlds, current, onClose }: { worlds: Instance[]; current: string | null; onClose: () => void }) {
  const all = useT();
  const t = all.profilePage;
  const apply = useProfile((s) => s.apply);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (code: string) => {
    if (busy) return;
    if (code === (current ?? "")) return onClose();
    setBusy(code);
    setError(null);
    try {
      apply(await api.profileUpdate({ cover: code }));
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog
      title={t.coverTitle}
      onClose={onClose}
      actions={
        <Button variant="ghost" onClick={onClose}>
          {all.common.cancel}
        </Button>
      }
    >
      <p className={styles.dialogHint}>{worlds.length ? t.coverHint : t.coverNone}</p>
      <div className={styles.covers}>
        <button type="button" className={styles.coverTile} aria-pressed={current === null} disabled={!!busy} onClick={() => pick("")}>
          <span className={styles.coverAuto}>
            <Sparkles size={22} aria-hidden />
          </span>
          <span className={styles.coverName}>
            <b>{t.coverAuto}</b>
            <span>{t.coverAutoText}</span>
          </span>
          {current === null && <Check className={styles.coverCheck} size={16} aria-hidden />}
        </button>
        {worlds.map((w) => {
          const code = codeOf(w)!;
          const on = current === code;
          return (
            <button key={w.id} type="button" className={styles.coverTile} aria-pressed={on} disabled={!!busy} onClick={() => pick(code)}>
              <img src={mediaUrl(`cover/${w.id}`, w.cover!.version)} alt="" draggable={false} />
              <span className={styles.coverName}>
                <b>{w.name}</b>
              </span>
              {on && <Check className={styles.coverCheck} size={16} aria-hidden />}
            </button>
          );
        })}
      </div>
      {error && <p className={styles.error}>{error}</p>}
    </Dialog>
  );
}
