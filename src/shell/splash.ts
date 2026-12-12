/**
 * Açılış ekranı (`index.html`'deki `#splash`). Pencere gizli açılır (beyaz kare görünmesin diye) ve burada
 * gösterilir; ilk veriler gelince ya da en geç {@link MAX_MS} sonra ekran yumuşakça kaybolur. Animasyon
 * en az {@link MIN_MS} sürer ki göz kırpması gibi durmasın.
 */

import { getCurrentWindow } from "@tauri-apps/api/window";
import { IS_MOCK } from "../lib/api";

const MIN_MS = 900;
const MAX_MS = 2500;

const started = performance.now();
let done = false;

/** Pencereyi gösterir. Rust da birkaç saniye sonra kendisi gösterir; bu yalnızca beklememek için. */
export function showWindow() {
  if (IS_MOCK) return;
  getCurrentWindow().show().catch(console.error);
}

/** Açılış ekranını kaldırır (bir kez). */
export function hideSplash() {
  if (done) return;
  done = true;
  const el = document.getElementById("splash");
  if (!el) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = still ? 0 : Math.max(0, MIN_MS - (performance.now() - started));
  setTimeout(() => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 320);
  }, wait);
}

setTimeout(hideSplash, MAX_MS);
