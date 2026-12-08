/**
 * E-postayla giriş kodu: 6 hane, 10 dakika, en çok 5 deneme. Redis'te kodun kendisi değil, e-postayla
 * birlikte özeti durur. Yeni kod istenince eskisi geçersiz olur.
 */

import type { Kv } from "./account-api.js";

export const CODE_TTL_SECONDS = 10 * 60;
export const MAX_TRIES = 5;

interface Pending {
  hash: string;
  tries: number;
  /** Unix saniye. */
  until: number;
}

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const key = async (email: string) => `ecode:${await sha256Hex(email)}`;

/** Sapmasız 6 haneli kod. */
export function newEmailCode(): string {
  const limit = 4_294_000_000; // 10^6'nın katı, 2^32'nin altında
  for (;;) {
    const [n] = crypto.getRandomValues(new Uint32Array(1));
    if (n < limit) return String(n % 1_000_000).padStart(6, "0");
  }
}

/** E-posta adresi: kaba bir biçim denetimi, küçük harf. Uygun değilse null. */
export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@"<>()[\]\\,;:]+@[^\s@"<>()[\]\\,;:]+\.[a-z]{2,}$/.test(e)) return null;
  return e;
}

export async function issueEmailCode(kv: Kv, email: string, now: number, code = newEmailCode()): Promise<string> {
  const v: Pending = { hash: await sha256Hex(`${email}:${code}`), tries: 0, until: now + CODE_TTL_SECONDS };
  await kv.set(await key(email), v, { ex: CODE_TTL_SECONDS });
  return code;
}

export type CodeCheck = "ok" | "wrong" | "expired" | "too_many";

export async function checkEmailCode(kv: Kv, email: string, code: string, now: number): Promise<CodeCheck> {
  const k = await key(email);
  const v = await kv.get<Pending>(k);
  if (!v || v.until <= now) return "expired";
  if (v.tries >= MAX_TRIES) return "too_many";
  const clean = code.replace(/\D/g, "");
  if (clean.length === 6 && (await sha256Hex(`${email}:${clean}`)) === v.hash) {
    await kv.del(k);
    return "ok";
  }
  const tries = v.tries + 1;
  if (tries >= MAX_TRIES) {
    await kv.del(k);
    return "too_many";
  }
  await kv.set(k, { ...v, tries }, { ex: Math.max(1, v.until - now) });
  return "wrong";
}
