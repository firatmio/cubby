import { motion, type HTMLMotionProps } from "motion/react";
import type { LucideIcon } from "lucide-react";
import styles from "./IconButton.module.css";

type Props = Omit<HTMLMotionProps<"button">, "children"> & {
  icon: LucideIcon;
  /** Ekran okuyucu ve ipucu. */
  label: string;
  size?: "sm" | "md" | "lg";
  variant?: "solid" | "ghost" | "bar_action";
  /** İpucu butonun altında mı görünsün (başlık çubuğu için). */
  tipBelow?: boolean;
  /** Basınca etiketi değişiyorsa (kopyala → kopyalandı) yeni etiket hemen gösterilir. */
  tipLive?: boolean;
};

/** Yuvarlak ikon butonu; üzerine gelince etiketi gösterir. */
export function IconButton({
  icon: Icon,
  label,
  size = "md",
  variant = "solid",
  tipBelow,
  tipLive,
  className,
  ...rest
}: Props) {
  const iconSize = size === "lg" ? 20 : size === "sm" ? 15 : 18;
  return (
    <motion.button
      type="button"
      aria-label={label}
      data-tip={label}
      data-tip-side={tipBelow ? "bottom" : undefined}
      data-tip-live={tipLive || undefined}
      className={[styles.button, styles[size], styles[variant], className].filter(Boolean).join(" ")}
      {...rest}
    >
      <Icon size={iconSize} aria-hidden />
    </motion.button>
  );
}
