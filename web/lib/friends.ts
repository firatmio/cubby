/**
 * Arkadaşlar: istekler ve karşılıklı arkadaşlıklar (Postgres), durum ve dünya davetleri (Redis,
 * kısa ömürlü). Uygulamanın imzalı eylemleri (`account-api.ts`) ve web sayfaları buradan geçer.
 */

import type { Kv } from "./account-api.js";
import { avatarUrl } from "./avatar.js";
import { hashOwner, normalizeCode } from "./code.js";
import type { Equipped } from "./cosmetics-data.js";
import { cleanEquipped } from "./cosmetics.js";
import type { Db } from "./db.js";
import { inviteKey, type InviteRecord } from "./store.js";

export const MAX_FRIENDS = 200;
export const MAX_OUTGOING = 50;
/** Uygulama dakikada bir yazar; iki atım kaçarsa çevrimdışı sayılır. */
export const PRESENCE_TTL = 150;
/** Dünya daveti bu kadar geçerli. */
export const INVITE_TTL = 6 * 60 * 60;
export const MAX_INVITES = 20;
export const MAX_SUGGEST_DEVICES = 100;

/** Listede görünen kişi; `avatar` göreli adres. */
export interface Person {
  id: string;
  handle: string;
  name: string;
  avatar: string;
  /** Giyilen kozmetikler (çerçeve, isim rengi, unvan). */
  equipped?: Equipped;
}

export type PresenceState = "online" | "hosting" | "playing";

export interface Presence {
  state: PresenceState;
  world?: { name: string; code?: string; players: number; max: number };
  /** Oyundaki Minecraft adı (eşlikçi mod bildirdiyse): arkadaşlar kozmetiği doğru oyuncuya koyar. */
  player?: string;
  /** Unix saniye. */
  at: number;
}

/** Minecraft oyuncu adı: 1–16 harf, rakam ya da `_`. */
const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/;

export interface FriendInvite {
  id: string;
  from: Person;
  code: string;
  world: string;
  at: number;
}

export interface FriendsView {
  friends: (Person & { presence: Presence | null })[];
  incoming: (Person & { at: number })[];
  outgoing: (Person & { at: number })[];
  invites: FriendInvite[];
}

const presenceKey = (id: string) => `presence:${id}`;
const invitesKey = (id: string) => `finv:${id}`;

const PERSON_COLS = `a.id, a.handle, a.display_name as name, a.avatar, a.avatar_version as "avatarVersion", a.equipped`;
type PersonRow = { id: string; handle: string; name: string; avatar: string; avatarVersion: number; equipped: unknown };
const person = (r: PersonRow): Person => ({
  id: r.id,
  handle: r.handle,
  name: r.name,
  avatar: avatarUrl({ id: r.id, avatar: r.avatar, avatarVersion: r.avatarVersion }),
  equipped: cleanEquipped(r.equipped),
});

const ordered = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x]);
const isUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

export async function areFriends(d: Db, x: string, y: string): Promise<boolean> {
  const [a, b] = ordered(x, y);
  return (await d.query(`select 1 from friendships where a = $1::uuid and b = $2::uuid`, [a, b])).length > 0;
}

export async function friendIds(d: Db, me: string): Promise<string[]> {
  const rows = await d.query<{ id: string }>(
    `select case when a = $1::uuid then b else a end as id from friendships where a = $1::uuid or b = $1::uuid`,
    [me],
  );
  return rows.map((r) => r.id);
}

const count = async (d: Db, sql: string, p: unknown[]) => Number((await d.query<{ n: number }>(sql, p))[0]?.n ?? 0);
const friendCount = (d: Db, id: string) =>
  count(d, `select count(*)::int as n from friendships where a = $1::uuid or b = $1::uuid`, [id]);

/** Profil özeti: arkadaş sayısı ve (bakan başkasıysa) ortak arkadaşlar, en çok `limit` kişi. */
export async function profileFriends(
  d: Db,
  owner: string,
  viewer: string | null,
  limit = 6,
): Promise<{ count: number; mutual: Person[]; mutualCount: number }> {
  const mine = `select case when a = $1::uuid then b else a end as id from friendships where a = $1::uuid or b = $1::uuid`;
  const theirs = `select case when a = $2::uuid then b else a end as id from friendships where a = $2::uuid or b = $2::uuid`;
  const [n, rows] = await Promise.all([
    friendCount(d, owner),
    viewer && viewer !== owner
      ? d.query<PersonRow>(
          `select ${PERSON_COLS} from accounts a where a.id in (${mine} intersect ${theirs}) order by lower(a.display_name) limit ${MAX_FRIENDS}`,
          [owner, viewer],
        )
      : Promise.resolve([] as PersonRow[]),
  ]);
  return { count: n, mutual: rows.slice(0, limit).map(person), mutualCount: rows.length };
}

/** İki hesabı arkadaş yapar, aradaki istekleri siler (tek deyim). */
async function befriend(d: Db, x: string, y: string): Promise<void> {
  const [a, b] = ordered(x, y);
  await d.query(
    `with gone as (delete from friend_requests where (from_id = $1::uuid and to_id = $2::uuid) or (from_id = $2::uuid and to_id = $1::uuid))
     insert into friendships (a, b) values ($1::uuid, $2::uuid) on conflict do nothing`,
    [a, b],
  );
}

export type RequestResult = "sent" | "accepted" | "not_found" | "self" | "already" | "too_many";

/** `@ad`'a istek. Karşı taraf zaten istek göndermişse doğrudan arkadaş olunur. */
export async function requestFriend(d: Db, me: string, handle: string): Promise<RequestResult> {
  const target = (await d.query<{ id: string }>(`select id from accounts where handle = $1`, [handle]))[0]?.id;
  if (!target) return "not_found";
  if (target === me) return "self";
  if (await areFriends(d, me, target)) return "already";
  const reverse = await d.query(`select 1 from friend_requests where from_id = $1::uuid and to_id = $2::uuid`, [target, me]);
  const full = async () => (await friendCount(d, me)) >= MAX_FRIENDS || (await friendCount(d, target)) >= MAX_FRIENDS;
  if (reverse.length) {
    if (await full()) return "too_many";
    await befriend(d, me, target);
    return "accepted";
  }
  const sent = await d.query(`select 1 from friend_requests where from_id = $1::uuid and to_id = $2::uuid`, [me, target]);
  if (sent.length) return "sent";
  const outgoing = await count(d, `select count(*)::int as n from friend_requests where from_id = $1::uuid`, [me]);
  if (outgoing >= MAX_OUTGOING || (await full())) return "too_many";
  await d.query(`insert into friend_requests (from_id, to_id) values ($1::uuid, $2::uuid) on conflict do nothing`, [me, target]);
  return "sent";
}

/** `from`'un isteğini kabul eder; istek yoksa false. */
export async function acceptRequest(d: Db, me: string, from: unknown): Promise<"ok" | "not_found" | "too_many"> {
  if (!isUuid(from)) return "not_found";
  const has = await d.query(`select 1 from friend_requests where from_id = $1::uuid and to_id = $2::uuid`, [from, me]);
  if (!has.length) return "not_found";
  if ((await friendCount(d, me)) >= MAX_FRIENDS || (await friendCount(d, from)) >= MAX_FRIENDS) return "too_many";
  await befriend(d, me, from);
  return "ok";
}

export async function declineRequest(d: Db, me: string, from: unknown): Promise<boolean> {
  if (!isUuid(from)) return false;
  const rows = await d.query(`delete from friend_requests where from_id = $1::uuid and to_id = $2::uuid returning 1`, [from, me]);
  return rows.length > 0;
}

export async function cancelRequest(d: Db, me: string, to: unknown): Promise<boolean> {
  if (!isUuid(to)) return false;
  const rows = await d.query(`delete from friend_requests where from_id = $1::uuid and to_id = $2::uuid returning 1`, [me, to]);
  return rows.length > 0;
}

export async function removeFriend(d: Db, kv: Kv, me: string, other: unknown): Promise<boolean> {
  if (!isUuid(other)) return false;
  const [a, b] = ordered(me, other);
  const rows = await d.query(`delete from friendships where a = $1::uuid and b = $2::uuid returning 1`, [a, b]);
  if (!rows.length) return false;
  // Birbirlerine gönderdikleri davetler de düşer.
  await Promise.all([dropInvitesFrom(kv, me, other), dropInvitesFrom(kv, other, me)]);
  return true;
}

/** Web sayfası için ilişki: düğmenin hâli. */
export async function relation(d: Db, me: string, other: string): Promise<"self" | "friends" | "sent" | "received" | "none"> {
  if (me === other) return "self";
  if (await areFriends(d, me, other)) return "friends";
  const rows = await d.query<{ from_id: string }>(
    `select from_id from friend_requests where (from_id = $1::uuid and to_id = $2::uuid) or (from_id = $2::uuid and to_id = $1::uuid)`,
    [me, other],
  );
  if (!rows.length) return "none";
  return rows.some((r) => r.from_id === me) ? "sent" : "received";
}

// --- Durum ---

const cleanText = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
  return s || null;
};
const smallInt = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10000 ? v : null);

/** `presence.beat` alanları; geçersizse null. */
export function parsePresence(state: unknown, world: unknown, now: number, player?: unknown): Presence | null {
  // Ad geçersizse yok sayılır; varlığın kendisi yine yazılır.
  const named = typeof player === "string" && PLAYER_NAME.test(player) ? { player } : {};
  if (state === "online") return { state, ...named, at: now };
  if (state !== "hosting" && state !== "playing") return null;
  if (!world || typeof world !== "object") return null;
  const w = world as Record<string, unknown>;
  const name = cleanText(w.name, 64);
  const players = smallInt(w.players ?? 0);
  const max = smallInt(w.max ?? 0);
  if (!name || players === null || max === null) return null;
  const code = w.code === undefined || w.code === null ? undefined : normalizeCode(typeof w.code === "string" ? w.code : null);
  if (code === null) return null;
  return { state, world: { name, ...(code ? { code } : {}), players, max }, ...named, at: now };
}

export const setPresence = (kv: Kv, me: string, p: Presence) => kv.set(presenceKey(me), p, { ex: PRESENCE_TTL });
export const hidePresence = (kv: Kv, me: string) => kv.del(presenceKey(me));

// --- Davetler ---

/** Arkadaşı kendi dünyana çağırır. `owner`: kısa davetin sahiplik anahtarı (kodun gönderenin olduğu). */
export async function sendInvite(
  d: Db,
  kv: Kv,
  me: Person,
  to: unknown,
  rawCode: unknown,
  owner: unknown,
  now: number,
): Promise<"ok" | "bad_request" | "not_found" | "forbidden" | "not_friend"> {
  const code = normalizeCode(typeof rawCode === "string" ? rawCode : null);
  if (!isUuid(to) || !code || typeof owner !== "string" || !owner) return "bad_request";
  if (!(await areFriends(d, me.id, to))) return "not_friend";
  const record = await kv.get<InviteRecord>(inviteKey(code));
  if (!record) return "not_found";
  if ((await hashOwner(owner)) !== record.ownerHash) return "forbidden";
  const list = (await liveInvites(kv, to, now)).filter((i) => !(i.from.id === me.id && i.code === code));
  const invite: FriendInvite = { id: randomId(), from: me, code, world: record.name, at: now };
  await kv.set(invitesKey(to), [invite, ...list].slice(0, MAX_INVITES), { ex: INVITE_TTL });
  return "ok";
}

const randomId = () => [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function liveInvites(kv: Kv, me: string, now: number): Promise<FriendInvite[]> {
  const list = (await kv.get<FriendInvite[]>(invitesKey(me))) ?? [];
  return list.filter((i) => now - i.at < INVITE_TTL);
}

export async function dismissInvite(kv: Kv, me: string, id: unknown, now: number): Promise<void> {
  const list = await liveInvites(kv, me, now);
  const rest = list.filter((i) => i.id !== id);
  if (rest.length === list.length) return;
  if (rest.length) await kv.set(invitesKey(me), rest, { ex: INVITE_TTL });
  else await kv.del(invitesKey(me));
}

async function dropInvitesFrom(kv: Kv, to: string, from: string): Promise<void> {
  const list = (await kv.get<FriendInvite[]>(invitesKey(to))) ?? [];
  const rest = list.filter((i) => i.from.id !== from);
  if (rest.length === list.length) return;
  if (rest.length) await kv.set(invitesKey(to), rest, { ex: INVITE_TTL });
  else await kv.del(invitesKey(to));
}

// --- Liste ---

export async function friendsOf(d: Db, kv: Kv, me: string, now: number): Promise<FriendsView> {
  const [friends, incoming, outgoing, invites] = await Promise.all([
    d.query<PersonRow>(
      `select ${PERSON_COLS} from friendships f join accounts a on a.id = case when f.a = $1::uuid then f.b else f.a end
       where f.a = $1::uuid or f.b = $1::uuid order by lower(a.display_name)`,
      [me],
    ),
    d.query<PersonRow & { at: number }>(
      `select ${PERSON_COLS}, extract(epoch from r.created_at)::float8 as at from friend_requests r
       join accounts a on a.id = r.from_id where r.to_id = $1::uuid order by r.created_at desc`,
      [me],
    ),
    d.query<PersonRow & { at: number }>(
      `select ${PERSON_COLS}, extract(epoch from r.created_at)::float8 as at from friend_requests r
       join accounts a on a.id = r.to_id where r.from_id = $1::uuid order by r.created_at desc`,
      [me],
    ),
    liveInvites(kv, me, now),
  ]);
  const presences = await Promise.all(friends.map((f) => kv.get<Presence>(presenceKey(f.id))));
  const friendSet = new Set(friends.map((f) => f.id));
  return {
    friends: friends.map((f, i) => ({ ...person(f), presence: presences[i] ?? null })),
    incoming: incoming.map((r) => ({ ...person(r), at: Math.floor(r.at) })),
    outgoing: outgoing.map((r) => ({ ...person(r), at: Math.floor(r.at) })),
    // Arkadaşlıktan çıkanların davetleri görünmez.
    invites: invites.filter((i) => friendSet.has(i.from.id)),
  };
}

/** Dünyana davetle katılmış cihazların hesapları: arkadaş ya da istek bekleyenler hariç. */
export async function suggestions(d: Db, me: string, devices: unknown): Promise<Person[] | null> {
  if (!Array.isArray(devices) || devices.length > MAX_SUGGEST_DEVICES) return null;
  const keys = devices.filter((k): k is string => typeof k === "string" && /^[0-9a-f]{64}$/.test(k));
  if (!keys.length) return [];
  const rows = await d.query<PersonRow>(
    `select distinct ${PERSON_COLS} from devices dv join accounts a on a.id = dv.account_id
     where dv.key = any($2::text[]) and a.id <> $1::uuid
       and not exists (select 1 from friendships f where (f.a = $1::uuid and f.b = a.id) or (f.b = $1::uuid and f.a = a.id))
       and not exists (select 1 from friend_requests r where (r.from_id = $1::uuid and r.to_id = a.id) or (r.to_id = $1::uuid and r.from_id = a.id))
     order by a.handle limit 20`,
    [me, keys],
  );
  return rows.map(person);
}
