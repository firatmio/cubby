import type { Target, TargetAndTransition, Transition, Variants } from "motion/react";
import { useMotion, type Bounce, type MotionLevel } from "./perf";

/**
 * Hareketin tek kaynağı: "yerine oturan parça". Süreler, yaylar ve giriş/çıkış kuralları yalnız burada
 * ve `styles/tokens.css`'te durur; bileşen kendi süresini yazmaz.
 *
 * - Gelen parça hafif yukarıdan iner, yayla yuvasına oturur (`seat`, `item`, `window`, `toast`).
 * - Giden kısa sürede, hafif aşağı sönerek çekilir; yaylanmaz (`leave`).
 * - Aynı yerde değişen içerik (sayfa, bölüm, yazı): eskisi hemen söner, yenisi bir an sonra oturur;
 *   arada boş ekran kalmaz (`page`, `screen`, `swap`).
 * - Menü ve ipucu açıldığı yerden çıkar, 200 ms'yi geçmez (`menu`, `tip`).
 * - Seçimi gösteren işaret kayar: önündeki kenar hızlı, arkadaki yayla yetişir (`lead`, `trail`).
 *   Yol uzadıkça yay sıkılaşır: varınca birkaç pikselden fazla taşmaz, ezilmez.
 * - Basma ve üzerine gelme CSS'tedir (`--t-press`, `--t-tone`); yayın eğrisi oraya buradan gider.
 *
 * Seviye (`lib/perf.ts`): `full` yaylı, `simple` aynı yol yaylanmadan, `off` yalnız belirme.
 * Yaylanma (Ayarlar > Görünüm) yalnız `full`de etkilidir.
 */

/** Yaylanmanın çarpanı. */
const AMOUNT: Record<Bounce, number> = { calm: 0.55, balanced: 1, lively: 1.5 };
/** Bundan fazlası oturmak yerine sallanır. */
const MAX_BOUNCE = 0.6;

/** Kayan işaretin arka kenarı varınca en çok bu kadar taşar (px); küçük blokta çağıran azaltır. */
const MAX_OVER = 5;

/** `distance` yolunda taşması `over` pikseli geçmeyen en büyük sekme. */
export function bounceWithin(distance: number, over: number): number {
  if (distance <= over) return 1;
  const l = Math.log(distance / over);
  return 1 - l / Math.sqrt(Math.PI ** 2 + l ** 2);
}

/** Yer değiştiren içerikte yenisinin bekleyişi. */
const SWAP_WAIT = 0.05;

const EASE_IN = [0.4, 0, 1, 1] as const;
const EASE_OUT = [0.2, 0.8, 0.2, 1] as const;

/** Motion öğesine doğrudan yayılır: `<motion.div {...m.window}>`. */
export type Preset = { initial: Target; animate: TargetAndTransition; exit: TargetAndTransition };

export type MotionRules = ReturnType<typeof buildRules>;

export function buildRules(level: MotionLevel, bounce: Bounce) {
  const still = level === "off";
  const amount = level === "full" ? AMOUNT[bounce] : 0;

  const bounceOf = (b: number) => Math.min(b * amount, MAX_BOUNCE);
  /** `seconds` gözün gördüğü varış süresi; `b` dengeli yaylanmadaki sekme. */
  const spring = (seconds: number, b = 0.2, delay = 0): Transition =>
    still ? { duration: 0 } : { type: "spring", visualDuration: seconds, bounce: bounceOf(b), delay };
  const fadeIn = (seconds = 0.14, delay = 0): Transition => ({ duration: seconds, delay });
  const leave = (seconds = 0.12): Transition => ({ duration: seconds, ease: [...EASE_IN] });

  /** Yerini başkasına bırakan içerik: ilk anda söner. */
  const vanish: Transition = { duration: 0.1, ease: [...EASE_OUT] };

  /** Yol ve boy "kapalı"da kalkar: yalnız belirme. */
  const from = (y: number, scale = 1): Target => (still ? { opacity: 0 } : { opacity: 0, y, scale });
  const preset = (enter: Target, move: Transition, exit: Target, out = 0.12, inn = 0.14, delay = 0): Preset => ({
    initial: enter,
    animate: { ...(still ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }), transition: { ...move, opacity: fadeIn(inn, delay) } },
    exit: { ...exit, transition: leave(out) },
  });

  /** Yerine oturan parça. `order` sırası (40 ms arayla), `travel` yolun oranı (dar yerde 0.5). */
  const seat = (order = 0, travel = 1): Preset => {
    const delay = still ? 0 : order * 0.04;
    return preset(from(-14 * travel, 0.97), spring(0.3, 0.34, delay), from(5 * travel), 0.12, 0.14, delay);
  };

  /**
   * Aynı yerde değişen içerik: eskisi hemen söner, yenisi bir an sonra oturur. Yalnız `seat` olsaydı
   * iki yazı üst üste okunurdu.
   */
  const swap = (order = 0, travel = 0.5): Preset => {
    const delay = still ? 0 : SWAP_WAIT + order * 0.04;
    const { initial, animate } = preset(from(-14 * travel, 0.97), spring(0.3, 0.34, delay), {}, 0, 0.14, delay);
    return { initial, animate, exit: { ...from(5 * travel), transition: vanish } };
  };

  const item: Variants = {
    hidden: from(-14),
    show: { ...(still ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }), transition: { ...spring(0.3, 0.34), opacity: fadeIn() } },
    exit: { ...from(5), transition: leave() },
  };

  return {
    level,
    bounce,
    /** Yaylanma etkili mi (yalnız `full`). */
    springy: amount > 0,
    spring,
    leave,
    seat,
    swap,
    /** Sırayla oturan grup ve parçaları (`variants`). */
    group: { hidden: {}, show: { transition: { staggerChildren: still ? 0 : 0.04 } }, exit: {} } satisfies Variants,
    item,
    /** Grubun bütünü aynı yerdeki başka bir grupla değişiyorsa (`swap`ın grup hâli). */
    swapGroup: {
      hidden: {},
      show: { transition: { staggerChildren: still ? 0 : 0.04, delayChildren: still ? 0 : SWAP_WAIT } },
      exit: {},
    } satisfies Variants,
    swapItem: { ...item, exit: { ...from(5), transition: vanish } } satisfies Variants,
    /** Yer ya da boy değişimi (genişlik, konum). */
    base: spring(0.3, 0.2),
    /** Anahtar topuzu, onay işareti gibi küçük parça. */
    knob: spring(0.24, 0.32),
    /** Açılır ok. */
    turn: spring(0.26, 0.3),
    /** Kayan işaretin önden giden ve yetişen kenarı; sadede ikisi birlikte gider (esneme yok). */
    lead: amount > 0 ? spring(0.17, 0.1) : spring(0.22, 0),
    trail: (distance: number, over = MAX_OVER): Transition =>
      still
        ? { duration: 0 }
        : amount > 0
          ? { type: "spring", visualDuration: 0.3, bounce: Math.min(bounceOf(0.32), bounceWithin(distance, over)) }
          : spring(0.22, 0),
    /** Yükseklikle açılıp kapanan alan: altındaki içerik sallanmasın diye yaylanmaz. */
    fold: { ...spring(0.28, 0), opacity: { duration: 0.16 } } as Transition,
    /** Yeri değişmeyen işaretin belirip sönmesi. */
    blink: fadeIn(),
    /** Zemin ve resimlerin çapraz geçişi. */
    fade: { duration: still ? 0.2 : 0.45, ease: [...EASE_OUT] } as Transition,
    window: preset(from(-26, 0.95), spring(0.34, 0.3), from(10, 0.98), 0.14),
    backdrop: preset({ opacity: 0 }, {}, { opacity: 0 }, 0.14, 0.18),
    /** `up`: menü yukarı açılıyor. */
    menu: (up = false) => preset(from(up ? 8 : -8, 0.93), spring(0.21, 0.3), from(0, 0.97), 0.09, 0.08),
    tip: preset(from(0, 0.94), spring(0.16, 0.25), from(0, 0.97), 0.08, 0.08),
    toast: preset(from(-22, 0.97), spring(0.36, 0.32), from(5), 0.12),
    /** Ekranlar arası (ana ekran ↔ kurulum, Oyna ↔ dünya sayfası). */
    screen: {
      hidden: from(-14),
      show: {
        ...(still ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }),
        transition: { ...spring(0.32, 0.2, SWAP_WAIT), opacity: fadeIn(0.16, SWAP_WAIT) },
      },
      exit: { ...from(5), transition: vanish },
    } satisfies Variants,
    /** Kenar çubuğunun sayfaları: hep monte dururlar, görünmeyen çizilmez. */
    page: {
      show: {
        visibility: "visible",
        ...(still ? { opacity: 1 } : { opacity: 1, y: 0 }),
        transition: { ...spring(0.3, 0.2, SWAP_WAIT), opacity: fadeIn(0.14, SWAP_WAIT), visibility: { duration: 0 } },
      },
      hidden: { ...(still ? { opacity: 0 } : { opacity: 0, y: 5 }), transition: vanish, transitionEnd: { visibility: "hidden", ...(still ? {} : { y: -12 }) } },
    } satisfies Variants,
    /** Yandan gelen bölme (kenar çubuğu, Keşfet önizlemesi). Kenarı açılmasın diye yaylanmaz. */
    panel: (x: number | string): Preset => ({
      initial: still ? { opacity: 0 } : { opacity: 0, x },
      animate: { opacity: 1, ...(still ? {} : { x: 0 }), transition: { ...spring(0.28, 0), opacity: fadeIn() } },
      exit: { opacity: 0, ...(still ? {} : { x }), transition: { ...leave(0.16) } },
    }),
    /** Adımlar (kurulum, tur): yenisi gidilen yönden gelip oturur, eskisi geride söner. `custom` = yön (1 ileri, -1 geri). */
    slide: (still
      ? { enter: { opacity: 0 }, center: { opacity: 1, transition: { duration: 0.15 } }, exit: { opacity: 0, transition: { duration: 0.1 } } }
      : {
          enter: (dir: number) => ({ opacity: 0, x: dir * 56 }),
          center: { opacity: 1, x: 0, transition: { ...spring(0.34, 0.2, SWAP_WAIT), opacity: fadeIn(0.16, SWAP_WAIT) } },
          exit: (dir: number) => ({ opacity: 0, x: dir * -20, transition: vanish }),
        }) as Variants,
    /** Bandın içinde yan yana kayan resimler: arada boşluk açılmasın diye yaylanmaz. */
    strip: (still
      ? { enter: { opacity: 0 }, center: { opacity: 1, transition: { duration: 0.15 } }, exit: { opacity: 0, transition: { duration: 0.15 } } }
      : {
          enter: (dir: number) => ({ x: `${dir * 100}%` }),
          center: { x: "0%", transition: spring(0.36, 0) },
          exit: (dir: number) => ({ x: `${-dir * 100}%`, transition: spring(0.36, 0) }),
        }) as Variants,
  };
}

/**
 * Düzeni birden değişen parçaları (kenar çubuğunun görünümü) sırayla yeni yerine oturtur. Yalnız
 * `translate` ve `opacity` oynar, sonunda iz bırakmaz.
 */
export function seatNow(elements: Iterable<Element>) {
  const { level, bounce } = useMotion.getState();
  const curve = springCurve(0.28, Math.min(0.34 * (level === "full" ? AMOUNT[bounce] : 0), MAX_BOUNCE));
  const all = Array.from(elements);
  // Kaç parça olursa olsun sonuncusu da hemen gelir.
  const step = Math.min(18, 110 / all.length);
  let i = 0;
  for (const el of all) {
    if (level === "off") el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140 });
    else
      el.animate(
        [
          { opacity: 0, translate: "0 -12px" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: curve.ms, delay: i++ * step, easing: curve.css, fill: "backwards" },
      );
  }
}

/** Genişliği değişen kabı yeni boyuna geçirir (`useAutoWidth`). Bitince iz bırakmaz; "kapalı"da oynamaz. */
export function growNow(el: HTMLElement, from: number, to: number): Animation | null {
  const { level, bounce } = useMotion.getState();
  if (level === "off") return null;
  const curve = springCurve(0.22, Math.min(0.2 * (level === "full" ? AMOUNT[bounce] : 0), bounceWithin(Math.abs(to - from), MAX_OVER)));
  return el.animate([{ width: `${from}px` }, { width: `${to}px` }], { duration: curve.ms, easing: curve.css });
}

const cache = new Map<string, MotionRules>();
function rulesFor(level: MotionLevel, bounce: Bounce): MotionRules {
  const key = `${level}:${bounce}`;
  let r = cache.get(key);
  if (!r) cache.set(key, (r = buildRules(level, bounce)));
  return r;
}

/** Geçerli seviye ve yaylanmanın kuralları. */
export function useMotionRules(): MotionRules {
  const level = useMotion((s) => s.level);
  const bounce = useMotion((s) => s.bounce);
  return rulesFor(level, bounce);
}

/**
 * `motion/react` yayının CSS karşılığı: aynı eğri `linear()` olarak. Yay görünen süresinden sonra da
 * biraz sallandığı için CSS süresi daha uzundur.
 */
export function springCurve(seconds: number, bounce: number, steps = 40): { ms: number; points: number[]; css: string } {
  const w = (2 * Math.PI) / (seconds * 1.2);
  const z = 1 - Math.min(bounce, 0.95);
  const wd = w * Math.sqrt(Math.max(1 - z * z, 1e-6));
  const end = seconds * 2.2;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * end;
    return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
  });
  points[0] = 0;
  points[steps] = 1;
  return { ms: Math.round(end * 1000), points, css: `linear(${points.map((p) => +p.toFixed(4)).join(", ")})` };
}

/** Yaylanmaya bağlı CSS değişkenleri (sabit olanlar `tokens.css`'te). */
export function cssRules(level: MotionLevel, bounce: Bounce): Record<string, string> {
  const amount = level === "full" ? AMOUNT[bounce] : 0;
  const move = springCurve(0.26, Math.min(0.2 * amount, MAX_BOUNCE));
  const press = springCurve(0.17, Math.min(0.42 * amount, MAX_BOUNCE));
  const [scale, card, drop] = level === "full" ? ["0.955", "0.985", "1.5px"] : level === "simple" ? ["0.975", "0.99", "0px"] : ["1", "1", "0px"];
  return {
    "--spring": move.css,
    "--spring-t": level === "off" ? "0ms" : `${move.ms}ms`,
    "--press-ease": press.css,
    "--press-t": level === "off" ? "0ms" : `${press.ms}ms`,
    "--press-small": scale,
    "--press-large": card,
    "--press-drop": drop,
    "--hover-lift": level === "full" ? "-3px" : "0px",
  };
}

if (typeof document !== "undefined") {
  const apply = ({ level, bounce }: { level: MotionLevel; bounce: Bounce }) => {
    for (const [k, v] of Object.entries(cssRules(level, bounce))) document.documentElement.style.setProperty(k, v);
  };
  apply(useMotion.getState());
  useMotion.subscribe((s, before) => {
    if (s.level !== before.level || s.bounce !== before.bounce) apply(s);
  });
}
