/**
 * Discord sunucusu ile Cubby hesabı arasındaki bağ. Bağ yalnız `/discord` sayfasında kurulur
 * (`logins.shared_at`); siteye Discord ile girmiş olmak bota yetmez. Discord belirteci saklanmaz: rol
 * koşulu bağlanırken bir kez yazılır.
 */

import type { Kv } from "./account-api.js";
import { accountById, type Account } from "./accounts.js";
import { creditState, reconcile, type CreditState } from "./credits.js";
import type { Db } from "./db.js";
import { APP_ID } from "./discord-ui.js";
import { emblemState } from "./emblems-api.js";
import { loadPreview, type InvitePreview } from "./preview.js";
import { listedCodes } from "./profile.js";
import { loadProfile, type ProfileData } from "./profile-cache.js";

/** Bu Discord kullanıcısının sunucuda kullanmayı seçtiği Cubby hesabı. */
export async function linkedAccount(d: Db, discordId: string): Promise<Account | null> {
  const rows = await d.query<{ id: string }>(
    `select account_id as id from logins where kind = 'discord' and subject = $1 and shared_at is not null`,
    [discordId],
  );
  return rows[0] ? accountById(d, rows[0].id) : null;
}

/** Hesabın sunucuya bağlı Discord'unun adı; bağlı değilse null. */
export async function linkedDiscord(d: Db, accountId: string): Promise<string | null> {
  const rows = await d.query<{ label: string }>(
    `select coalesce(label, subject) as label from logins
     where account_id = $1::uuid and kind = 'discord' and shared_at is not null order by shared_at desc limit 1`,
    [accountId],
  );
  return rows[0]?.label ?? null;
}

/** Bağı kurar; hesabın sunucuda tek Discord'u olur (yenisi eskisinin yerine geçer). */
export async function shareDiscord(d: Db, accountId: string, discordId: string): Promise<void> {
  await d.query(
    `update logins set shared_at = case when subject = $2 then now() end where account_id = $1::uuid and kind = 'discord'`,
    [accountId, discordId],
  );
}

export async function unshareDiscord(d: Db, accountId: string): Promise<void> {
  await d.query(`update logins set shared_at = null where account_id = $1::uuid and kind = 'discord'`, [accountId]);
}

/** "Cubby oyuncusu" rolünün koşulu: bu Discord hesabı Cubby'ye bağlı. */
export async function pushRole(accessToken: string, handle: string, http: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await http(`https://discord.com/api/v10/users/@me/applications/${APP_ID}/role-connection`, {
      method: "PUT",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ platform_name: "Cubby", platform_username: `@${handle}`, metadata: { linked: "1" } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error(`discord role: ${res.status}`);
    return res.ok;
  } catch {
    console.error("discord role: network");
    return false;
  }
}

export interface ListedWorld {
  code: string;
  preview: InvitePreview;
}

/** Botun hesap komutlarının okuduğu veriler (testte sahtesi verilir). */
export interface AccountData {
  linked: (discordId: string) => Promise<Account | null>;
  profile: (handle: string, own: boolean) => Promise<ProfileData | "limited">;
  worlds: (account: Account) => Promise<ListedWorld[]>;
  credits: (account: Account) => Promise<CreditState>;
}

export function accountData(d: Db, kv: Kv): AccountData {
  return {
    linked: (id) => linkedAccount(d, id),
    // Sınır komutun başında sayıldı.
    profile: (handle, own) => loadProfile({ db: d, kv, allow: async () => true }, handle, own),
    worlds: async (a) => {
      const codes = await listedCodes(kv, a.id);
      const found = await Promise.all(codes.map((code) => loadPreview(code, { profile: false })));
      return codes.flatMap((code, i) => (found[i] ? [{ code, preview: found[i] }] : []));
    },
    credits: async (a) => {
      const now = Date.now();
      const emblems = await emblemState(d, a.id);
      await reconcile(d, a.id, emblems, now);
      return creditState(d, a.id, emblems, now);
    },
  };
}
