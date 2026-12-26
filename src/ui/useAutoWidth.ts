import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { growNow } from "../lib/motion";

/** Boyu yazılmış ya da canlandırılan hâliyle, küsuratlı; üstteki parçanın ölçeklenmesinden etkilenmez. */
const widthOf = (el: HTMLElement) => parseFloat(getComputedStyle(el).width);

/**
 * İçeriği değişince zıplamadan yeni doğal genişliğine geçen kap. Dururken genişlik yazılı kalmaz;
 * pencere boyutu ve dil değişince kendiliğinden uyar. Çıkan içerik akışta olmamalıdır (`Swap fit`).
 */
export function useAutoWidth<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  const width = useRef<number | null>(null);
  const run = useRef<{ anim: Animation; from: number; to: number } | null>(null);

  // Her çizimde: içerik değişmiş olabilir.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = run.current;
    const from = before ? widthOf(el) : width.current;
    const at = before?.anim.currentTime ?? null;
    before?.anim.cancel();
    run.current = null;
    const to = widthOf(el);
    width.current = to;
    if (from === null || Math.abs(from - to) < 1) return;
    // Yolun ortasında aynı yere gidiyorsa kaldığı yerden sürer.
    const same = before && Math.abs(before.to - to) < 1 ? before : null;
    const start = same ? same.from : from;
    const anim = growNow(el, start, to);
    if (!anim) return;
    if (same && at !== null) anim.currentTime = at;
    run.current = { anim, from: start, to };
    anim.onfinish = () => {
      if (run.current?.anim === anim) run.current = null;
    };
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sizes = new ResizeObserver(() => {
      if (!run.current) width.current = widthOf(el);
    });
    sizes.observe(el);
    return () => sizes.disconnect();
  }, []);

  return ref;
}
