import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { AnimatePresence, animate, cancelFrame, frame, motion, useMotionValue, type MotionStyle } from "motion/react";
import { useMotionRules } from "../lib/motion";
import styles from "./Sidebar.module.css";

type Place = { id: string; top: number; height: number; list: boolean };

/** Satırın çubuktaki yeri: kaydırmadan ve basınca küçülmeden etkilenmez. */
function placeOf(side: HTMLElement, id: string): Place | null {
  const row = side.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`);
  if (!row) return null;
  let top = 0;
  // `offsetTop` üstteki kabın çizgisinin içinden ölçülür; çizginin kalınlığı da eklenir.
  for (let n: HTMLElement | null = row; n && n !== side; n = n.offsetParent as HTMLElement | null)
    top += n.offsetTop + (n === row ? 0 : n.clientTop);
  return { id, top, height: row.offsetHeight, list: !!row.closest("[data-rows]") };
}

/** Küçük bloğun boyu ve ince çizginin satırın uçlarından payı. */
const BLOCK = 7;
const LINE_INSET = 9;
/** Tepsideki iki göz arası, yaklaşık. */
const CELL = 40;

/** İşaretin çizildiği iki yer: çubuğun üstüne serili katman ve kaydırılan listenin içi. */
export type MarkRefs = { over: RefObject<HTMLDivElement | null>; inside: RefObject<HTMLDivElement | null> };

/** Arkadaki zemin ve kenardaki blok (Çizgi'de ince çizgi). */
export function MarkLayer({ at }: { at: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={at} className={styles.marks} data-mark aria-hidden>
      <span className={styles.ground} />
      <span className={styles.block} />
    </div>
  );
}

/**
 * Seçili satırın işareti. Seçim değişince sayfalar, dünyalar ve alttaki satırlar arasında kayar;
 * gittiği yöndeki kenarı önden gider.
 *
 * İki kopyası vardır, hep biri görünür: seçili dünya listedeyken işaret listenin içindedir (onunla
 * kayar, kenarında onunla solar); listeyle dışarısı arasında yol alırken üstteki katmandadır.
 * Satırların yeri değişince (çubuk daralırken, güncelleme satırı gelince) yaylanmadan, aynı karede
 * izler; bu yüzden yeri React ya da Motion değil `paint` yazar.
 */
export function useSidebarMark(side: RefObject<HTMLElement | null>, target: string | null, line = false): MarkRefs {
  const m = useMotionRules();
  const over = useRef<HTMLDivElement>(null);
  const inside = useRef<HTMLDivElement>(null);
  const last = useRef<Place | null>(null);
  const goal = useRef<number[]>([]);
  const run = useRef(0);
  const moving = useRef(false);
  /** Katmandayken satır koordinatına eklenen kaydırma payı. */
  const scroll = useRef(0);
  /** Listenin çubuktaki yeri; `sync` ölçer. `paint` her karede çalışır, ölçü sorarsa sayfa baştan yerleşir. */
  const listTop = useRef(0);

  const top = useMotionValue(0);
  const bottom = useMotionValue(0);
  const blockTop = useMotionValue(0);
  const blockBottom = useMotionValue(0);

  const paint = useCallback(() => {
    const put = (layer: HTMLElement | null, shift: number) => {
      const [ground, block] = Array.from(layer?.children ?? []) as HTMLElement[];
      if (!ground || !block) return;
      ground.style.transform = `translateY(${top.get() + shift}px)`;
      ground.style.height = `${Math.max(0, bottom.get() - top.get())}px`;
      block.style.transform = `translateY(${blockTop.get() + shift}px)`;
      block.style.height = `${Math.max(0, blockBottom.get() - blockTop.get())}px`;
    };
    // Listenin içindeki kopya listenin kendi koordinatındadır.
    put(inside.current, -listTop.current);
    put(over.current, scroll.current);
  }, [top, bottom, blockTop, blockBottom]);

  /** Hangi kopya görünsün. */
  const show = useCallback((where: "over" | "inside" | null) => {
    if (over.current) over.current.dataset.at = where === "over" ? "here" : where ? "other" : "none";
    if (inside.current) inside.current.dataset.at = where === "inside" ? "here" : where ? "other" : "none";
  }, []);

  const sync = useCallback(() => {
    const el = side.current;
    const list = inside.current?.parentElement;
    if (!el || !list) return;
    listTop.current = list.offsetTop + list.clientTop;
    const edges = [top, bottom, blockTop, blockBottom];
    const before = last.current;
    const to = target === null ? null : placeOf(el, target);
    last.current = to;
    if (!to) {
      run.current++;
      moving.current = false;
      show(null);
      return;
    }
    const inset = line ? LINE_INSET : (to.height - BLOCK) / 2;
    const ends = [to.top, to.top + to.height, to.top + inset, to.top + to.height - inset];
    const rest = to.list ? "inside" : "over";
    const next = to.list ? -list.scrollTop : 0;
    const settle = () => {
      run.current++;
      moving.current = false;
      scroll.current = next;
      edges.forEach((v, i) => v.jump(ends[i]));
      goal.current = ends;
      paint();
      show(rest);
    };
    if (!before || m.level === "off") return settle();

    // Aynı görünen yer, yeni koordinatla. Kaydırılıp görünmez olmuş işaret listenin kenarından çıkar.
    let shift = scroll.current - next;
    if (before.list && !to.list) {
      const at = top.get() + scroll.current;
      const low = list.offsetTop;
      shift += Math.min(Math.max(at, low), Math.max(low, low + list.clientHeight - before.height)) - at;
    }
    if (shift) edges.forEach((v) => v.jump(v.get() + shift));
    scroll.current = next;

    if (before.id === to.id && !moving.current) return settle();
    if (moving.current && !shift && goal.current.every((g, i) => g === ends[i])) return;
    goal.current = ends;
    moving.current = true;
    if (!before.list || !to.list) show("over");
    paint();
    const down = ends[0] >= top.get();
    const far = Math.abs(ends[0] - top.get());
    // Küçük blok zemin kadar taşarsa ezilir.
    const trail = [m.trail(far), m.trail(far, 2)];
    const id = ++run.current;
    let left = edges.length;
    edges.forEach((v, i) =>
      animate(v, ends[i], {
        ...((i % 2 === 0) === down ? trail[i >> 1] : m.lead),
        onComplete: () => {
          if (id !== run.current || --left > 0) return;
          moving.current = false;
          paint();
          show(rest);
        },
      }),
    );
  }, [side, target, line, m, top, bottom, blockTop, blockBottom, paint, show]);

  useEffect(() => {
    // Dört kenar aynı karede değişir; bir kez çizilir.
    const off = [top, bottom, blockTop, blockBottom].map((v) => v.on("change", () => frame.render(paint)));
    return () => {
      off.forEach((f) => f());
      cancelFrame(paint);
    };
  }, [top, bottom, blockTop, blockBottom, paint]);

  // Seçilen dünya listenin görünen yerinde olsun.
  useLayoutEffect(() => {
    const row = target && side.current?.querySelector<HTMLElement>(`[data-rows] [data-row="${CSS.escape(target)}"]`);
    if (row) row.scrollIntoView({ block: "nearest", behavior: last.current && m.level !== "off" ? "smooth" : "instant" });
  }, [side, target, m.level]);

  useLayoutEffect(() => {
    const el = side.current;
    const list = inside.current?.parentElement;
    if (!el || !list) return;
    const sizes = new ResizeObserver(sync);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(el);
      for (const group of Array.from(el.children)) {
        if (group.hasAttribute("data-mark")) continue;
        sizes.observe(group);
        for (const child of Array.from(group.children)) if (!child.hasAttribute("data-mark")) sizes.observe(child);
      }
      sync();
    };
    watch();
    const rows = new MutationObserver(watch);
    for (const group of Array.from(el.children)) rows.observe(group, { childList: true });
    const onScroll = () => {
      if (!last.current?.list) return;
      scroll.current = -list.scrollTop;
      paint();
    };
    list.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      sizes.disconnect();
      rows.disconnect();
      list.removeEventListener("scroll", onScroll);
    };
  }, [side, sync, paint]);

  return { over, inside };
}

/**
 * Raf'taki simge tepsisinin işareti. Yeri piksel değil sıra numarasıdır (`--a`, `--b`: arka ve ön
 * kenar); tepsi geniş çubukta yatay, dar çubukta dikey dizildiği için yeri CSS hesaplar.
 */
export function TrayMark({ index }: { index: number | null }) {
  return <AnimatePresence initial={false}>{index !== null && <TraySpan key="mark" index={index} />}</AnimatePresence>;
}

function TraySpan({ index }: { index: number }) {
  const m = useMotionRules();
  const a = useMotionValue(index);
  const b = useMotionValue(index);
  const before = useRef(index);
  useLayoutEffect(() => {
    if (index === before.current) return;
    const on = index > before.current;
    const far = Math.abs(index - before.current) * CELL;
    before.current = index;
    const trail = m.trail(far);
    animate(a, index, on ? trail : m.lead);
    animate(b, index, on ? m.lead : trail);
  }, [index, m, a, b]);
  return (
    <motion.span
      className={styles.trayMark}
      style={{ "--a": a, "--b": b } as MotionStyle}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={m.blink}
      aria-hidden
    />
  );
}
