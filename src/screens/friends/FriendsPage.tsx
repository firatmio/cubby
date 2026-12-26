import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import { Check, Copy, Link2, Send, Trash2, UserPlus, Users, X } from "lucide-react";
import { useT } from "../../i18n";
import { api, errorMessage, type Friend, type FriendPerson, type FriendsView } from "../../lib/api";
import { formatCode } from "../../lib/inviteCode";
import { relativeTime } from "../../lib/format";
import { useAppStore } from "../../store/appStore";
import { useFriends } from "../../store/friendsStore";
import { useProfile } from "../../store/profileStore";
import { PersonAvatar } from "../../ui/Avatar";
import { nameStyle } from "../../ui/Cosmetic";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/Card";
import { Dialog } from "../../ui/Dialog";
import { IconButton } from "../../ui/IconButton";
import { PageLayout } from "../../ui/PageLayout";
import { HandleInput } from "../../shell/Welcome";
import { joinCode, presenceLine, sortFriends, useFriendHandle } from "./friendsLib";
import styles from "./FriendsPage.module.css";

/** Bir işin hatasını panelin altında gösterir; işi bitince görünümü günceller. */
function useRun() {
  const setView = useFriends((s) => s.setView);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (key: string, f: () => Promise<FriendsView | void>) => {
    setBusy(key);
    setError(null);
    try {
      const v = await f();
      if (v) setView(v);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run };
}

function Person({ person, line, wrap, children }: { person: FriendPerson; line: string; wrap?: boolean; children?: ReactNode }) {
  return (
    <div className={[styles.person, wrap && styles.wrap].filter(Boolean).join(" ")}>
      <PersonAvatar avatar={person.avatar} size={36} equipped={person.equipped} />
      <div className={styles.who}>
        <strong style={nameStyle(person.equipped)}>{person.name || `@${person.handle}`}</strong>
        <span>{line}</span>
      </div>
      <div className={styles.actions}>{children}</div>
    </div>
  );
}

/** `@ad` ile istek ve arkadaş bağlantısı. */
function AddFriend({ own, onDone }: { own: string; onDone: () => void }) {
  const t = useT().friends;
  const [handle, setHandle] = useState("");
  const check = useFriendHandle(handle, own);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const send = async () => {
    if (check.status !== "found") return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const r = await api.friendRequest(check.handle);
      setNote(r === "accepted" ? t.accepted(check.handle) : t.sent(check.handle));
      setHandle("");
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    setError(null);
    try {
      await navigator.clipboard.writeText(await api.friendsLink());
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const hint =
    check.status === "checking" ? (
      <span className={styles.dim}>{t.checking}</span>
    ) : check.status === "found" ? (
      <span className={styles.ok}>
        <Check size={12} aria-hidden /> {t.found}
      </span>
    ) : check.status === "bad" ? (
      <span className={styles.bad}>{check.message}</span>
    ) : (
      <span className={styles.dim}>{t.addText}</span>
    );

  return (
    <section className={styles.card}>
      <h3>{t.addTitle}</h3>
      <form
        className={styles.addRow}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <HandleInput id="friend-handle" value={handle} onChange={setHandle} />
        <Button type="submit" variant="primary" icon={UserPlus} disabled={check.status !== "found"} loading={busy}>
          {t.send}
        </Button>
      </form>
      <div className={styles.hint}>{hint}</div>
      {note && <p className={styles.ok}>{note}</p>}
      {error && <p className={styles.bad}>{error}</p>}
      <div className={styles.or} aria-hidden>
        {t.or}
      </div>
      <button type="button" className={styles.linkBox} data-copied={copied || undefined} onClick={copyLink}>
        <span className={styles.linkIcon} aria-hidden>
          <Link2 size={18} />
        </span>
        <span className={styles.linkText}>
          <span className={styles.linkTitle}>{t.linkTitle}</span>
          <span className={styles.dim}>{t.linkText}</span>
        </span>
        <span className={styles.linkCopy} aria-live="polite">
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          {copied ? t.linkCopied : t.copyLink}
        </span>
      </button>
    </section>
  );
}

/** Dünyana davet: dünya seçilir, davet gider. */
function WorldPicker({ friend, onClose }: { friend: Friend; onClose: () => void }) {
  const t = useT().friends;
  const instances = useAppStore((s) => s.instances);
  const [busy, setBusy] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const invite = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await api.friendInvite(friend.id, id);
      setSent(id);
      setTimeout(onClose, 1400);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={styles.picker}>
      <span className={styles.dim}>{instances.length ? t.pickWorld : t.noWorlds}</span>
      <div className={styles.worlds}>
        {instances.map((i) => (
          <Button
            key={i.id}
            size="sm"
            icon={sent === i.id ? Check : undefined}
            loading={busy === i.id}
            disabled={!!busy || !!sent}
            onClick={() => invite(i.id)}
          >
            {sent === i.id ? t.invited : i.name}
          </Button>
        ))}
      </div>
      {error && <p className={styles.bad}>{error}</p>}
    </div>
  );
}

function FriendRow({ friend, onRemove }: { friend: Friend; onRemove: () => void }) {
  const t = useT().friends;
  const openJoin = useAppStore((s) => s.openJoin);
  const [picking, setPicking] = useState(false);
  const code = joinCode(friend);
  const state = friend.presence?.state;
  return (
    <div className={styles.friend}>
      <div className={styles.person}>
        <span className={styles.avatarWrap}>
          <PersonAvatar avatar={friend.avatar} size={36} equipped={friend.equipped} />
          <span className={[styles.dot, state ? styles[state] : styles.away].join(" ")} aria-hidden />
        </span>
        <div className={styles.who}>
          <strong>
            {/* Görünen ad boşsa kullanıcı adı bir kez yazılır. */}
            {friend.name ? (
              <>
                <span style={nameStyle(friend.equipped)}>{friend.name}</span> <small>@{friend.handle}</small>
              </>
            ) : (
              <span style={nameStyle(friend.equipped)}>@{friend.handle}</span>
            )}
          </strong>
          <span className={state === "hosting" ? styles.live : undefined}>{presenceLine(friend)}</span>
        </div>
        <div className={styles.actions}>
          {code && (
            <Button size="sm" variant="primary" onClick={() => openJoin(code)}>
              {t.join}
            </Button>
          )}
          <IconButton
            icon={Send}
            label={t.inviteToWorld}
            size="sm"
            variant="ghost"
            aria-expanded={picking}
            onClick={() => setPicking((p) => !p)}
          />
          <IconButton icon={Trash2} label={t.remove} size="sm" variant="ghost" onClick={onRemove} />
        </div>
      </div>
      {picking && <WorldPicker friend={friend} onClose={() => setPicking(false)} />}
    </div>
  );
}

function Suggestions({ friends }: { friends: FriendsView }) {
  const t = useT().friends;
  const [list, setList] = useState<FriendPerson[]>([]);
  const [requested, setRequested] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setView = useFriends((s) => s.setView);

  useEffect(() => {
    api.friendSuggestions().then(setList).catch(() => setList([]));
  }, []);

  // Bu arada arkadaş olunan ya da isteği giden öneriler düşer.
  const known = new Set([...friends.friends, ...friends.outgoing, ...friends.incoming].map((p) => p.id));
  const shown = list.filter((p) => !known.has(p.id) || requested.includes(p.id));
  if (shown.length === 0) return null;

  const add = async (p: FriendPerson) => {
    setBusy(p.id);
    setError(null);
    try {
      await api.friendRequest(p.handle);
      setRequested((r) => [...r, p.id]);
      setView(await api.friendsView(false));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className={styles.card}>
      <h3>{t.suggestions}</h3>
      <p className={styles.dim}>{t.suggestionsText}</p>
      {shown.map((p) => (
        <Person key={p.id} person={p} line={`@${p.handle}`}>
          {requested.includes(p.id) ? (
            <span className={styles.ok}>
              <Check size={12} aria-hidden /> {t.requested}
            </span>
          ) : (
            <Button size="sm" icon={UserPlus} loading={busy === p.id} onClick={() => add(p)}>
              {t.add}
            </Button>
          )}
        </Person>
      ))}
      {error && <p className={styles.bad}>{error}</p>}
    </section>
  );
}

/** Arkadaşlar: ekleme, davetler, istekler, liste ve öneriler. */
export function FriendsPage() {
  const open = useAppStore((s) => s.page === "friends" && s.view === "home");
  const openJoin = useAppStore((s) => s.openJoin);
  const account = useProfile((s) => s.state?.account ?? null);
  const openWelcome = useProfile((s) => s.openWelcome);
  const view = useFriends((s) => s.view);
  const load = useFriends((s) => s.load);
  const markSeen = useFriends((s) => s.markInvitesSeen);
  const showToast = useFriends((s) => s.showToast);
  const { busy, error, run } = useRun();
  const [removing, setRemoving] = useState<Friend | null>(null);
  const t = useT().friends;

  useEffect(() => {
    if (!open) return;
    showToast(null);
    if (account) load(true).catch(console.error);
  }, [open, account, load, showToast]);

  // Panel açıkken gelen davetler de görülmüş sayılır (rozet düşer).
  useEffect(() => {
    if (open) markSeen();
  }, [open, view, markSeen]);

  return (
    <PageLayout title={t.title} subtitle={account ? `@${account.handle}` : undefined}>
      {!account ? (
        <EmptyState
          icon={Users}
          title={t.noAccountTitle}
          description={t.noAccountText}
          action={
            <div className={styles.row}>
              <Button
                variant="primary"
                onClick={() => openWelcome("create")}
              >
                {t.createProfile}
              </Button>
              <Button
                variant="ghost"
                onClick={() => openWelcome("pair")}
              >
                {t.haveAccount}
              </Button>
            </div>
          }
        />
      ) : (
        <div className={styles.columns}>
          <div className={styles.stack}>
          {view?.offline && <p className={styles.dim}>{t.offline}</p>}
          <AddFriend own={account.handle} onDone={() => load(false).catch(console.error)} />

          {view && view.invites.length > 0 && (
            <section className={styles.card}>
              <h3>{t.invites}</h3>
              {view.invites.map((i) => (
                <Person
                  key={i.id}
                  person={i.from}
                  wrap
                  line={`${t.invitedYou(i.from.name || `@${i.from.handle}`, i.world)} · ${relativeTime(i.at * 1000)}`}
                >
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      openJoin(formatCode(i.code));
                    }}
                  >
                    {t.join}
                  </Button>
                  <IconButton
                    icon={X}
                    label={t.dismiss}
                    size="sm"
                    variant="ghost"
                    disabled={busy === i.id}
                    onClick={() => run(i.id, () => api.friendDismiss(i.id))}
                  />
                </Person>
              ))}
            </section>
          )}

          {view && view.incoming.length > 0 && (
            <section className={styles.card}>
              <h3>{t.incoming}</h3>
              {view.incoming.map((p) => (
                <Person key={p.id} person={p} line={`@${p.handle} · ${t.wantsToBeFriends}`} wrap>
                  <Button
                    size="sm"
                    variant="primary"
                    loading={busy === `a${p.id}`}
                    disabled={!!busy}
                    onClick={() => run(`a${p.id}`, () => api.friendAccept(p.id))}
                  >
                    {t.accept}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === `d${p.id}`}
                    disabled={!!busy}
                    onClick={() => run(`d${p.id}`, () => api.friendDecline(p.id))}
                  >
                    {t.decline}
                  </Button>
                </Person>
              ))}
            </section>
          )}

          {view && view.outgoing.length > 0 && (
            <section className={styles.card}>
              <h3>{t.outgoing}</h3>
              {view.outgoing.map((p) => (
                <Person key={p.id} person={p} line={`@${p.handle} · ${t.waiting}`} wrap>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === `c${p.id}`}
                    disabled={!!busy}
                    onClick={() => run(`c${p.id}`, () => api.friendCancel(p.id))}
                  >
                    {t.cancel}
                  </Button>
                </Person>
              ))}
            </section>
          )}

          {view && <Suggestions friends={view} />}
          {error && <p className={styles.bad}>{error}</p>}
          </div>

          <div className={styles.stack}>
          <section className={styles.card}>
            <h3>
              {t.list}
              {view && view.friends.length > 0 && <span className={styles.count}>{view.friends.length}</span>}
            </h3>
            {view && view.friends.length === 0 && <p className={styles.dim}>{t.empty}</p>}
            {view &&
              sortFriends(view.friends).map((f) => <FriendRow key={f.id} friend={f} onRemove={() => setRemoving(f)} />)}
          </section>
          </div>
        </div>
      )}

      <AnimatePresence>
        {removing && (
          <Dialog
            title={t.removeTitle(removing.name || `@${removing.handle}`)}
            onClose={() => setRemoving(null)}
            actions={
              <>
                <Button variant="ghost" onClick={() => setRemoving(null)}>
                  {t.cancel}
                </Button>
                <Button
                  variant="danger"
                  loading={busy === "remove"}
                  onClick={async () => {
                    if (await run("remove", () => api.friendRemove(removing.id))) setRemoving(null);
                  }}
                >
                  {t.remove}
                </Button>
              </>
            }
          >
            <p>{t.removeText}</p>
          </Dialog>
        )}
      </AnimatePresence>
    </PageLayout>
  );
}
