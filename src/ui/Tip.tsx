import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useMotionRules } from "../lib/motion";
import styles from "./Tip.module.css";

type Side = "top" | "bottom" | "right";
type Shown = { id: number; text: string; el: HTMLElement; side: Side };

const GAP = 8;
const MARGIN = 8;
/** İlk ipucu biraz bekler; biri yeni kapandıysa yandaki hemen açılır (hızlı geçerken hepsi değil). */
const WAIT = 220;
const NEXT = 50;
const CHAIN = 350;

/** Öğenin ipucu metni. `data-tip-cut`: yalnız yazısı sığmayıp kesildiyse, kendi yazısı. */
function textOf(el: HTMLElement): string {
  if (el.dataset.tipCut === undefined) return el.dataset.tip ?? "";
  return el.scrollWidth > el.clientWidth ? (el.textContent ?? "") : "";
}

function find(from: EventTarget | null): HTMLElement | null {
  let el = from instanceof Element ? from.closest<HTMLElement>("[data-tip], [data-tip-cut]") : null;
  while (el && !textOf(el)) el = el.parentElement?.closest<HTMLElement>("[data-tip], [data-tip-cut]") ?? null;
  return el;
}

/**
 * Bütün ipuçlarını çizer: `data-tip="…"` taşıyan her öğe, üzerine gelince ya da klavyeyle odaklanınca.
 * - `data-tip-side`: "top" (varsayılan), "bottom", "right"; öğede ya da üstündeki kapta.
 * - `data-tip-now`: beklemeden (soru işareti). `data-tip-live`: basıldıktan sonra metni değişirse
 *   yeniden gösterilir ("Kopyala" → "Kopyalandı").
 * App'te bir kez çizilir; pencereye sabit olduğu için kaydırılan alanlarda kesilmez.
 */
export function TipHost() {
  const [tip, setTip] = useState<Shown | null>(null);

  useEffect(() => {
    let target: HTMLElement | null = null;
    let timer: number | undefined;
    let open = false;
    let closedAt = -Infinity;
    let id = 0;

    const show = (el: HTMLElement) => {
      const text = el.isConnected ? textOf(el) : "";
      if (!text) return;
      open = true;
      const side = (el.closest<HTMLElement>("[data-tip-side]")?.dataset.tipSide ?? "top") as Side;
      setTip({ id: ++id, text, el, side });
    };
    const hide = () => {
      window.clearTimeout(timer);
      if (!open) return;
      open = false;
      closedAt = performance.now();
      setTip(null);
    };
    // Basılınca metin değişen düğme (kopyala): üzerindeyken yeni metin gösterilir.
    const watch = new MutationObserver(() => target && target.dataset.tipLive !== undefined && show(target));
    const enter = (el: HTMLElement | null) => {
      if (el === target) return;
      hide();
      watch.disconnect();
      target = el;
      if (!el) return;
      watch.observe(el, { attributes: true, attributeFilter: ["data-tip"] });
      const wait = el.dataset.tipNow !== undefined ? 0 : performance.now() - closedAt < CHAIN ? NEXT : WAIT;
      timer = window.setTimeout(() => show(el), wait);
    };

    const onOver = (e: Event) => enter(find(e.target));
    const onFocus = (e: Event) => {
      if (e.target instanceof Element && e.target.matches(":focus-visible")) enter(find(e.target));
    };
    const onLeave = () => enter(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("mouseover", onOver);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onLeave);
    document.documentElement.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", onLeave);
    window.addEventListener("resize", hide);
    window.addEventListener("pointerdown", hide, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.clearTimeout(timer);
      watch.disconnect();
      document.removeEventListener("mouseover", onOver);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onLeave);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", onLeave);
      window.removeEventListener("resize", hide);
      window.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  return createPortal(<AnimatePresence>{tip && <Bubble key={tip.id} tip={tip} />}</AnimatePresence>, document.body);
}

function Bubble({ tip }: { tip: Shown }) {
  const m = useMotionRules();
  const place = useRef<HTMLDivElement>(null);
  const [origin, setOrigin] = useState("center");

  // Çizimden önce ölçülür: sığmadığı yönün karşısına geçer, pencerenin dışına taşmaz.
  useLayoutEffect(() => {
    const box = place.current;
    if (!box) return;
    const r = tip.el.getBoundingClientRect();
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    let left: number;
    let top: number;
    if (tip.side === "right") {
      const flip = r.right + GAP + w + MARGIN > window.innerWidth;
      left = flip ? r.left - GAP - w : r.right + GAP;
      top = r.top + r.height / 2 - h / 2;
      setOrigin(flip ? "right center" : "left center");
    } else {
      const above = r.top - GAP - h;
      const below = r.bottom + GAP;
      const up = tip.side === "top" ? above >= MARGIN : below + h + MARGIN > window.innerHeight;
      left = r.left + r.width / 2 - w / 2;
      top = up ? above : below;
      setOrigin(up ? "center bottom" : "center top");
    }
    box.style.left = `${Math.round(Math.min(Math.max(MARGIN, left), window.innerWidth - w - MARGIN))}px`;
    box.style.top = `${Math.round(Math.min(Math.max(MARGIN, top), window.innerHeight - h - MARGIN))}px`;
  }, [tip]);

  return (
    <div ref={place} className={styles.place}>
      <motion.div role="tooltip" className={styles.tip} style={{ transformOrigin: origin }} {...m.tip}>
        {tip.text}
      </motion.div>
    </div>
  );
}
