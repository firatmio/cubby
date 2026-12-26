import { useEffect } from "react";
import { Users } from "lucide-react";
import { useT } from "../i18n";
import { formatCode } from "../lib/inviteCode";
import { useAppStore } from "../store/appStore";
import { useFriends } from "../store/friendsStore";
import { PersonAvatar } from "../ui/Avatar";
import { Toast } from "../ui/Toast";

/** Yeni istek ya da davet gelince, arkadaşın dünyasını açınca üstte kısa bildirim. */
export function FriendsToast() {
  const t = useT().friends;
  const fresh = useFriends((s) => s.toast);
  const show = useFriends((s) => s.showToast);
  const setPage = useAppStore((s) => s.setPage);
  const openJoin = useAppStore((s) => s.openJoin);

  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => show(null), 9000);
    return () => clearTimeout(timer);
  }, [fresh, show]);

  const total = fresh ? fresh.requests.length + fresh.invites.length + fresh.opened.length : 0;
  const invite = fresh?.invites[0];
  const opened = fresh?.opened[0];
  const request = fresh?.requests[0];
  /** Tek haber bir dünyaysa düğme doğrudan ona götürür. */
  const code = total === 1 ? (invite ?? opened)?.code : undefined;
  const who = (p: { name: string; handle: string }) => p.name || `@${p.handle}`;
  const text =
    total > 1
      ? t.toastMany(total)
      : invite
        ? t.toastInvite(who(invite.from), invite.world)
        : opened
          ? t.toastOpened(who(opened.from), opened.world)
          : request
            ? t.toastRequest(who(request))
            : "";
  const avatar = total === 1 ? (invite ?? opened)?.from.avatar ?? request?.avatar : undefined;

  const act = () => {
    show(null);
    if (code) openJoin(formatCode(code));
    else setPage("friends");
  };

  return (
    <Toast
      id={fresh && total > 0 ? "friends" : null}
      icon={avatar ? <PersonAvatar avatar={avatar} size={20} /> : <Users size={16} aria-hidden />}
      action={{ label: code ? t.join : t.see, run: act }}
      closeLabel={t.dismiss}
      onClose={() => show(null)}
    >
      {text}
    </Toast>
  );
}
