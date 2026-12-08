/**
 * Parola özeti: scrypt (node:crypto). Biçim `scrypt$N$r$p$tuz$özet` (base64), ayarlar ileride
 * değişirse eski özetler yine doğrulanır.
 */

import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 256;

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 32;

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((ok, fail) =>
    scryptCb(password.normalize("NFKC"), salt, KEYLEN, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (e, key) => (e ? fail(e) : ok(key))),
  );
}

/** Uzunluk kuralı; uygunsa null. */
export function passwordProblem(password: unknown): "too_short" | "too_long" | "bad_request" | null {
  if (typeof password !== "string") return "bad_request";
  if ([...password].length < MIN_PASSWORD) return "too_short";
  if (password.length > MAX_PASSWORD) return "too_long";
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64");
  const got = await scrypt(password, Buffer.from(salt, "base64"), Number(n), Number(r), Number(p));
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Hesabı olmayan e-postada da aynı süre harcansın (hangi e-postanın kayıtlı olduğu sızmasın). */
let dummy: Promise<string> | null = null;
export async function burnPasswordTime(password: string): Promise<void> {
  dummy ??= hashPassword("cubby-dummy-password");
  await verifyPassword(password, await dummy);
}
