/**
 * Herkese açık profil: davetin hesaba bağlanması (`invite.attach`) ve profilde görünen dünyalar.
 * Davetler Redis'te ve süreli olduğu için liste de orada: `acctinv:<hesap>` = kod dizisi.
 */

import type { Kv } from "./account-api.js";
import { hashOwner, normalizeCode } from "./code.js";
import { TTL_SECONDS, inviteKey, type InviteRecord } from "./store.js";

/** Profilde en çok bu kadar dünya. */
export const MAX_LISTED = 12;

export const listedKey = (account: string) => `acctinv:${account}`;

export type AttachResult = "ok" | "bad_request" | "not_found" | "forbidden" | "too_many";

/**
 * Daveti hesaba bağlar ya da bağı çözer (`account` null). `owner` davetin sahiplik anahtarı: yalnız
 * daveti oluşturan uygulama bilir, böylece kimse başkasının davetine profil yapıştıramaz.
 */
export async function attachInvite(
  kv: Kv,
  account: string | null,
  rawCode: unknown,
  owner: unknown,
  listed: unknown,
): Promise<AttachResult> {
  const code = normalizeCode(typeof rawCode === "string" ? rawCode : null);
  if (!code || typeof owner !== "string" || !owner || typeof listed !== "boolean") return "bad_request";
  const record = await kv.get<InviteRecord>(inviteKey(code));
  if (!record) return "not_found";
  if ((await hashOwner(owner)) !== record.ownerHash) return "forbidden";

  // Önceki sahibin listesinden çıkar (hesap değiştiyse ya da çözüldüyse).
  if (record.account && (record.account !== account || !listed)) await unlist(kv, record.account, code);

  const next: InviteRecord = { ...record };
  if (account) {
    if (listed) {
      const codes = (await kv.get<string[]>(listedKey(account))) ?? [];
      if (!codes.includes(code)) {
        if (codes.length >= MAX_LISTED) return "too_many";
        await kv.set(listedKey(account), [...codes, code], { ex: TTL_SECONDS });
      }
    }
    next.account = account;
    next.listed = listed;
  } else {
    delete next.account;
    delete next.listed;
  }
  await kv.set(inviteKey(code), next, { ex: TTL_SECONDS });
  return "ok";
}

async function unlist(kv: Kv, account: string, code: string): Promise<void> {
  const codes = (await kv.get<string[]>(listedKey(account))) ?? [];
  if (!codes.includes(code)) return;
  const rest = codes.filter((c) => c !== code);
  if (rest.length) await kv.set(listedKey(account), rest, { ex: TTL_SECONDS });
  else await kv.del(listedKey(account));
}

/**
 * Profilde gösterilecek davet kodları. Süresi dolmuş, başka hesaba geçmiş ya da gizlenmiş kodlar
 * listeden atılır.
 */
export async function listedCodes(kv: Kv, account: string): Promise<string[]> {
  const codes = (await kv.get<string[]>(listedKey(account))) ?? [];
  if (!codes.length) return [];
  const records = await Promise.all(codes.map((c) => kv.get<InviteRecord>(inviteKey(c))));
  const keep = codes.filter((_, i) => records[i]?.account === account && records[i]?.listed === true);
  if (keep.length !== codes.length) {
    if (keep.length) await kv.set(listedKey(account), keep, { ex: TTL_SECONDS });
    else await kv.del(listedKey(account));
  }
  return keep;
}
