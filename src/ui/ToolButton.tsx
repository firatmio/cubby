import type { ButtonHTMLAttributes } from "react";
import type { LucideIcon } from "lucide-react";
import styles from "./ToolButton.module.css";

/** Simgeli ve yazılı, cam zeminli küçük düğme (Oyna'nın üstündeki dünya araçları). */
export function ToolButton({
  icon: Icon,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon }) {
  return (
    <button type="button" className={[styles.tool, className].filter(Boolean).join(" ")} {...rest}>
      <Icon size={15} aria-hidden />
      {children}
    </button>
  );
}
