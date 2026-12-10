import { useEffect, useRef } from "react";
import styles from "./SkinFlat.module.css";

/** Skin PNG'sinin önden görünüşü (şapka ve ceket katmanlarıyla) ya da pelerinin dış yüzü; pikselli. */
export function SkinFlat({ src, kind, slim = false, height = 96 }: { src: string; kind: "skin" | "cape"; slim?: boolean; height?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, h] = kind === "skin" ? [16, 32] : [10, 16];

  useEffect(() => {
    const img = new Image();
    let gone = false;
    img.onload = () => {
      const ctx = canvas.current?.getContext("2d");
      if (gone || !ctx) return;
      ctx.clearRect(0, 0, w, h);
      const put = (sx: number, sy: number, sw: number, sh: number, dx: number, dy: number) =>
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, sw, sh);
      if (kind === "cape") {
        put(1, 1, 10, 16, 0, 0);
        return;
      }
      const a = slim ? 3 : 4;
      const tall = img.naturalHeight >= 64;
      put(8, 8, 8, 8, 4, 0); // kafa
      put(20, 20, 8, 12, 4, 8); // gövde
      put(44, 20, a, 12, 4 - a, 8); // sağ kol
      put(4, 20, 4, 12, 4, 20); // sağ bacak
      if (tall) {
        put(36, 52, a, 12, 12, 8); // sol kol
        put(20, 52, 4, 12, 8, 20); // sol bacak
        put(20, 36, 8, 12, 4, 8); // ceket
        put(44, 36, a, 12, 4 - a, 8);
        put(52, 52, a, 12, 12, 8);
        put(4, 36, 4, 12, 4, 20);
        put(4, 52, 4, 12, 8, 20);
      } else {
        // Eski 64×32 skin: sol kol ve bacak sağdakinin aynası.
        ctx.save();
        ctx.scale(-1, 1);
        put(44, 20, 4, 12, -16, 8);
        put(4, 20, 4, 12, -12, 20);
        ctx.restore();
      }
      put(40, 8, 8, 8, 4, 0); // şapka
    };
    img.src = src;
    return () => {
      gone = true;
    };
  }, [src, kind, slim, w, h]);

  return <canvas ref={canvas} className={styles.flat} width={w} height={h} style={{ height, width: (height * w) / h }} aria-hidden />;
}
