import type { ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useMotionRules } from "../lib/motion";
import styles from "./Swap.module.css";

type LayerProps = {
  order?: number;
  travel?: number;
  /** Kap içeriği kadar geniş (`useAutoWidth`): çıkan yazı yer kaplamaz, ikisi de ortalanır. */
  fit?: boolean;
  /** Sığmayıp kesilirse ipucunda tamamı görünür. */
  cut?: boolean;
  /** İçeriğin kendi sınıfı (hizalama, taşma). */
  layer?: string;
  children: ReactNode;
};

/**
 * Yerinde değişen içerik (yazı, simge): `id` değişince eskisi aşağı sönerken yenisi yukarıdan yerine
 * oturur. `order` yan yana birkaç parça değişirken sırası, `travel` yolun oranı.
 */
export function Swap({ id, className, ...layer }: LayerProps & { id: string; className?: string }) {
  return (
    <span className={[styles.stack, className].filter(Boolean).join(" ")} data-fit={layer.fit || undefined}>
      <AnimatePresence initial={false}>
        <Layer key={id} {...layer} />
      </AnimatePresence>
    </span>
  );
}

function Layer({ order = 0, travel = 0.5, cut, layer, children }: LayerProps) {
  const m = useMotionRules();
  const here = useIsPresent();
  return (
    <motion.span
      className={[styles.layer, layer].filter(Boolean).join(" ")}
      data-out={!here || undefined}
      data-tip-cut={cut && here ? "" : undefined}
      aria-hidden={!here || undefined}
      {...m.swap(order, travel)}
    >
      {children}
    </motion.span>
  );
}
