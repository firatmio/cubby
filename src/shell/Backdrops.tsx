import { Background } from "./Background";
import styles from "./Backdrops.module.css";

type Props = {
  image: string | null;
  color: string;
  /** Oyna'da (ve kurulumda) dünyanın kapağı; diğer sayfalarda resimsiz, dünyanın renginde ışıltı. */
  cover: boolean;
};

/**
 * Pencerenin arkasındaki iki zemin üst üste: dünyanın kapağı ve resimsiz ışıltılı zemin. Sayfa
 * değişince aralarında yumuşak geçiş olur. Kenar çubuğunun ve başlık çubuğunun arkası da dahil.
 */
export function Backdrops({ image, color, cover }: Props) {
  return (
    <div className={styles.root} aria-hidden>
      <div className={styles.layer} data-on={cover || undefined}>
        <Background image={image} color={color} />
      </div>
      <div className={styles.layer} data-on={!cover || undefined}>
        <div className={styles.glow} style={{ "--glow": color } as React.CSSProperties} />
      </div>
    </div>
  );
}
