/**
 * Web giriş yöntemleri (`logins`) ve web oturumları (`sessions`). Hesabın kendisi `accounts.ts`'te.
 *
 * - `email`: subject e-posta (küçük harf), kodla doğrulanır.
 * - `password`: subject hesabın kimliği; yalnız e-postası olan hesapta (girişte e-posta + parola).
 * - `discord`, `google`: subject sağlayıcının kullanıcı kimliği.
 */

import { accountById, type Account } from "./accounts.js";
import { constraintOf, isUniqueViolation, type Db } from "./db.js";
import { HANDLE_IN_TRASH, trashAccount } from "./trash.js";

export type LoginKind = "email" | "password" | "discord" | "google";
/** Kimliği kendi başına kanıtlayan yöntemler (parola e-postaya bağlı). */
export type IdentityKind = Exclude<LoginKind, "password">;

export interface Login {
  id: number;
  kind: LoginKind;
  /** E-posta ya da sağlayıcıdaki ad/kimlik; parolada boş. */
  label: string;
  createdAt: number;
  /** Discord: sunucudaki bot bu hesabı kullanabilir (`/discord`). */
  shared: boolean;
}

/** Oturum 30 gün sürer. */
export const SESSION_DAYS = 30;
/** Hassas işlemler (cihaz/yöntem kaldırma, hesap silme) girişten sonra bu kadar dakika serbest. */
export const FRESH_MINUTES = 10;

export async function accountByLogin(d: Db, kind: IdentityKind, subject: string): Promise<Account | null> {
  const rows = await d.query<{ id: string }>(`select account_id as id from logins where kind = $1 and subject = $2`, [kind, subject]);
  return rows[0] ? accountById(d, rows[0].id) : null;
}

export async function loginsOf(d: Db, accountId: string): Promise<Login[]> {
  const rows = await d.query<Login & { createdAt: number }>(
    `select id::int as id, kind, case when kind = 'password' then '' else coalesce(label, subject) end as label, shared_at is not null as shared,
       extract(epoch from created_at)::float8 as "createdAt"
     from logins where account_id = $1 order by created_at`,
    [accountId],
  );
  return rows.map((r) => ({ ...r, id: Number(r.id), createdAt: Math.floor(r.createdAt) }));
}

/**
 * Hesaba yöntem ekler. `label`: Discord/Google'da gösterilecek ad (subject kimlik numarası olduğu için).
 * Aynı yöntem başka hesaptaysa `login_taken`.
 */
export async function addLogin(
  d: Db,
  accountId: string,
  kind: IdentityKind,
  subject: string,
  label: string | null = null,
): Promise<"ok" | "login_taken"> {
  try {
    const rows = await d.query<{ account_id: string }>(
      `insert into logins (account_id, kind, subject, label, verified_at) values ($1, $2, $3, $4, now())
       on conflict (kind, subject) do update set label = coalesce(excluded.label, logins.label)
         where logins.account_id = excluded.account_id
       returning account_id`,
      [accountId, kind, subject, label],
    );
    return rows.length ? "ok" : "login_taken";
  } catch (e) {
    if (isUniqueViolation(e)) return "login_taken";
    throw e;
  }
}

/** Parola koyar ya da değiştirir; hesapta e-posta yoksa `no_email`. */
export async function setPassword(d: Db, accountId: string, hash: string): Promise<"ok" | "no_email"> {
  const rows = await d.query(
    `insert into logins (account_id, kind, subject, secret, verified_at)
     select $1::uuid, 'password', $1::text, $2, now()
     where exists (select 1 from logins where account_id = $1::uuid and kind = 'email')
     on conflict (kind, subject) do update set secret = excluded.secret
     returning id`,
    [accountId, hash],
  );
  return rows.length ? "ok" : "no_email";
}

/** E-posta + parola girişi için: o e-postanın hesabı ve parola özeti. */
export async function passwordFor(d: Db, email: string): Promise<{ accountId: string; hash: string } | null> {
  const rows = await d.query<{ accountId: string; hash: string }>(
    `select e.account_id as "accountId", p.secret as hash
     from logins e join logins p on p.account_id = e.account_id and p.kind = 'password'
     where e.kind = 'email' and e.subject = $1`,
    [email],
  );
  return rows[0] ?? null;
}

/**
 * Yöntemi kaldırır. Hesaba başka bir yol kalmalı: bir cihaz ya da kimlik kanıtlayan başka bir yöntem.
 * E-posta kalkınca parola da kalkar (parola girişi e-postayla yapılır).
 */
export async function removeLogin(d: Db, accountId: string, loginId: number): Promise<"ok" | "not_found" | "last_method"> {
  const rows = await d.query<{ found: boolean; removed: boolean }>(
    `with target as (select id, kind from logins where id = $2 and account_id = $1),
     ok as (
       select (select kind from target) = 'password'
         or exists (select 1 from devices where account_id = $1)
         or exists (select 1 from logins where account_id = $1 and kind <> 'password' and id <> $2) as allowed
     ),
     del as (
       delete from logins where account_id = $1 and (select allowed from ok)
         and (id in (select id from target) or (kind = 'password' and (select kind from target) = 'email'))
       returning id
     )
     select exists (select 1 from target) as found, exists (select 1 from del) as removed`,
    [accountId, loginId],
  );
  const r = rows[0];
  if (!r?.found) return "not_found";
  return r.removed ? "ok" : "last_method";
}

export type WebCreateError = "handle_taken" | "login_taken";

/** Webden kaydolma: hesap, kanıtlanmış yöntemle birlikte açılır (cihazı sonra bağlanır). */
export async function createWebAccount(
  d: Db,
  v: { handle: string; displayName: string; avatar: string; kind: IdentityKind; subject: string; label: string | null },
): Promise<Account | WebCreateError> {
  try {
    const rows = await d.query<{ id: string }>(
      `with a as (
         insert into accounts (handle, display_name, avatar)
         select $1, $2, $3
         where not exists (select 1 from handle_history h where h.handle = $1 and h.until > now())
           and not ${HANDLE_IN_TRASH("$1")}
         returning id
       )
       insert into logins (account_id, kind, subject, label, verified_at)
       select id, $4, $5, $6, now() from a returning account_id as id`,
      [v.handle, v.displayName, v.avatar, v.kind, v.subject, v.label],
    );
    if (!rows[0]) return "handle_taken";
    return (await accountById(d, rows[0].id))!;
  } catch (e) {
    if (isUniqueViolation(e)) return constraintOf(e).startsWith("logins") ? "login_taken" : "handle_taken";
    throw e;
  }
}

/**
 * İki hesap birleşir: `drop`'un cihazları ve giriş yöntemleri `keep`'e geçer, `drop` silinir. Bağlama
 * sırasında hem cihazda bir profil hem webde ayrı bir hesap varsa oyuncu hangisinin kalacağını seçer.
 * İkisinde de parola varsa `keep`'inki kalır.
 */
export async function mergeAccounts(d: Db, keep: string, drop: string): Promise<Account | null> {
  if (keep === drop) return accountById(d, keep);
  await d.query(
    `with dev as (update devices set account_id = $1::uuid where account_id = $2::uuid returning key),
     log as (update logins set account_id = $1::uuid where account_id = $2::uuid and kind <> 'password' returning id),
     pw as (
       update logins set account_id = $1::uuid, subject = $1::text
       where account_id = $2::uuid and kind = 'password'
         and not exists (select 1 from logins where account_id = $1::uuid and kind = 'password')
       returning id
     )
     select (select count(*) from dev) + (select count(*) from log) + (select count(*) from pw) as n`,
    [keep, drop],
  );
  // Düşen hesabın kalanı (kupalar, CC, arkadaşlar) kaydıyla saklanır; kendi kendine geri getirilmez.
  await trashAccount(d, drop, "merge");
  return accountById(d, keep);
}

// --- Oturumlar ---

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const randomToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export interface Session {
  id: string;
  accountId: string;
  /** Hassas işlemler için yeni giriş yapılmış mı. */
  fresh: boolean;
}

/** Yeni oturum; çereze konacak belirteci döner (veritabanında yalnız özeti). */
export async function createSession(d: Db, accountId: string, agent: string): Promise<string> {
  const token = randomToken();
  await d.query(
    `insert into sessions (id, account_id, expires_at, fresh_until, agent)
     values ($1, $2, now() + make_interval(days => $3), now() + make_interval(mins => $4), $5)`,
    [await sha256Hex(token), accountId, SESSION_DAYS, FRESH_MINUTES, agent.slice(0, 60)],
  );
  return token;
}

export async function sessionByToken(d: Db, token: string): Promise<Session | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const rows = await d.query<Session>(
    `select id, account_id as "accountId", fresh_until > now() as fresh from sessions where id = $1 and expires_at > now()`,
    [await sha256Hex(token)],
  );
  return rows[0] ?? null;
}

/** Aynı hesaba yeniden giriş: hassas işlemler tekrar serbest. */
export async function refreshSession(d: Db, id: string): Promise<void> {
  await d.query(`update sessions set fresh_until = now() + make_interval(mins => $2) where id = $1`, [id, FRESH_MINUTES]);
}

export async function deleteSession(d: Db, id: string): Promise<void> {
  await d.query(`delete from sessions where id = $1`, [id]);
}

/** Süresi geçmiş oturumlar (giriş sırasında arada bir temizlenir). */
export async function pruneSessions(d: Db): Promise<void> {
  await d.query(`delete from sessions where expires_at < now()`);
}
