import { useEffect } from "react";
import { Users } from "lucide-react";
import { useT } from "../i18n";
import { formatCode } from "../lib/inviteCode";
import { useAppStore } from "../store/appStore";
import { useFriends } from "../store/friendsStore";
import { PersonAvatar } from "../ui/Avatar";
import { Toast } from "../ui/Toast";

/** Yeni istek ya da davet gelince üstte kısa bildirim. */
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

  const total = fresh ? fresh.requests.length + fresh.invites.length : 0;
  const invite = fresh?.invites[0];
  const request = fresh?.requests[0];
  const who = (p: { name: string; handle: string }) => p.name || `@${p.handle}`;
  const text =
    total > 1 ? t.toastMany(total) : invite ? t.toastInvite(who(invite.from), invite.world) : request ? t.toastRequest(who(request)) : "";
  const avatar = total === 1 ? (invite?.from.avatar ?? request?.avatar) : undefined;

  const act = () => {
    show(null);
    if (total === 1 && invite) openJoin(formatCode(invite.code));
    else setPage("friends");
  };

  return (
    <Toast
      id={fresh && total > 0 ? "friends" : null}
      icon={avatar ? <PersonAvatar avatar={avatar} size={20} /> : <Users size={16} aria-hidden />}
      action={{ label: total === 1 && invite ? t.join : t.see, run: act }}
      closeLabel={t.dismiss}
      onClose={() => show(null)}
    >
      {text}
    </Toast>
  );
}
