import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Users, X } from "lucide-react";
import { useT } from "../i18n";
import { formatCode } from "../lib/inviteCode";
import { spring } from "../lib/motion";
import { useAppStore } from "../store/appStore";
import { useFriends, useFriendsBadge } from "../store/friendsStore";
import { useProfile } from "../store/profileStore";
import { PersonAvatar } from "../ui/Avatar";
import styles from "./FriendsButton.module.css";
import toast from "./Update.module.css";

/** Başlık çubuğunda Arkadaşlar; rozet = gelen istekler + görülmemiş davetler. */
export function FriendsButton() {
  const t = useT().friends;
  const openSheet = useAppStore((s) => s.openSheet);
  const badge = useFriendsBadge();
  const hasAccount = useProfile((s) => !!s.state?.account);
  const load = useFriends((s) => s.load);

  // Açılışta döngünün son aldığı liste (döngü sonra `friends://changed` ile günceller).
  useEffect(() => {
    if (hasAccount) load(false).catch(console.error);
  }, [hasAccount, load]);

  const label = badge > 0 ? `${t.button} · ${t.badge(badge)}` : t.button;
  return (
    <button type="button" className={styles.button} aria-label={label} title={label} onClick={() => openSheet("friends")}>
      <Users size={15} aria-hidden />
      {badge > 0 && <span className={styles.badge}>{badge > 9 ? "9+" : badge}</span>}
    </button>
  );
}

/** Yeni istek ya da davet gelince üstte kısa bildirim. */
export function FriendsToast() {
  const t = useT().friends;
  const fresh = useFriends((s) => s.toast);
  const show = useFriends((s) => s.showToast);
  const openSheet = useAppStore((s) => s.openSheet);
  const openJoin = useAppStore((s) => s.openJoin);

  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => show(null), 9000);
    return () => clearTimeout(timer);
  }, [fresh, show]);

  const total = fresh ? fresh.requests.length + fresh.invites.length : 0;
  const invite = fresh?.invites[0];
  const request = fresh?.requests[0];
  const who = (p: { name: string; handle: string }) => p.name || `@${p.handle}`;
  const text =
    total > 1 ? t.toastMany(total) : invite ? t.toastInvite(who(invite.from), invite.world) : request ? t.toastRequest(who(request)) : "";
  const avatar = total === 1 ? (invite?.from.avatar ?? request?.avatar) : undefined;

  return (
    <AnimatePresence>
      {fresh && total > 0 && (
        <motion.div
          className={toast.toast}
          role="status"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={spring}
        >
          {avatar ? <PersonAvatar avatar={avatar} size={20} /> : <Users size={16} aria-hidden className={toast.toastIcon} />}
          <span className={styles.text}>{text}</span>
          {total === 1 && invite ? (
            <button
              type="button"
              className={toast.toastLink}
              onClick={() => {
                show(null);
                openJoin(formatCode(invite.code));
              }}
            >
              {t.join}
            </button>
          ) : (
            <button
              type="button"
              className={toast.toastLink}
              onClick={() => {
                show(null);
                openSheet("friends");
              }}
            >
              {t.see}
            </button>
          )}
          <button type="button" className={toast.toastClose} aria-label={t.dismiss} onClick={() => show(null)}>
            <X size={14} aria-hidden />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
