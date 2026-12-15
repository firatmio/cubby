/** Upstash Redis: davet kayıtları ve IP başına hız sınırları. */

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import type { Invite } from "./invite.js";

/** Kullanılmayan davet bu kadar sonra silinir; host dünyayı açınca ya da daveti görünce tazelenir. */
export const TTL_SECONDS = 60 * 24 * 60 * 60;

export interface InviteRecord {
  /** Uygulamanın uzun davet kodu. */
  invite: string;
  ownerHash: string;
  name: string;
  loader: Invite["loader"];
  mc: string;
  loaderVersion: string | null;
  createdAt: number;
  /** Davet edenin oyundaki adı (uygulama `meta` ile gönderir). */
  host?: string | null;
  /** Kapak sürümü; kapak `cover:<code>`'da. */
  coverVersion?: number | null;
  /** Oyuncuda gereken mod sayısı. */
  mods?: number;
  /** Davet edenin Cubby hesabı (`invite.attach`); profil açıksa sayfada görünür. */
  account?: string;
  /** Dünya sahibinin profilinde listelensin mi. */
  listed?: boolean;
}

let client: Redis | null = null;

/** Vercel Marketplace (`KV_*`) ya da doğrudan Upstash (`UPSTASH_*`) değişkenleri. */
export function redis(): Redis {
  if (client) return client;
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Redis is not configured");
  client = new Redis({ url, token });
  return client;
}

export const inviteKey = (code: string) => `inv:${code}`;

export type Window = `${number} ${"s" | "m" | "h" | "d"}`;
const limiters = new Map<string, Ratelimit>();

function limiter(name: string, tokens: number, window: Window): Ratelimit {
  const key = `${name}:${tokens}:${window}`;
  let l = limiters.get(key);
  if (!l) {
    // Bellek içi engel önbelleği kapalı: sınır Redis'te tek yerde; sayaç silinince engel de kalkar.
    l = new Ratelimit({ redis: redis(), limiter: Ratelimit.slidingWindow(tokens, window), prefix: `rl:${name}`, ephemeralCache: false });
    limiters.set(key, l);
  }
  return l;
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/** Sınırlardan biri aşıldıysa false. */
export async function allowed(req: Request, name: string, rules: [number, Window][]): Promise<boolean> {
  const ip = clientIp(req);
  for (const [tokens, window] of rules) {
    const { success } = await limiter(name, tokens, window).limit(ip);
    if (!success) return false;
  }
  return true;
}

/** Kod bakışı (API ve sayfa ortak): tahmin denemesini anlamsız kılan sınır. */
export const LOOKUP_RULES: [number, Window][] = [
  [30, "1 m"],
  [300, "1 d"],
];
/** Profil sayfası: adlar gizli değil, yalnız toplu taramayı yavaşlatır; önbellek kaçınca sayılır. */
export const PROFILE_RULES: [number, Window][] = [
  [120, "1 m"],
  [3000, "1 d"],
];
/** "İnternete aç" denemesi: dünya açılırken ve "yeniden dene"de birkaç kez. */
export const PROBE_RULES: [number, Window][] = [
  [10, "1 m"],
  [60, "1 h"],
];
export const CREATE_RULES: [number, Window][] = [[20, "1 h"]];
export const WRITE_RULES: [number, Window][] = [[60, "1 h"]];
/** Canlı durum: açık her dünya birkaç dakikada bir tazeler; ayrı ve daha geniş kova. */
export const STATUS_RULES: [number, Window][] = [[600, "1 h"]];
/** Ortak dünyanın imzalı istekleri: açık olan cihaz kirayı dakikada bir tazeler. */
export const SHARED_RULES: [number, Window][] = [[600, "1 h"]];

/** Hesap işlemleri (uygulama açılışında birkaç istek; ad denetimi yazarken). */
export const ACCOUNT_RULES: [number, Window][] = [
  [60, "1 m"],
  [600, "1 h"],
];

export const sharedKey = (code: string) => `shared:${code}`;
export const nonceKey = (code: string, nonce: string) => `nonce:${code}:${nonce}`;

/**
 * Kayıt başına kısa kilit: oku → değiştir → yaz arası başka istek araya girmesin (ör. iki arkadaş
 * aynı anda "Sen aç"). Kilit alınamazsa null.
 */
export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
  const lock = `lock:${key}`;
  const id = crypto.randomUUID();
  for (let i = 0; i < 5; i++) {
    if (await redis().set(lock, id, { nx: true, px: 3000 })) {
      try {
        return await fn();
      } finally {
        if ((await redis().get<string>(lock)) === id) await redis().del(lock);
      }
    }
    await new Promise((r) => setTimeout(r, 120 * (i + 1)));
  }
  return null;
}

/** Arkadaşlık isteği ve dünya daveti: hesap başına. */
export const FRIEND_RULES: [number, Window][] = [
  [10, "1 m"],
  [30, "1 d"],
];

/** Webdeki hesap formları (IP başına). */
export const WEB_RULES: [number, Window][] = [
  [30, "1 m"],
  [300, "1 h"],
];
/** Giriş kodu gönderme: IP başına ve e-posta başına. */
export const EMAIL_IP_RULES: [number, Window][] = [[10, "1 h"]];
export const EMAIL_RULES: [number, Window][] = [
  [3, "10 m"],
  [20, "1 d"],
];
/** Parola denemesi, e-posta başına. */
export const PASSWORD_RULES: [number, Window][] = [
  [10, "1 h"],
  [30, "1 d"],
];

/** IP yerine verilen bir anahtar (ör. e-postanın özeti) başına sınır. */
export async function allowedKey(name: string, key: string, rules: [number, Window][]): Promise<boolean> {
  for (const [tokens, window] of rules) {
    const { success } = await limiter(name, tokens, window).limit(key);
    if (!success) return false;
  }
  return true;
}
