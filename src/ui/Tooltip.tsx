import type { ReactNode } from "react";
import styles from "./Tooltip.module.css";

type Props = {
  /** Boşsa ipucu çizilmez. */
  text: string | null;
  children: ReactNode;
  className?: string;
};

/** İçindekine ipucu verir (`TipHost` çizer). Düğmelerde doğrudan `data-tip` yeter. */
export function Tooltip({ text, children, className }: Props) {
  if (!text) return <>{children}</>;
  return (
    <span className={[styles.wrap, className].filter(Boolean).join(" ")} data-tip={text}>
      {children}
    </span>
  );
}
