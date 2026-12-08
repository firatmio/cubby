/** Yüklenen skin: yalnız PNG, 64×64 ya da 64×32 (eski biçim), en çok 16 KB. */

export const SKIN_MAX_BYTES = 16 * 1024;
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function isSkinPng(b: Uint8Array): boolean {
  if (b.length < 33 || b.length > SKIN_MAX_BYTES) return false;
  if (!SIGNATURE.every((x, i) => b[i] === x)) return false;
  // İlk parça IHDR: uzunluk (4) + "IHDR" (4) + genişlik (4) + yükseklik (4).
  if (String.fromCharCode(...b.slice(12, 16)) !== "IHDR") return false;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const w = view.getUint32(16);
  const h = view.getUint32(20);
  return w === 64 && (h === 64 || h === 32);
}
