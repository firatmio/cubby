import { useId, type CSSProperties, type ReactNode } from "react";
import { useLang } from "../i18n";
import type { Equipped } from "../lib/api";
import { cosmeticOf, frameSvg } from "../../web/lib/cosmetics";
import type { ColorDef, FrameDef } from "../../web/lib/cosmetics-data";
import styles from "./Cosmetic.module.css";

/** Yüzün etrafına giyilen çerçeve (yoksa yüz olduğu gibi). Çerçeve yerleşimi değiştirmez, dışa taşar. */
export function Framed({ frame, size, children }: { frame?: string; size: number; children: ReactNode }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const def = cosmeticOf(frame) as FrameDef | undefined;
  if (!def || def.slot !== "frame") return <>{children}</>;
  return (
    <span className={styles.framed} style={{ width: size, height: size }}>
      {children}
      {/* Çizim katalogdaki sabit verilerden üretilir; kullanıcı metni içermez. */}
      <span className={styles.frame} aria-hidden dangerouslySetInnerHTML={{ __html: frameSvg(def, uid) }} />
    </span>
  );
}

/** Giyilen isim rengi (geçişse metne kesilir). */
export function nameStyle(equipped: Equipped | undefined): CSSProperties | undefined {
  const def = cosmeticOf(equipped?.color) as ColorDef | undefined;
  if (!def || def.slot !== "color") return undefined;
  if (def.colors.length === 1) return { color: def.colors[0] };
  return {
    background: `linear-gradient(90deg, ${def.colors.join(", ")})`,
    WebkitBackgroundClip: "text",
    backgroundClip: "text",
    color: "transparent",
  };
}

/** Giyilen unvanın adı. */
export function useTitle(equipped: Equipped | undefined): string | null {
  const lang = useLang((s) => s.lang);
  const def = cosmeticOf(equipped?.title);
  return def && def.slot === "title" ? def.name[lang] : null;
}

/** Ad (giyilen renkle); `title` ise üstünde küçük unvan satırı. */
export function NameTag({ name, equipped, title = false }: { name: string; equipped?: Equipped; title?: boolean }) {
  const t = useTitle(equipped);
  return (
    <>
      {title && t && <span className={styles.title}>{t}</span>}
      <span style={nameStyle(equipped)}>{name}</span>
    </>
  );
}
