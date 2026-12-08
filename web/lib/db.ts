/**
 * Postgres (Neon, Vercel Marketplace): hesaplar. Redis kısa ömürlü işlerde kalır (davet, kira, nonce,
 * eşleme kodu). Sorgular `$1` yer tutuculu düz metin; her deyim kendi başına bir işlem olduğu için
 * birlikte olması gereken değişiklikler tek deyimde (CTE) yapılır.
 */

import { neon } from "@neondatabase/serverless";

export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}

let client: Db | null = null;

/** Vercel Marketplace › Neon `DATABASE_URL` verir. */
export function db(): Db {
  if (client) return client;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Database is not configured");
  const sql = neon(url);
  client = { query: async <T>(text: string, params: unknown[] = []) => (await sql.query(text, params)) as T[] };
  return client;
}

/** Testlerde başka bir bağlantı (PGlite). */
export function setDb(d: Db | null) {
  client = d;
}

/** Postgres benzersizlik ihlali (aynı ad, aynı cihaz). */
export const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === "23505";

/** Kısıtlamanın adı (hangi alan çakıştı). */
export const constraintOf = (e: unknown) => (e as { constraint?: string } | null)?.constraint ?? "";
