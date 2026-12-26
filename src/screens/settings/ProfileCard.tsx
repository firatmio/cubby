import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { ExternalLink, Globe, Laptop, Link2, LogOut, Pencil, Plus, Trash2, X } from "lucide-react";
import { locale, useT } from "../../i18n";
import { api, errorMessage, openExternal, type ProfileDevice, type ProfileView, type WebLoginFrom } from "../../lib/api";
import { relativeTime } from "../../lib/format";
import { useProfile } from "../../store/profileStore";
import { Avatar, avatarUrl } from "../../ui/Avatar";
import { AvatarPicker } from "../../ui/AvatarPicker";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Dialog } from "../../ui/Dialog";
import { IconButton } from "../../ui/IconButton";
import { Field, Input } from "../../ui/Input";
import { SettingBlock, SettingRow } from "../../ui/SettingRow";
import { Switch } from "../../ui/Switch";
import { CodeInput } from "../join/CodeInput";
import { HandleHint, HandleInput } from "../../shell/Welcome";
import { useHandleCheck } from "../../shell/useHandleCheck";
import sections from "../instance/sections.module.css";
import styles from "./ProfileCard.module.css";
import { RestoreAccount } from "./RestoreAccount";

type Confirm = { kind: "device"; device: ProfileDevice } | { kind: "delete" } | { kind: "signOut" };

/** Hesap kartlarının ortak işi: istek, meşgul, hata ve not. */
function useProfileRun() {
  const applyView = useProfile((s) => s.apply);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const run = async (f: () => Promise<ProfileView>, after?: (v: ProfileView) => void) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const v = await f();
      applyView(v);
      after?.(v);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, setBusy, error, setError, note, setNote, run };
}

/** Ayarlar › Hesap: profil, avatar, web hesabı, çıkış. Cihazlar kendi sekmesinde (`DevicesCard`). */
export function ProfileCard() {
  const all = useT();
  const t = all.profile;
  const state = useProfile((s) => s.state);
  const openWelcome = useProfile((s) => s.openWelcome);
  const [editing, setEditing] = useState(false);
  const [approving, setApproving] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const { busy, setBusy, error, setError, note, setNote, run } = useProfileRun();

  useEffect(() => {
    useProfile.getState().load(true).catch((e) => setError(errorMessage(e)));
  }, [setError]);

  const account = state?.account ?? null;

  if (!account) {
    return (
      <Card title={t.cardTitle} description={t.cardTextNone}>
        <RestoreAccount />
        <div className={sections.row}>
          <Button size="sm" variant="primary" onClick={() => openWelcome("create")}>
            {t.createProfile}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openWelcome("pair")}>
            {t.haveAccount}
          </Button>
        </div>
        {state?.offline && <p className={sections.dim}>{t.offline}</p>}
        {error && <p className={sections.error}>{error}</p>}
      </Card>
    );
  }

  const skinUrl = account.avatar === "skin" ? avatarUrl("skin", account.id, account.avatarVersion, state?.web ?? null) : null;

  return (
    <Card title={t.cardTitle}>
      <div className={styles.head}>
        <Avatar profile={account} size={48} />
        <div className={styles.who}>
          <strong>{account.displayName}</strong>
          <span>@{account.handle}</span>
        </div>
        {!editing && (
          <Button size="sm" icon={Pencil} onClick={() => setEditing(true)}>
            {t.edit}
          </Button>
        )}
      </div>
      {state?.offline && <p className={sections.dim}>{t.offline}</p>}

      {editing && (
        <EditProfile
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={async (v) => {
            if (await run(() => api.profileUpdate(v))) setEditing(false);
          }}
          skinUrl={skinUrl}
          onAvatar={(avatar) => run(() => api.profileUpdate({ avatar }))}
          onFile={(path) => run(() => api.profileSkinFile(path))}
          onPremium={(name) => run(() => api.profileSkinPremium(name))}
        />
      )}

      <div className={styles.rows}>
        <SettingBlock>
          <SettingRow label={t.webTitle} help={account.hasLogin ? t.webManageText : t.webConvertText}>
            <Button size="sm" variant="ghost" icon={Globe} disabled={busy || !!state?.offline} onClick={() => setApproving(true)}>
              {t.webApprove}
            </Button>
            {account.hasLogin ? (
              <Button size="sm" icon={ExternalLink} onClick={() => state?.web && openExternal(`${state.web}/account`)}>
                {t.webManage}
              </Button>
            ) : (
              <Button size="sm" variant="primary" icon={Link2} disabled={busy || !!state?.offline} onClick={() => openWelcome("link")}>
                {t.webConvert}
              </Button>
            )}
          </SettingRow>
        </SettingBlock>

        <SettingBlock>
          <SettingRow label={t.publicProfile} help={t.publicProfileText}>
            {account.profilePublic && state?.web && (
              <Button size="sm" variant="ghost" icon={ExternalLink} onClick={() => openExternal(`${state.web}/u/${account.handle}`)}>
                {t.openProfile}
              </Button>
            )}
            <Switch
              checked={account.profilePublic}
              onChange={(on) => run(() => api.profileUpdate({ public: on }))}
              disabled={busy || !!state?.offline}
              label={t.publicProfile}
            />
          </SettingRow>
        </SettingBlock>
      </div>

      {note && <p className={sections.ok}>{note}</p>}
      {error && <p className={sections.error}>{error}</p>}

      <div className={styles.danger}>
        <Button size="sm" variant="ghost" icon={LogOut} disabled={busy} className={styles.signOut} onClick={() => setConfirm({ kind: "signOut" })}>
          {t.signOut}
        </Button>
        <Button size="sm" variant="ghost" icon={Trash2} disabled={busy} onClick={() => setConfirm({ kind: "delete" })}>
          {t.deleteAccount}
        </Button>
      </div>

      <AnimatePresence>
        {approving && (
          <Dialog title={t.webApprove} onClose={() => !busy && setApproving(false)}>
            <ApproveWeb
              busy={busy}
              onCancel={() => setApproving(false)}
              onRefuse={() => {
                setApproving(false);
                setError(null);
                setNote(t.webRefused);
              }}
              onApprove={async (code) => {
                setBusy(true);
                setError(null);
                setNote(null);
                try {
                  const handle = await api.webloginApprove(code);
                  setNote(t.webApproved(handle));
                  setApproving(false);
                } catch (e) {
                  setError(errorMessage(e));
                  setApproving(false);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </Dialog>
        )}
      </AnimatePresence>

      <AnimatePresence>{confirm && <ConfirmDialog confirm={confirm} busy={busy} run={run} onClose={() => setConfirm(null)} />}</AnimatePresence>
    </Card>
  );
}

/** Ayarlar › Cihazlar: hesabın açık olduğu bilgisayarlar; ekleme, ad değiştirme, çıkarma. */
export function DevicesCard() {
  const t = useT().profile;
  const state = useProfile((s) => s.state);
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const { busy, error, setError, note, setNote, run } = useProfileRun();

  useEffect(() => {
    useProfile.getState().load(true).catch((e) => setError(errorMessage(e)));
  }, [setError]);

  if (!state?.account) return null;

  return (
    <Card
      title={t.devices}
      description={t.cardTextDevice}
      actions={
        !adding && (
          <Button size="sm" variant="ghost" icon={Plus} disabled={!!state.offline} onClick={() => setAdding(true)}>
            {t.addDevice}
          </Button>
        )
      }
    >
      <div className={styles.rows}>
        <SettingBlock>
          {adding && (
            <AddDevice
              busy={busy}
              onCancel={() => setAdding(false)}
              onAdd={(code) =>
                run(
                  async () => {
                    const r = await api.pairApprove(code);
                    setNote(t.added(r.added));
                    return r.view;
                  },
                  () => setAdding(false),
                )
              }
            />
          )}
          <ul className={styles.devices}>
            {state.devices.map((d) => (
              <DeviceRow
                key={d.key}
                device={d}
                busy={busy}
                onRename={(label) => run(() => api.deviceRename(d.key, label))}
                onRemove={() => setConfirm(d.self ? { kind: "signOut" } : { kind: "device", device: d })}
              />
            ))}
          </ul>
        </SettingBlock>
      </div>
      {state.offline && <p className={sections.dim}>{t.offline}</p>}
      {note && <p className={sections.ok}>{note}</p>}
      {error && <p className={sections.error}>{error}</p>}
      <AnimatePresence>{confirm && <ConfirmDialog confirm={confirm} busy={busy} run={run} onClose={() => setConfirm(null)} />}</AnimatePresence>
    </Card>
  );
}

/**
 * Onay pencereleri: başka cihazı çıkarmak, hesabı silmek, bu bilgisayardan çıkış. Çıkış, bu cihazı
 * hesaptan çıkarmaktır; profil başka cihazda ya da web girişinde yaşamıyorsa sunucu izin vermez,
 * o zaman önce web hesabına çevirmesi önerilir.
 */
function ConfirmDialog({
  confirm,
  busy,
  run,
  onClose,
}: {
  confirm: Confirm;
  busy: boolean;
  run: (f: () => Promise<ProfileView>) => Promise<boolean>;
  onClose: () => void;
}) {
  const all = useT();
  const t = all.profile;
  const state = useProfile((s) => s.state);
  const openWelcome = useProfile((s) => s.openWelcome);
  const self = state?.devices.find((d) => d.self);
  const canLeave = !!state?.account?.hasLogin || (state?.devices.length ?? 0) > 1;
  // Silme, kullanıcı adı yazılınca açılır (sitedeki gibi): yanlışlıkla silinmesin.
  const [typed, setTyped] = useState("");
  const handle = state?.account?.handle ?? "";
  const typedOk = typed.trim().replace(/^@/, "").toLowerCase() === handle;

  if (confirm.kind === "signOut" && !canLeave) {
    return (
      <Dialog
        title={t.signOutStuckTitle}
        onClose={onClose}
        actions={
          <>
            <Button variant="ghost" onClick={onClose}>
              {all.common.cancel}
            </Button>
            <Button
              variant="primary"
              icon={Link2}
              disabled={!!state?.offline}
              onClick={() => {
                onClose();
                openWelcome("link");
              }}
            >
              {t.webConvert}
            </Button>
          </>
        }
      >
        <p>{t.signOutStuckText}</p>
      </Dialog>
    );
  }

  const title =
    confirm.kind === "delete" ? t.deleteTitle : confirm.kind === "signOut" ? t.signOutTitle : t.removeTitle(confirm.device.label);
  const text = confirm.kind === "delete" ? t.deleteText : confirm.kind === "signOut" ? t.signOutText : t.removeText;
  const label = confirm.kind === "delete" ? t.deleteAccount : confirm.kind === "signOut" ? t.signOut : t.removeDevice;
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {all.common.cancel}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={(confirm.kind === "signOut" && !self) || (confirm.kind === "delete" && !typedOk)}
            onClick={async () => {
              const c = confirm;
              await run(() =>
                c.kind === "delete"
                  ? api.profileDelete()
                  : api.deviceRemove(c.kind === "signOut" ? (self?.key ?? "") : c.device.key),
              );
              onClose();
            }}
          >
            {label}
          </Button>
        </>
      }
    >
      <p>{text}</p>
      {confirm.kind === "delete" && (
        <Field label={t.deleteConfirm(handle)} htmlFor="delete-confirm">
          <Input
            id="delete-confirm"
            value={typed}
            autoComplete="off"
            spellCheck={false}
            placeholder={`@${handle}`}
            data-autofocus
            onChange={(e) => setTyped(e.target.value)}
          />
        </Field>
      )}
    </Dialog>
  );
}

/** Ad, kullanıcı adı ve avatar düzenleme; Ayarlar › Hesap ve profil sayfası kullanır. */
export function EditProfile({
  busy,
  skinUrl,
  onCancel,
  onSave,
  onAvatar,
  onFile,
  onPremium,
}: {
  busy: boolean;
  skinUrl: string | null;
  onCancel: () => void;
  onSave: (v: { handle?: string; name?: string }) => void;
  onAvatar: (avatar: string) => void;
  onFile: (path: string) => void;
  onPremium: (name: string) => void;
}) {
  const all = useT();
  const t = all.profile;
  const common = all.common;
  const account = useProfile((s) => s.state?.account)!;
  const [name, setName] = useState(account.displayName);
  const [handle, setHandle] = useState(account.handle);
  const check = useHandleCheck(handle, account.handle);
  const changed = name.trim() !== account.displayName || handle !== account.handle;

  return (
    <div className={styles.edit}>
      <Field label={t.displayName} htmlFor="profile-name">
        <Input id="profile-name" value={name} maxLength={32} spellCheck={false} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t.handle} htmlFor="profile-handle" hint={<HandleHint check={check} handle={handle} onPick={setHandle} />}>
        <HandleInput id="profile-handle" value={handle} onChange={setHandle} />
      </Field>
      <Field label={t.avatar}>
        <AvatarPicker
          value={account.avatar}
          skinUrl={skinUrl}
          busy={busy}
          onPreset={onAvatar}
          onFile={onFile}
          onPremium={onPremium}
        />
      </Field>
      <div className={sections.row}>
        <Button
          size="sm"
          variant="primary"
          loading={busy}
          disabled={!changed || !name.trim() || check.status !== "ok"}
          onClick={() =>
            onSave({
              name: name.trim() !== account.displayName ? name.trim() : undefined,
              handle: handle !== account.handle ? handle : undefined,
            })
          }
        >
          {common.save}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          {common.cancel}
        </Button>
      </div>
    </div>
  );
}

function DeviceRow({
  device,
  busy,
  onRename,
  onRemove,
}: {
  device: ProfileDevice;
  busy: boolean;
  onRename: (label: string) => void;
  onRemove: () => void;
}) {
  const t = useT().profile;
  const [renaming, setRenaming] = useState(false);
  const [label, setLabel] = useState(device.label);

  return (
    <li className={styles.device}>
      <Laptop size={18} aria-hidden className={styles.deviceIcon} />
      {renaming ? (
        <form
          className={styles.rename}
          onSubmit={(e) => {
            e.preventDefault();
            if (label.trim() && label.trim() !== device.label) onRename(label.trim());
            setRenaming(false);
          }}
        >
          <Input value={label} maxLength={32} autoFocus onChange={(e) => setLabel(e.target.value)} aria-label={t.rename} />
          <IconButton icon={X} label={t.back} size="sm" variant="ghost" onClick={() => setRenaming(false)} />
        </form>
      ) : (
        <div className={styles.deviceText}>
          <strong>
            {device.label}
            {device.self && <span className={styles.self}> · {t.thisDevice}</span>}
          </strong>
          {!device.self && <small>{t.lastSeen(relativeTime(device.lastSeen * 1000))}</small>}
        </div>
      )}
      {!renaming && (
        <div className={styles.deviceActions}>
          <IconButton icon={Pencil} label={t.rename} size="sm" variant="ghost" disabled={busy} onClick={() => setRenaming(true)} />
          <IconButton
            icon={device.self ? LogOut : Trash2}
            label={device.self ? t.signOut : t.removeDevice}
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={onRemove}
          />
        </div>
      )}
    </li>
  );
}

function AddDevice({ busy, onCancel, onAdd }: { busy: boolean; onCancel: () => void; onAdd: (code: string) => void }) {
  const all = useT();
  const t = all.profile;
  const [code, setCode] = useState("");
  return (
    <div className={styles.add}>
      <p className={sections.dim}>{t.addDeviceText}</p>
      <CodeInput initial="" onChange={setCode} onComplete={(c) => onAdd(c)} onEnter={() => code.length === 6 && onAdd(code)} disabled={busy} />
      <div className={sections.row}>
        <Button size="sm" variant="primary" loading={busy} disabled={code.length !== 6} onClick={() => onAdd(code)}>
          {t.addDeviceGo}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          {all.common.cancel}
        </Button>
      </div>
    </div>
  );
}

/** Webdeki "Cubby uygulamasıyla gir" kodu: onaylanınca o tarayıcı bu hesapla girer. */
/** Konumun okunur hâli: "İstanbul, Türkiye". Ülke kodu dilin adına çevrilir. */
function place(f: WebLoginFrom): string | null {
  let country = f.country;
  if (country) {
    try {
      country = new Intl.DisplayNames([locale()], { type: "region" }).of(country) ?? country;
    } catch {
      // Bilinmeyen kod: olduğu gibi.
    }
  }
  const parts = [f.city, country].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

/**
 * Webe giriş onayı iki adım: kod yazılınca önce kodu isteyen tarayıcının yeri ve adı gösterilir,
 * uyarıyla birlikte (oltalamaya karşı); onay ancak ondan sonra.
 */
function ApproveWeb({
  busy,
  onCancel,
  onRefuse,
  onApprove,
}: {
  busy: boolean;
  onCancel: () => void;
  onRefuse: () => void;
  onApprove: (code: string) => void;
}) {
  const all = useT();
  const t = all.profile;
  const [code, setCode] = useState("");
  const [from, setFrom] = useState<WebLoginFrom | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = async (c: string) => {
    if (c.length !== 6 || checking) return;
    setChecking(true);
    setError(null);
    try {
      setFrom(await api.webloginPeek(c));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setChecking(false);
    }
  };
  if (from) {
    const where = place(from);
    return (
      <div className={styles.approve}>
        <div className={styles.warn} role="alert">
          <strong>{t.webWarnTitle}</strong>
          <p>{t.webWarnText}</p>
        </div>
        <div className={styles.from}>
          <span>{t.webFrom}</span>
          <strong>{where ?? t.webFromUnknown}</strong>
          <span>
            {from.agent || t.webAgentUnknown}
            {from.at ? ` · ${relativeTime(from.at)}` : ""}
          </span>
        </div>
        <p className={sections.dim}>{t.webFromNote}</p>
        <div className={styles.approveActions}>
          <Button size="sm" variant="ghost" disabled={busy} onClick={onRefuse}>
            {t.webNotMine}
          </Button>
          <Button size="sm" variant="primary" loading={busy} onClick={() => onApprove(code)}>
            {t.webMine}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className={styles.approve}>
      <p className={sections.dim}>{t.webApproveText}</p>
      <CodeInput initial="" onChange={setCode} onComplete={(c) => void check(c)} onEnter={() => void check(code)} disabled={busy || checking} />
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.approveActions}>
        <Button size="sm" variant="ghost" disabled={busy || checking} onClick={onCancel}>
          {all.common.cancel}
        </Button>
        <Button size="sm" variant="primary" loading={checking} disabled={code.length !== 6} onClick={() => void check(code)}>
          {t.webCheck}
        </Button>
      </div>
    </div>
  );
}
