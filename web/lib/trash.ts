/**
 * Silinen hesaplar (`account_trash`): silmeden önce hesabın bütün satırları kopyalanır; 30 gün içinde
 * oyuncu aynı cihazdan ya da aynı girişle (Google, Discord, e-posta) kendisi geri getirebilir. Süre
 * bitince kopya, ad ve görünen ad boşaltılır; silme kaydı (hesap kimliği, ne zaman, nereden) kalır.
 *
 * Her deyim kendi başına bir işlem (Neon HTTP): kopya + silme tek deyimde, geri getirme tek deyimde.
 * Yabancı anahtarlar ve defter tetikleyicisi deyim sonunda çalıştığı için hesap ve bağlı satırları aynı
 * deyimde yazılabilir.
 */

import type { Db } from "./db.js";

export const TRASH_DAYS = 30;
export type DeleteVia = "app" | "web" | "merge";

/** Kopyalanan tablolar ve hesabın hangi sütunlarda geçtiği. */
const TABLES: [string, string[]][] = [
  ["accounts", ["id"]],
  ["avatars", ["account_id"]],
  ["devices", ["account_id"]],
  ["logins", ["account_id"]],
  ["handle_history", ["account_id"]],
  ["credit_ledger", ["account_id"]],
  ["emblem_progress", ["account_id"]],
  ["emblem_specials", ["account_id"]],
  ["emblem_hosted", ["host_id", "guest_id"]],
  ["friendships", ["a", "b"]],
  ["friend_requests", ["from_id", "to_id"]],
  ["play_days", ["account_id"]],
  ["play_partners", ["account_id", "partner_id"]],
];

const LIVE = `t.data is not null and t.restored_at is null and t.via <> 'merge' and t.deleted_at > now() - interval '${TRASH_DAYS} days'`;

/** Ad hâlâ geri getirilebilir bir hesabın mı (30 gün başkasına verilmez). */
export const HANDLE_IN_TRASH = (param: string) => `exists (select 1 from account_trash t where t.handle = ${param} and ${LIVE})`;

/** Süresi geçen kopyalar boşaltılır; kayıt kalır. */
export async function purgeTrash(d: Db): Promise<void> {
  await d.query(
    `update account_trash set data = null, logins = null, handle = '', display_name = '', purged_at = now()
     where data is not null and (restored_at is not null or deleted_at < now() - interval '${TRASH_DAYS} days')`,
  );
}

/** Hesap kopyalanıp silinir (bağlı her şey cascade). */
export async function trashAccount(d: Db, id: string, via: DeleteVia, device: string | null = null): Promise<void> {
  const parts = TABLES.map(
    ([table, cols]) =>
      `'${table}', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from ${table} x where ${cols.map((c) => `x.${c} = $1::uuid`).join(" or ")})`,
  );
  await d.query(
    `with snap as (
       select a.id, a.handle, a.display_name, jsonb_build_object(${parts.join(", ")}) as data,
         (select coalesce(jsonb_agg(jsonb_build_object('kind', l.kind, 'subject', l.subject)), '[]'::jsonb) from logins l where l.account_id = a.id) as logins,
         (select coalesce(array_agg(v.key), '{}') from devices v where v.account_id = a.id) as keys
       from accounts a where a.id = $1::uuid
     ),
     ins as (
       insert into account_trash (account_id, handle, display_name, via, device, data, logins, device_keys)
       select id, handle, display_name, $2, $3, data, logins, keys from snap returning id
     )
     delete from accounts where id = $1::uuid and (select count(*) from ins) >= 0`,
    [id, via, device],
  );
  await purgeTrash(d);
}

export interface Restorable {
  trashId: number;
  handle: string;
  displayName: string;
  /** saniye */
  deletedAt: number;
}

const RESTORABLE_COLS = `t.id::int as "trashId", t.handle, t.display_name as "displayName", extract(epoch from t.deleted_at)::float8 as "deletedAt"`;

async function first(d: Db, where: string, params: unknown[]): Promise<Restorable | null> {
  const rows = await d.query<Restorable>(
    `select ${RESTORABLE_COLS} from account_trash t where ${LIVE} and ${where}
       and not exists (select 1 from accounts a where a.id = t.account_id)
     order by t.deleted_at desc limit 1`,
    params,
  );
  return rows[0] ? { ...rows[0], deletedAt: Math.floor(rows[0].deletedAt) } : null;
}

/** Bu cihazın silinmiş, geri getirilebilir hesabı. */
export const restorableByDevice = (d: Db, device: string) => first(d, `$1 = any(t.device_keys)`, [device]);

/** Bu girişin (Google, Discord, e-posta) silinmiş, geri getirilebilir hesabı. */
export const restorableByLogin = (d: Db, kind: string, subject: string) =>
  first(d, `t.logins @> $1::jsonb`, [JSON.stringify([{ kind, subject }])]);

/**
 * Hesap geri gelir: kimliği, adı (bu arada başkası aldıysa `ad_2` gibi), kupaları, CC'si, arkadaşları,
 * girişleri ve cihazları. Karşı tarafı artık olmayan arkadaşlık, istek ve ortak satırları atlanır; bu
 * arada başka hesaba geçmiş giriş ya da cihaz atlanır. Bakiye defterden yeniden kurulur.
 */
export async function restoreAccount(d: Db, trashId: number): Promise<{ accountId: string; handle: string } | null> {
  const rows = await d.query<{ account_id: string; handle: string }>(
    `select t.account_id, t.handle from account_trash t where t.id = $1 and ${LIVE}
       and not exists (select 1 from accounts a where a.id = t.account_id)`,
    [trashId],
  );
  const row = rows[0];
  if (!row) return null;
  const handle = await freeHandle(d, row.handle);
  const me = "(select account_id from t)";
  const other = (c: string) => `(r.${c} = ${me} or exists (select 1 from accounts o where o.id = r.${c}))`;
  const rec = (table: string) => `jsonb_populate_recordset(null::${table}, (select data->'${table}' from t)) r`;
  const plain = (table: string, order = "") => `insert into ${table} select r.* from ${rec(table)} ${order} on conflict do nothing returning 1`;
  const pair = (table: string, a: string, b: string) =>
    `insert into ${table} select r.* from ${rec(table)} where ${other(a)} and ${other(b)} on conflict do nothing returning 1`;
  const steps: Record<string, string> = {
    acc: `insert into accounts select r.* from jsonb_populate_recordset(null::accounts,
            (select jsonb_agg(x || jsonb_build_object('credits', 0, 'handle', $2::text)) from t, jsonb_array_elements(t.data->'accounts') x)) r returning 1`,
    av: plain("avatars"),
    dev: plain("devices"),
    lg: plain("logins"),
    hh: plain("handle_history"),
    // Sırayla: her satır bakiyeyi tetikleyiciyle değiştirir, bakiye hiçbir anda eksiye düşemez.
    cl: plain("credit_ledger", "order by r.id"),
    ep: plain("emblem_progress"),
    es: plain("emblem_specials"),
    eh: pair("emblem_hosted", "host_id", "guest_id"),
    fs: pair("friendships", "a", "b"),
    fr: pair("friend_requests", "from_id", "to_id"),
    pd: plain("play_days"),
    pp: pair("play_partners", "account_id", "partner_id"),
  };
  await d.query(
    `with t as (select account_id, data from account_trash where id = $1),
     ${Object.entries(steps)
       .map(([k, q]) => `${k} as (${q})`)
       .join(",\n     ")}
     update account_trash set restored_at = now() where id = $1
       and ${Object.keys(steps)
         .map((k) => `(select count(*) from ${k}) >= 0`)
         .join(" and ")}`,
    [trashId, handle],
  );
  await purgeTrash(d);
  return { accountId: row.account_id, handle };
}

/** Ad hesaplarda ya da başkasının bırakılmış adlarında yoksa kendisi, varsa `ad_2`, `ad_3`… */
async function freeHandle(d: Db, handle: string): Promise<string> {
  for (let n = 1; n < 100; n++) {
    const h = n === 1 ? handle : `${handle.slice(0, 17)}_${n}`;
    const taken = await d.query(
      `select 1 from accounts where handle = $1 union all select 1 from handle_history where handle = $1 and until > now()`,
      [h],
    );
    if (!taken.length) return h;
  }
  return `${handle.slice(0, 12)}_${Date.now() % 100000}`;
}
