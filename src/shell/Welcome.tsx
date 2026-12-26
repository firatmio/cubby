import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { Check, X } from "lucide-react";
import { useT } from "../i18n";
import { api, errorMessage, openExternal, type ProfileView } from "../lib/api";
import { useMotionRules } from "../lib/motion";
import { useProfile, type WelcomeMode } from "../store/profileStore";
import { AvatarPicker } from "../ui/AvatarPicker";
import { presetUrl } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { CodeDisplay } from "../ui/CodeCells";
import { Field, Input } from "../ui/Input";
import { SkinHead } from "../ui/SkinHead";
import { useHandleCheck, useHandleSuggestions, suggestHandle } from "./useHandleCheck";
import styles from "./Welcome.module.css";
import { RestoreAccount } from "../screens/settings/RestoreAccount";

/** Profil oluşturulduktan sonra yüklenecek skin; `url` önizleme (`data:`). */
type Skin = ({ kind: "file"; path: string } | { kind: "premium"; name: string }) & { url: string };

/**
 * İlk açılış: Cubby'de bir ad (profil) ya da başka bilgisayardaki hesaba bağlanma. Bir kez kendiliğinden
 * açılır; sonra başlık çubuğundaki profil düğmesinden ve Ayarlar'dan.
 */
export function Welcome() {
  const mode = useProfile((s) => s.welcome);
  return createPortal(<AnimatePresence>{mode && <Sheet mode={mode} />}</AnimatePresence>, document.body);
}

function Sheet({ mode }: { mode: WelcomeMode }) {
  const m = useMotionRules();
  const present = useIsPresent();
  const openWelcome = useProfile((s) => s.openWelcome);
  const close = () => {
    openWelcome(null);
    api.profilePromptSeen().catch(console.error);
  };
  return (
    <motion.div
      className={styles.backdrop}
      style={{ pointerEvents: present ? undefined : "none" }}
      {...m.backdrop}
      role="dialog"
      aria-modal={present || undefined}
    >
      <motion.div className={[styles.dialog, mode === "create" && styles.wide].filter(Boolean).join(" ")} {...m.window}>
        {mode === "create" ? (
          <Create onClose={close} onPair={() => openWelcome("pair")} onLink={() => openWelcome("link")} />
        ) : mode === "pair" ? (
          <Pair onClose={close} onBack={() => openWelcome("create")} onWeb={() => openWelcome("link")} />
        ) : (
          <Link onClose={close} />
        )}
      </motion.div>
    </motion.div>
  );
}

function Create({ onClose, onPair, onLink }: { onClose: () => void; onPair: () => void; onLink: () => void }) {
  const t = useT().profile;
  const state = useProfile((s) => s.state);
  const apply = useProfile((s) => s.apply);
  const [name, setName] = useState(state?.playerName ?? "");
  const [handle, setHandle] = useState(() => suggestHandle(state?.playerName ?? ""));
  const [avatar, setAvatar] = useState("preset:0");
  const [skin, setSkin] = useState<Skin | null>(null);
  /** Skin çekildi ama hazır bir kafa seçildiyse skin kutusu ızgarada kalır. */
  const [skinOn, setSkinOn] = useState(false);
  const chosen = skinOn ? skin : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = useHandleCheck(handle, null);

  /** Skin seçilir seçilmez çekilip gösterilir; ad bulunamazsa ya da dosya uymazsa hemen söylenir. */
  const preview = async (pick: { kind: "file"; path: string } | { kind: "premium"; name: string }) => {
    setBusy(true);
    setError(null);
    try {
      const url = await api.skinPreview(pick.kind === "file" ? { path: pick.path } : { name: pick.name });
      setSkin({ ...pick, url });
      setSkinOn(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Profil bu cihazla açılır. "Hesap oluştur"da ardından tarayıcıda hesaba çevrilir: ad, avatar ve skin
   * burada seçildiği gibi kalır, webde yalnız giriş yolu seçilir.
   */
  const create = async (then: "close" | "link") => {
    setBusy(true);
    setError(null);
    try {
      // Önceki denemede hesap açıldıysa (skin yüklenememişti) yalnız skin denenir.
      let v: ProfileView = useProfile.getState().state?.account
        ? useProfile.getState().state!
        : await api.profileCreate(handle, name.trim() || handle, chosen ? "preset:0" : avatar, t.defaultLabel);
      apply(v);
      if (chosen) {
        // Skin hesap açıldıktan sonra yüklenir; olmazsa hazır kafa kalır, hata gösterilir.
        try {
          v = chosen.kind === "file" ? await api.profileSkinFile(chosen.path) : await api.profileSkinPremium(chosen.name);
          apply(v);
        } catch (e) {
          setError(errorMessage(e));
          setBusy(false);
          return;
        }
      }
      if (then === "link") onLink();
      else onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const ready = check.status === "ok" && !busy;
  const skinNote = chosen ? t.skinChosen(chosen.kind === "file" ? (chosen.path.split(/[\\/]/).pop() ?? "") : chosen.name) : null;

  return (
    <>
      <button type="button" className={styles.close} aria-label={t.later} data-tip={t.later} disabled={busy} onClick={onClose}>
        <X size={16} aria-hidden />
      </button>
      <div className={styles.hero}>
        <SkinHead url={chosen ? chosen.url : presetUrl(Number(avatar.split(":")[1] ?? 0))} size={64} />
        <div>
          <h2 className={styles.title}>{t.welcomeTitle}</h2>
          <p className={styles.text}>{t.welcomeText}</p>
        </div>
      </div>

      <RestoreAccount onDone={onClose} />

      <div className={styles.fields}>
        {/* Ad ve kullanıcı adı yan yana: pencere 720 yükseklikte de kaydırmadan sığar. */}
        <div className={styles.pair}>
          <Field label={t.displayName} htmlFor="welcome-name">
            <Input id="welcome-name" value={name} maxLength={32} spellCheck={false} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field
            label={t.handle}
            htmlFor="welcome-handle"
            hint={<HandleHint check={check} handle={handle} name={name} onPick={setHandle} />}
          >
            <HandleInput id="welcome-handle" value={handle} onChange={setHandle} />
          </Field>
        </div>
        <Field label={t.avatar}>
          <AvatarPicker
            value={chosen ? "skin" : avatar}
            skinUrl={skin?.url ?? null}
            skinNote={skinNote}
            busy={busy}
            onPreset={(a) => {
              setSkinOn(a === "skin");
              if (a !== "skin") setAvatar(a);
            }}
            onFile={(path) => preview({ kind: "file", path })}
            onPremium={(n) => preview({ kind: "premium", name: n })}
          />
        </Field>
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.actions}>
        <p className={styles.choiceText}>{!busy && check.status !== "ok" && check.status !== "checking" ? t.pickHandleFirst : t.choiceText}</p>
        <div className={styles.buttons}>
          <Button variant="ghost" size="sm" disabled={busy} onClick={onPair}>
            {t.haveAccount}
          </Button>
          <span className={styles.spacer} />
          <Button variant="secondary" disabled={!ready} onClick={() => create("close")}>
            {t.continueDevice}
          </Button>
          <Button variant="primary" disabled={!ready} loading={busy} onClick={() => create("link")}>
            {t.createAccount}
          </Button>
        </div>
      </div>
    </>
  );
}

/** `@` önekli kullanıcı adı alanı; küçük harfe çevrilir. */
export function HandleInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className={styles.handle}>
      <span className={styles.at}>@</span>
      <Input
        id={id}
        value={value}
        maxLength={20}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value.replace(/^@/, "").toLowerCase())}
      />
    </div>
  );
}

/**
 * Kullanıcı adı alanının altı: denetim sonucu; ad alınmışsa boş olan öneriler (tıklayınca yazılır).
 */
export function HandleHint({
  check,
  handle,
  name,
  onPick,
}: {
  check: ReturnType<typeof useHandleCheck>;
  handle: string;
  name?: string;
  onPick: (h: string) => void;
}) {
  const t = useT().profile;
  const suggestions = useHandleSuggestions(check, handle, name);
  if (suggestions.length > 0)
    return (
      <span className={styles.suggest}>
        <span className={styles.bad}>{t.takenTry}</span>
        {suggestions.map((h) => (
          <button key={h} type="button" className={styles.chip} onClick={() => onPick(h)}>
            @{h}
          </button>
        ))}
      </span>
    );
  return <HandleStatus check={check} />;
}

function HandleStatus({ check }: { check: ReturnType<typeof useHandleCheck> }) {
  const t = useT().profile;
  switch (check.status) {
    case "checking":
      return <span>{t.checking}</span>;
    case "ok":
      return (
        <span className={styles.ok}>
          <Check size={12} aria-hidden /> {t.available}
        </span>
      );
    case "bad":
      return <span className={styles.bad}>{t.reason[check.reason] ?? t.handleHint}</span>;
    case "error":
      return <span className={styles.bad}>{check.message}</span>;
    default:
      return <span>{t.handleHint}</span>;
  }
}

/** Başka bilgisayardaki hesaba bağlanma: kod gösterilir, onay gelene kadar beklenir. */
function Pair({ onClose, onBack, onWeb }: { onClose: () => void; onBack: () => void; onWeb: () => void }) {
  const t = useT().profile;
  const apply = useProfile((s) => s.apply);
  const [code, setCode] = useState<string | null>(null);
  const [status, setStatus] = useState<"pending" | "expired" | "done">("pending");
  const [handle, setHandle] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const round = useRef(0);

  const start = async () => {
    const my = ++round.current;
    setError(null);
    setCode(null);
    setStatus("pending");
    try {
      const s = await api.pairStart(t.defaultLabel);
      if (my === round.current) setCode(s.code);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  useEffect(() => {
    void start();
    return () => {
      round.current++;
    };
  }, []);

  // Onay gelene kadar birkaç saniyede bir sorulur.
  useEffect(() => {
    if (!code || status !== "pending") return;
    const my = round.current;
    const timer = setInterval(async () => {
      try {
        const s = await api.pairStatus();
        if (my !== round.current) return;
        if (s.status === "done" && s.view) {
          apply(s.view);
          setHandle(s.view.account?.handle ?? null);
          setStatus("done");
        } else if (s.status === "expired") {
          setStatus("expired");
        }
      } catch (e) {
        setError(errorMessage(e));
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [code, status]);

  useEffect(() => {
    if (status !== "done") return;
    const timer = setTimeout(onClose, 1600);
    return () => clearTimeout(timer);
  }, [status]);

  const pretty = code ? `${code.slice(0, 3)}-${code.slice(3)}` : null;

  return (
    <>
      <h2 className={styles.title}>{t.pairTitle}</h2>
      <p className={styles.text}>{t.pairText}</p>
      <div className={styles.code}>
        <CodeDisplay code={status === "expired" ? null : pretty} label={t.pairCode} />
      </div>
      <p className={styles.status}>
        {status === "done" && handle ? (
          <span className={styles.ok}>
            <Check size={14} aria-hidden /> {t.pairDone(handle)}
          </span>
        ) : status === "expired" ? (
          t.pairExpired
        ) : code ? (
          t.pairWaiting
        ) : null}
      </p>
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.footer}>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {t.back}
        </Button>
        {status === "expired" && (
          <Button size="sm" onClick={start}>
            {t.pairNew}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onWeb}>
          {t.pairWeb}
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t.later}
        </Button>
      </div>
    </>
  );
}

/**
 * Webe bağlama: tarayıcıda `/link/KOD` açılır. Hesapsız cihazda orada kaydolunur ya da girilir; hızlı
 * profilde seçilen giriş yolu profile eklenir. Bağlanınca pencere kapanır.
 */
function Link({ onClose }: { onClose: () => void }) {
  const t = useT().profile;
  const apply = useProfile((s) => s.apply);
  const converting = useProfile((s) => !!s.state?.account);
  const [link, setLink] = useState<{ code: string; url: string } | null>(null);
  const [status, setStatus] = useState<"pending" | "expired" | "done">("pending");
  const [handle, setHandle] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const round = useRef(0);

  const start = async () => {
    const my = ++round.current;
    setError(null);
    setLink(null);
    setStatus("pending");
    try {
      const s = await api.linkStart(t.defaultLabel);
      if (my !== round.current) return;
      setLink(s);
      openExternal(s.url);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  useEffect(() => {
    void start();
    return () => {
      round.current++;
    };
  }, []);

  useEffect(() => {
    if (!link || status !== "pending") return;
    const my = round.current;
    const timer = setInterval(async () => {
      try {
        const s = await api.linkStatus();
        if (my !== round.current) return;
        if (s.status === "done" && s.view) {
          apply(s.view);
          setHandle(s.view.account?.handle ?? null);
          setStatus("done");
        } else if (s.status === "expired") {
          setStatus("expired");
        }
      } catch (e) {
        setError(errorMessage(e));
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [link, status]);

  useEffect(() => {
    if (status !== "done") return;
    const timer = setTimeout(onClose, 1600);
    return () => clearTimeout(timer);
  }, [status]);

  const pretty = link ? `${link.code.slice(0, 3)}-${link.code.slice(3)}` : null;

  return (
    <>
      <h2 className={styles.title}>{t.linkTitle}</h2>
      <p className={styles.text}>{converting ? t.linkConvertText : t.linkText}</p>
      <div className={styles.code}>
        <CodeDisplay code={status === "expired" ? null : pretty} label={t.linkCode} />
      </div>
      <p className={styles.status}>
        {status === "done" && handle ? (
          <span className={styles.ok}>
            <Check size={14} aria-hidden /> {t.linkDone(handle)}
          </span>
        ) : status === "expired" ? (
          t.pairExpired
        ) : link ? (
          t.pairWaiting
        ) : null}
      </p>
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.footer}>
        {status === "expired" ? (
          <Button size="sm" onClick={start}>
            {t.pairNew}
          </Button>
        ) : (
          link &&
          status === "pending" && (
            <Button size="sm" variant="ghost" onClick={() => openExternal(link.url)}>
              {t.linkOpen}
            </Button>
          )
        )}
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t.later}
        </Button>
      </div>
    </>
  );
}
