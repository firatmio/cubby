import { useEffect, useState } from "react";
import { api, errorMessage } from "../lib/api";

export type HandleCheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ok"; handle: string }
  | { status: "bad"; reason: string }
  | { status: "error"; message: string };

/** Sunucudaki kuralın aynısı (`web/lib/handle.ts`): yazarken sunucuya sormadan önce. */
const HANDLE = /^[a-z0-9](?:[a-z0-9_]|\.(?!\.))*[a-z0-9_]$/;

export const handleLooksValid = (h: string) => h.length >= 3 && h.length <= 20 && HANDLE.test(h);

/** Oyundaki addan önerilen kullanıcı adı ("Fırat_Mio" → "firat_mio"). */
export function suggestHandle(name: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
  const h = name
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşü]/g, (c) => map[c])
    .replace(/[^a-z0-9_.]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._]+|\.+$/g, "")
    .slice(0, 20);
  return h.length >= 3 ? h : "";
}

/** Kullanıcı adı yazılırken uygunluk (biraz bekleyip sorar). `current`: kendi şu anki adı. */
export function useHandleCheck(handle: string, current: string | null): HandleCheckState {
  const [state, setState] = useState<HandleCheckState>({ status: "idle" });
  useEffect(() => {
    const h = handle.trim().toLowerCase();
    if (!h) return setState({ status: "idle" });
    if (current && h === current) return setState({ status: "ok", handle: h });
    if (!handleLooksValid(h)) return setState({ status: "bad", reason: "bad_handle" });
    setState({ status: "checking" });
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const r = await api.handleCheck(h);
        if (!live) return;
        setState(r.available && r.handle ? { status: "ok", handle: r.handle } : { status: "bad", reason: r.reason ?? "bad_handle" });
      } catch (e) {
        if (live) setState({ status: "error", message: errorMessage(e) });
      }
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [handle, current]);
  return state;
}
