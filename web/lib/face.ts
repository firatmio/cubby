/**
 * Skin'den yüz: Discord kartında gösterilecek küçük PNG. Skin dokusunun 8×8 yüzü ve üstündeki şapka
 * katmanı kesilip büyütülür. Okunamayan dosyada null.
 */

import { decodePng, encodePng, isSkinPng } from "./png.js";

const SCALE = 16;
const SIDE = 8 * SCALE;

export function facePng(skin: Uint8Array): Uint8Array | null {
  let rgba: Uint8Array | null;
  try {
    rgba = isSkinPng(skin) ? (decodePng(skin, 64)?.px ?? null) : null;
  } catch {
    return null;
  }
  if (!rgba) return null;
  const at = (x: number, y: number) => rgba.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4);
  // Eski skinlerde şapka alanı baştan başa opak doldurulmuş olabiliyor: oyun gibi yok sayılır.
  let hat = false;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) hat ||= at(40 + x, 8 + y)[3] < 255;
  const rgb = new Uint8Array(SIDE * SIDE * 3);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const [px, py] = [Math.floor(x / SCALE), Math.floor(y / SCALE)];
      const face = at(8 + px, 8 + py);
      const over = at(40 + px, 8 + py);
      const a = hat ? over[3] / 255 : 0;
      for (let c = 0; c < 3; c++) rgb[(y * SIDE + x) * 3 + c] = Math.round(over[c] * a + face[c] * (1 - a));
    }
  return encodePng(SIDE, SIDE, rgb);
}
