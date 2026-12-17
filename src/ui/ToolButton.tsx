import type { ButtonHTMLAttributes } from "react";
import type { LucideIcon } from "lucide-react";
import styles from "./ToolButton.module.css";

/** Simgeli ve yazılı küçük düğme: başlık satırındaki dünya araçları kapsülünde. */
export function ToolButton({
  icon: Icon,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon }) {
  return (
    <button type="button" className={[styles.tool, className].filter(Boolean).join(" ")} {...rest}>
      <Icon size={14} aria-hidden />
      {children}
    </button>
  );
}
