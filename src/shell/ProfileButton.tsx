import { useEffect, useRef, useState } from "react";
import { UserRound } from "lucide-react";
import { useT } from "../i18n";
import { useAppStore } from "../store/appStore";
import { useProfile } from "../store/profileStore";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import styles from "./ProfileButton.module.css";

/** Başlık çubuğunda profil: tıklayınca ad ve `@ad`; düzenleme Ayarlar'da. Profil yoksa "Profil oluştur". */
export function ProfileButton() {
  const t = useT().profile;
  const account = useProfile((s) => s.state?.account ?? null);
  const openWelcome = useProfile((s) => s.openWelcome);
  const openSheet = useAppStore((s) => s.openSheet);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className={styles.wrap} ref={ref}>
      <button
        type="button"
        className={styles.button}
        aria-label={t.menu}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {account ? <Avatar profile={account} size={20} /> : <UserRound size={15} aria-hidden />}
      </button>
      {open && (
        <div className={styles.menu} role="menu">
          {account ? (
            <>
              <div className={styles.who}>
                <Avatar profile={account} size={40} />
                <div>
                  <strong>{account.displayName}</strong>
                  <span>@{account.handle}</span>
                </div>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setOpen(false);
                  openSheet("settings");
                }}
              >
                {t.edit}
              </Button>
            </>
          ) : (
            <>
              <p className={styles.text}>{t.cardTextNone}</p>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  setOpen(false);
                  openWelcome("create");
                }}
              >
                {t.createProfile}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setOpen(false);
                  openWelcome("pair");
                }}
              >
                {t.haveAccount}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
