import { useEffect, useState } from "react";
import { getT } from "../../i18n";
import { api, errorMessage, type Friend } from "../../lib/api";
import { formatCode } from "../../lib/inviteCode";
import { handleLooksValid } from "../../shell/useHandleCheck";

const RANK: Record<string, number> = { hosting: 0, playing: 1, online: 2 };

/** Önce çevrimiçiler (dünyası açık olan en üstte), sonra ada göre. */
export function sortFriends(list: Friend[]): Friend[] {
  const rank = (f: Friend) => (f.presence ? (RANK[f.presence.state] ?? 2) : 3);
  return [...list].sort((a, b) => rank(a) - rank(b) || (a.name || a.handle).localeCompare(b.name || b.handle));
}

/** "Çevrimiçi", "Köy açık · 3 oyuncu", "Ayşe'nin dünyasında" ya da "Çevrimdışı". */
export function presenceLine(f: Friend): string {
  const t = getT().friends;
  const p = f.presence;
  if (!p) return t.offlineFriend;
  if (p.state === "hosting" && p.world) return t.hosting(p.world.name, p.world.players);
  if (p.state === "playing" && p.world) return t.playing(p.world.name);
  return t.online;
}

/** Katılınabilir açık dünyanın kodu (`K7M-2QX`). */
export function joinCode(f: Friend): string | null {
  const code = f.presence?.state === "hosting" ? f.presence.world?.code : undefined;
  return code ? formatCode(code) : null;
}

export type FriendHandleState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "found"; handle: string }
  | { status: "bad"; message: string };

/** Arkadaşın adı yazılırken: böyle bir hesap var mı (`handle.check`'in tersi: "alınmış" = var). */
export function useFriendHandle(handle: string, own: string | null): FriendHandleState {
  const [state, setState] = useState<FriendHandleState>({ status: "idle" });
  useEffect(() => {
    const t = getT().friends;
    const h = handle.trim().replace(/^@/, "").toLowerCase();
    if (!h) return setState({ status: "idle" });
    if (h === own) return setState({ status: "bad", message: t.self });
    if (!handleLooksValid(h)) return setState({ status: "bad", message: t.badHandle });
    setState({ status: "checking" });
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const r = await api.handleCheck(h);
        if (!live) return;
        setState(
          r.reason === "handle_taken"
            ? { status: "found", handle: h }
            : { status: "bad", message: r.reason === "bad_handle" ? t.badHandle : t.notFound },
        );
      } catch (e) {
        if (live) setState({ status: "bad", message: errorMessage(e) });
      }
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [handle, own]);
  return state;
}
