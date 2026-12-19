/**
 * Cubby hesabı: profil ve cihazlar. Uygulama cihaz anahtarıyla imzalı konuşur (`api/account.ts`);
 * web girişi (Aşama 2) aynı hesaba eklenen bir yöntem. Birlikte olması gereken değişiklikler tek deyimde.
 */

import type { Equipped } from "./cosmetics-data.js";
import { cleanEquipped } from "./cosmetics.js";
import { constraintOf, isUniqueViolation, type Db } from "./db.js";
import { HANDLE_IN_TRASH, trashAccount, type DeleteVia } from "./trash.js";

/** Hesap başına en çok cihaz. */
export const MAX_DEVICES = 10;
/** Bırakılan ad bu kadar gün eski sahibinde kalır (yönlendirilir, başkası alamaz). */
export const HANDLE_HOLD_DAYS = 30;

export interface Account {
  id: string;
  handle: string;
  displayName: string;
  avatar: string;
  avatarVersion: number;
  profilePublic: boolean;
  /** Unix saniye. */
  createdAt: number;
  /** Web girişi var mı ("Hesaba çevir" yalnız yoksa görünür). */
  hasLogin: boolean;
  /** Seçilen kapak: profilde gösterilen bir dünyanın kısa kodu; null ise otomatik. */
  profileCover: string | null;
  /** Giyilen kozmetikler (çerçeve, isim rengi, unvan). */
  equipped: Equipped;
}

export interface Device {
  key: string;
  label: string;
  addedAt: number;
  lastSeen: number;
}

const ACCOUNT_COLS = `a.id, a.handle, a.display_name as "displayName", a.avatar, a.avatar_version as "avatarVersion",
  a.profile_public as "profilePublic", a.profile_cover as "profileCover", extract(epoch from a.created_at)::float8 as "createdAt",
  exists (select 1 from logins l where l.account_id = a.id) as "hasLogin", a.equipped`;

const DEVICE_COLS = `key, label, extract(epoch from added_at)::float8 as "addedAt",
  extract(epoch from last_seen)::float8 as "lastSeen"`;

const tidy = (a: Account): Account => ({ ...a, createdAt: Math.floor(a.createdAt), equipped: cleanEquipped(a.equipped) });
const tidyDevice = (d: Device): Device => ({ ...d, addedAt: Math.floor(d.addedAt), lastSeen: Math.floor(d.lastSeen) });

/** Adı başkası tutuyor mu (hesap ya da bırakılmış ad). `self`: kendi eski adını geri alabilir. */
const HANDLE_FREE = (param: string, self: string) =>
  `not exists (select 1 from handle_history h where h.handle = ${param} and h.until > now() and h.account_id is distinct from ${self})
   and not ${HANDLE_IN_TRASH(param)}`;

export async function accountById(d: Db, id: string): Promise<Account | null> {
  const rows = await d.query<Account>(`select ${ACCOUNT_COLS} from accounts a where a.id = $1`, [id]);
  return rows[0] ? tidy(rows[0]) : null;
}

/**
 * Adla hesap. Ad bırakılmışsa (yakında değiştirildiyse) `moved` yeni ad: eski bağlantılar oraya gider.
 */
export async function accountByHandle(d: Db, handle: string): Promise<{ account: Account } | { moved: string } | null> {
  const rows = await d.query<Account>(`select ${ACCOUNT_COLS} from accounts a where a.handle = $1`, [handle]);
  if (rows[0]) return { account: tidy(rows[0]) };
  const old = await d.query<{ handle: string }>(
    `select a.handle from handle_history h join accounts a on a.id = h.account_id where h.handle = $1 and h.until > now()`,
    [handle],
  );
  return old[0] ? { moved: old[0].handle } : null;
}

/** Cihazın hesabı; varsa son görülme tazelenir. */
export async function accountByDevice(d: Db, device: string): Promise<Account | null> {
  const rows = await d.query<Account>(
    `with dev as (update devices set last_seen = now() where key = $1 returning account_id)
     select ${ACCOUNT_COLS} from accounts a join dev on dev.account_id = a.id`,
    [device],
  );
  return rows[0] ? tidy(rows[0]) : null;
}

export async function handleAvailable(d: Db, handle: string, self: string | null = null): Promise<boolean> {
  const rows = await d.query<{ free: boolean }>(
    `select not exists (select 1 from accounts where handle = $1 and id is distinct from $2::uuid)
       and ${HANDLE_FREE("$1", "$2::uuid")} as free`,
    [handle, self],
  );
  return rows[0]?.free ?? false;
}

export type CreateError = "handle_taken" | "device_has_account";

/** Hesap bu cihazla açılır. */
export async function createAccount(
  d: Db,
  v: { device: string; label: string; handle: string; displayName: string; avatar: string },
): Promise<Account | CreateError> {
  try {
    const rows = await d.query<{ id: string }>(
      `with a as (
         insert into accounts (handle, display_name, avatar)
         select $1, $2, $3 where ${HANDLE_FREE("$1", "null::uuid")}
         returning id
       )
       insert into devices (key, account_id, label) select $4, id, $5 from a returning account_id as id`,
      [v.handle, v.displayName, v.avatar === "skin" ? "preset:0" : v.avatar, v.device, v.label],
    );
    if (!rows[0]) return "handle_taken";
    return (await accountById(d, rows[0].id))!;
  } catch (e) {
    if (isUniqueViolation(e)) return constraintOf(e).startsWith("devices") ? "device_has_account" : "handle_taken";
    throw e;
  }
}

/** Profil değişikliği; yeni ad alınınca eski ad `HANDLE_HOLD_DAYS` gün tutulur. */
export async function updateProfile(
  d: Db,
  id: string,
  v: { handle?: string; displayName?: string; avatar?: string; profilePublic?: boolean; profileCover?: string | null },
): Promise<Account | "handle_taken" | "no_skin" | null> {
  if (v.avatar === "skin") {
    const has = await d.query(`select 1 from avatars where account_id = $1`, [id]);
    if (!has.length) return "no_skin";
  }
  if (v.handle !== undefined) {
    try {
      const rows = await d.query<{ id: string }>(
        `with old as (select handle from accounts where id = $1),
         upd as (
           update accounts set handle = $2 where id = $1 and ${HANDLE_FREE("$2", "$1::uuid")} returning id
         ),
         keep as (
           insert into handle_history (handle, account_id, until)
           select old.handle, $1, now() + make_interval(days => $3) from old, upd where old.handle <> $2
           on conflict (handle) do update set account_id = excluded.account_id, until = excluded.until
         ),
         back as (delete from handle_history where handle = $2 and account_id = $1 and exists (select 1 from upd))
         select id from upd`,
        [id, v.handle, HANDLE_HOLD_DAYS],
      );
      if (!rows[0]) return (await accountById(d, id)) ? "handle_taken" : null;
    } catch (e) {
      if (isUniqueViolation(e)) return "handle_taken";
      throw e;
    }
  }
  await d.query(
    `update accounts set
       display_name = coalesce($2, display_name),
       avatar = coalesce($3, avatar),
       avatar_version = avatar_version + (case when $3::text is not null and $3 <> avatar then 1 else 0 end),
       profile_public = coalesce($4, profile_public),
       profile_cover = case when $5::boolean then $6 else profile_cover end
     where id = $1`,
    [id, v.displayName ?? null, v.avatar ?? null, v.profilePublic ?? null, v.profileCover !== undefined, v.profileCover ?? null],
  );
  return accountById(d, id);
}

/** Yüklenen ya da premium addan kopyalanan skin; avatar `skin` olur. */
export async function setSkin(d: Db, id: string, pngBase64: string, source: "upload" | "mojang"): Promise<Account | null> {
  await d.query(
    `with s as (
       insert into avatars (account_id, png, source) values ($1, $2, $3)
       on conflict (account_id) do update set png = excluded.png, source = excluded.source
     )
     update accounts set avatar = 'skin', avatar_version = avatar_version + 1 where id = $1`,
    [id, pngBase64, source],
  );
  return accountById(d, id);
}

export async function skinOf(d: Db, id: string): Promise<string | null> {
  const rows = await d.query<{ png: string }>(`select png from avatars where account_id = $1`, [id]);
  return rows[0]?.png ?? null;
}

export async function listDevices(d: Db, id: string): Promise<Device[]> {
  const rows = await d.query<Device>(`select ${DEVICE_COLS} from devices where account_id = $1 order by added_at`, [id]);
  return rows.map(tidyDevice);
}

/** Eşlemede onaylanan yeni cihaz. */
export async function addDevice(
  d: Db,
  id: string,
  device: string,
  label: string,
): Promise<"ok" | "device_has_account" | "too_many"> {
  try {
    const rows = await d.query(
      `insert into devices (key, account_id, label)
       select $2, $1, $3 where (select count(*) from devices where account_id = $1) < $4
       returning key`,
      [id, device, label, MAX_DEVICES],
    );
    return rows.length ? "ok" : "too_many";
  } catch (e) {
    if (isUniqueViolation(e)) return "device_has_account";
    throw e;
  }
}

/**
 * Cihazı hesaptan çıkarır. Hesabın son cihazı ve web girişi yoksa reddedilir: hesaba bir daha
 * ulaşılamazdı (onun yerine hesap silinir).
 */
export async function removeDevice(d: Db, id: string, device: string): Promise<"ok" | "not_found" | "last_device"> {
  const rows = await d.query<{ removed: boolean; exists: boolean }>(
    `with target as (select key from devices where key = $2 and account_id = $1),
     ok as (
       select (select count(*) from devices where account_id = $1) > 1
           or exists (select 1 from logins where account_id = $1) as allowed
     ),
     del as (delete from devices where key in (select key from target) and (select allowed from ok) returning key)
     select exists (select 1 from del) as removed, exists (select 1 from target) as exists`,
    [id, device],
  );
  const r = rows[0];
  if (!r?.exists) return "not_found";
  return r.removed ? "ok" : "last_device";
}

export async function renameDevice(d: Db, id: string, device: string, label: string): Promise<boolean> {
  const rows = await d.query(`update devices set label = $3 where key = $2 and account_id = $1 returning key`, [id, device, label]);
  return rows.length > 0;
}

/**
 * Hesap ve bağlı her şey silinir (cihazlar, avatar, giriş yöntemleri, tutulan adlar); önce kopyası
 * 30 gün geri getirilebilsin diye `account_trash`'e alınır (`trash.ts`).
 */
export async function deleteAccount(d: Db, id: string, via: DeleteVia, device: string | null = null): Promise<void> {
  await trashAccount(d, id, via, device);
}
