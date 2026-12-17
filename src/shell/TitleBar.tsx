import { useEffect, useState, type MouseEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { IS_MOCK } from "../lib/api";
import { useAppStore } from "../store/appStore";
import { IconButton } from "../ui/IconButton";
import { useT } from "../i18n";
import { UpdatePill } from "./Update";
import { useToolbarSlot } from "./toolbarSlot";
import styles from "./TitleBar.module.css";

/** Pencere işlemleri; tarayıcıdaki mock modunda etkisiz. */
const win = () => (IS_MOCK ? null : getCurrentWindow());

/** Boş yerden sürükleme, çift tıklayınca büyütme (başlık çubuğu ve kenar çubuğunun üstü). */
export function dragWindow(e: MouseEvent) {
  if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input")) return;
  if (e.detail === 2) win()?.toggleMaximize().catch(console.error);
  else win()?.startDragging().catch(console.error);
}

/**
 * Kendi başlık çubuğumuz: boş yerden sürüklenir, çift tıklayınca büyür/geri döner; güncelleme hapı,
 * küçült, büyüt ve kapat. Ana görünümde kenar çubuğunun sağında kalır (adı orada yazar).
 */
export function TitleBar() {
  const home = useAppStore((s) => s.view === "home");
  const play = useAppStore((s) => s.page === "play");
  const t = useT().titleBar;
  const [maximized, setMaximized] = useState(false);
  const setSlot = useToolbarSlot((s) => s.set);

  // Büyütülmüş mü: pencere boyutu her değiştiğinde sorulur (Windows'un kendi kısayolları da dahil).
  useEffect(() => {
    const w = win();
    if (!w) return;
    let un: (() => void) | undefined;
    const check = () => void w.isMaximized().then(setMaximized).catch(console.error);
    check();
    w.onResized(check).then((f) => (un = f));
    return () => un?.();
  }, []);

  return (
    <header className={styles.bar} data-home={home || undefined} onMouseDown={dragWindow}>
      {!home && <span className={styles.name}>Cubby</span>}
      {/* Oyna'daki dünya araçları buraya gelir; boşken görünmez. */}
      {home && play && <div ref={setSlot} className={styles.slot} />}
      <div className={styles.actions}>
        <UpdatePill />
        <IconButton icon={Minus} label={t.minimize} size="sm" variant="ghost" tipBelow onClick={() => win()?.minimize()} />
        <IconButton
          icon={maximized ? Copy : Square}
          label={maximized ? t.restore : t.maximize}
          size="sm"
          variant="ghost"
          tipBelow
          className={styles.max}
          onClick={() => win()?.toggleMaximize()}
        />
        <IconButton
          icon={X}
          label={t.close}
          size="sm"
          variant="ghost"
          tipBelow
          className={styles.close}
          onClick={() => win()?.close()}
        />
      </div>
    </header>
  );
}
