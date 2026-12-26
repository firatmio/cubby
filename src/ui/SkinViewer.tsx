import { useContext, useEffect, useRef } from "react";
import { PageShown } from "../lib/pageShown";
import { useMotionLevel } from "../lib/perf";
import styles from "./SkinViewer.module.css";

type Viewer = import("skinview3d").SkinViewer;

/**
 * Döndürülebilir 3B karakter (skinview3d, ilk kullanımda yüklenir). Hareket azaltılınca kendi kendine
 * dönmez ve yürümez; fareyle yine çevrilir. Sayfası görünmezken çizilmez: sayfalar açıldıktan sonra
 * monte kalır, durmasa her karede ekran kartını ve arayüzü meşgul eder.
 */
export function SkinViewer({
  skin,
  cape,
  slim,
  width = 220,
  height = 300,
  label,
}: {
  skin: string | null;
  cape: string | null;
  slim: boolean;
  width?: number;
  height?: number;
  label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const still = useMotionLevel() === "off";
  const shown = useContext(PageShown);
  // Kütüphane geç yüklenir: o an geçerli olan değerler çizilsin (ilk çizimin eski değerleri değil).
  const latest = useRef({ skin, cape, slim, still, shown });
  latest.current = { skin, cape, slim, still, shown };

  useEffect(() => {
    let gone = false;
    import("skinview3d").then((s) => {
      if (gone || !canvas.current) return;
      const v = new s.SkinViewer({ canvas: canvas.current, width, height, renderPaused: !latest.current.shown });
      v.controls.enableZoom = false;
      v.controls.enablePan = false;
      v.zoom = 0.85;
      v.camera.position.set(20, 8, 42);
      viewer.current = v;
      apply();
    });
    return () => {
      gone = true;
      viewer.current?.dispose();
      viewer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const apply = () => {
    const v = viewer.current;
    if (!v) return;
    const { skin, cape, slim, still } = latest.current;
    if (skin) void v.loadSkin(skin, { model: slim ? "slim" : "default" });
    else v.loadSkin(null);
    if (cape) void v.loadCape(cape);
    else v.loadCape(null);
    v.autoRotate = !still;
    v.autoRotateSpeed = 0.6;
    void import("skinview3d").then((s) => {
      if (viewer.current === v) v.animation = still ? null : new s.IdleAnimation();
    });
  };

  useEffect(apply, [skin, cape, slim, still]);

  useEffect(() => {
    if (viewer.current) viewer.current.renderPaused = !shown;
  }, [shown]);

  return <canvas ref={canvas} className={styles.canvas} width={width} height={height} role="img" aria-label={label} />;
}
