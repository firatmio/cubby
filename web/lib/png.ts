/** PNG okuma ve yazma; yüklenen skin denetimi. */

import { crc32, deflateSync, inflateSync } from "node:zlib";

export interface Image {
  w: number;
  h: number;
  /** RGBA */
  px: Uint8Array;
}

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

/** Taramasız (interlace yok) PNG'yi RGBA'ya açar; okunamayan ya da `maxSide`'dan büyük dosyada null. */
export function decodePng(b: Uint8Array, maxSide: number): Image | null {
  if (b.length < 33 || !SIGNATURE.every((x, i) => b[i] === x) || String.fromCharCode(...b.subarray(12, 16)) !== "IHDR") return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const w = v.getUint32(16);
  const h = v.getUint32(20);
  if (!w || !h || w > maxSide || h > maxSide) return null;
  const [depth, color, , , interlace] = b.subarray(24, 29);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color];
  if (!channels || interlace !== 0 || (depth !== 8 && !(color === 3 && [1, 2, 4].includes(depth)))) return null;

  let palette: Uint8Array = new Uint8Array();
  let alpha: Uint8Array = new Uint8Array();
  const data: Uint8Array[] = [];
  for (let at = 8; at + 12 <= b.length; ) {
    const len = v.getUint32(at);
    if (at + 12 + len > b.length) return null;
    const type = String.fromCharCode(...b.subarray(at + 4, at + 8));
    const body = b.subarray(at + 8, at + 8 + len);
    if (type === "PLTE") palette = body;
    else if (type === "tRNS") alpha = body;
    else if (type === "IDAT") data.push(body);
    else if (type === "IEND") break;
    at += 12 + len;
  }

  const stride = Math.ceil((w * channels * depth) / 8);
  const size = (stride + 1) * h;
  // Küçük dosyadan dev çıktı açılmasın.
  const raw = inflateSync(Buffer.concat(data), { maxOutputLength: size });
  if (raw.length !== size) return null;
  const px = new Uint8Array(stride * h);
  const bpp = Math.max(1, (channels * depth) >> 3);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) return null;
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const left = x >= bpp ? px[i - bpp] : 0;
      const up = y ? px[i - stride] : 0;
      const corner = y && x >= bpp ? px[i - stride - bpp] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [a, c, d] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        add = a <= c && a <= d ? left : c <= d ? up : corner;
      }
      px[i] = raw[y * (stride + 1) + 1 + x] + add;
    }
  }

  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (color === 3) {
        const bit = x * depth;
        const n = (px[y * stride + (bit >> 3)] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
        if (n * 3 + 2 >= palette.length) return null;
        out.set([palette[n * 3], palette[n * 3 + 1], palette[n * 3 + 2], alpha[n] ?? 255], o);
      } else {
        const i = y * stride + x * channels;
        const grey = channels < 3;
        out.set([px[i], px[grey ? i : i + 1], px[grey ? i : i + 2], channels === 2 ? px[i + 1] : channels === 4 ? px[i + 3] : 255], o);
      }
    }
  return { w, h, px: out };
}

function chunk(type: string, body: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, "latin1");
  out.set(body, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

/** RGB pikselleri PNG'ye yazar. */
export function encodePng(w: number, h: number, rgb: Uint8Array): Uint8Array {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from(SIGNATURE), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array())]);
}
