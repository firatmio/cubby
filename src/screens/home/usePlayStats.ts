import { useEffect, useRef, useState } from "react";
import { api, type PlayStats, type ServerStatus } from "../../lib/api";

/** Bu açılışta okunanlar: dünyaya dönünce yazı boştan gelip değişmez. */
const known = new Map<string, PlayStats>();

/**
 * Son oynanma + toplam süre; sunucu kapandığında (yeni oturum yazıldı) yenilenir. Henüz
 * okunmadıysa `null`.
 */
export function usePlayStats(id: string, status: ServerStatus): PlayStats | null {
  const [, setRead] = useState(0);
  const settled = status === "stopped" || status === "crashed";
  const was = useRef({ id, settled });
  useEffect(() => {
    // Oturum kaydı durum olayından hemen sonra yazılıyor; kısa bir gecikme yeter.
    const closed = was.current.id === id && !was.current.settled;
    was.current = { id, settled };
    if (!settled) return;
    let cancelled = false;
    const t = setTimeout(
      () => {
        api
          .playStats(id)
          .then((s) => {
            known.set(id, s);
            if (!cancelled) setRead((n) => n + 1);
          })
          .catch(console.error);
      },
      closed ? 300 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [id, settled]);
  return known.get(id) ?? null;
}
