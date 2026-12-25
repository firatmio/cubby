/**
 * Uygulamanın hesap işlemleri: imza ve nonce denetlendikten sonra (`api/account.ts`). Redis ve
 * veritabanı dışarıdan verilir, testler gerçek SQL (PGlite) ve bellekte bir anahtar deposuyla koşar.
 *
 * Eylemler (`payload.action`):
 * - `account.me`: bu cihazın hesabı ya da null.
 * - `account.create {handle, name, avatar, label}`: hesap bu cihazla açılır.
 * - `account.update {handle?, name?, avatar?, public?}`
 * - `account.skin {sha256}` + gövdede `png` (base64): skin yükler.
 * - `account.devices`, `account.device.rename {target, label}`, `account.device.remove {target}`
 * - `account.delete`
 * - `handle.check {handle}`
 * - `pair.start {label}` (hesapsız cihaz): kod; `pair.status`: onaylandı mı.
 * - `pair.approve {code}` (hesaplı cihaz): o kodu bekleyen cihaz bu hesaba eklenir.
 * - `link.start {label}`: webde hesap açmak/girmek ya da bu cihazın profilini hesaba çevirmek için kod;
 *   tarayıcı `/link/KOD`'u açar. `link.status`: bağlandı mı.
 * - `weblogin.approve {code}` (hesaplı cihaz): webdeki "Cubby uygulamasıyla gir" kodu onaylanır.
 * - `invite.attach {code, owner, listed}`: kısa davet bu cihazın hesabına bağlanır (hesap yoksa bağ
 *   çözülür); `listed` ise dünya profilde görünür. `owner` davetin sahiplik anahtarı.
 * - `friends.list`: arkadaşlar (durumlarıyla), gelen/giden istekler ve dünya davetleri.
 * - `friends.request {handle}`, `friends.accept|decline|cancel|remove {account}`
 * - `friends.invite {to, code, owner}`: arkadaşı kendi dünyana çağırır; `friends.dismiss {id}`.
 * - `friends.suggest {devices}`: dünyana katılmış cihazların hesapları.
 * - `presence.beat {state, world?}`, `presence.hide`: arkadaşlara görünen durum.
 * - `emblems.report {world, players, host?}`: dünyadaki oyuncuların kupa değerleri (`lib/emblems-api.ts`).
 * - `emblems.me`: kupalar, rozetler, vitrin; `emblems.shelf {keys}`: vitrini yazar;
 *   `emblems.bird {code}`: kuşun rozeti (`lib/bird.ts`).
 * - `credits.me`: CC bakiyesi, görevler, sahip olunan ve giyilen kozmetikler (hak edilenler o an yazılır).
 * - `cosmetics.buy {id}`, `cosmetics.equip {slot, id|null}` (`lib/credits.ts`).
 * - `presence.*` `play` alanı: cihazın içinde olduğu dünyanın kodu (yalnız oynama süresinin doğrulanması).
 */

import {
  accountByDevice,
  addDevice,
  createAccount,
  deleteAccount,
  handleAvailable,
  listDevices,
  removeDevice,
  renameDevice,
  setSkin,
  updateProfile,
  type Account,
} from "./accounts.js";
import { BIRD_CODE } from "./bird.js";
import { newCode, normalizeCode } from "./code.js";
import type { Db } from "./db.js";
import { cleanDisplay, cleanLabel, isReserved, normalizeHandle, parseAvatar } from "./handle.js";
import { decodeBase64 } from "./meta.js";
import { isSkinPng } from "./png.js";
import { avatarUrl } from "./avatar.js";
import {
  acceptRequest,
  cancelRequest,
  declineRequest,
  dismissInvite,
  friendsOf,
  hidePresence,
  parsePresence,
  PRESENCE_TTL,
  removeFriend,
  requestFriend,
  sendInvite,
  setPresence,
  suggestions,
} from "./friends.js";
import { emblemState, emblemsAt, report, setShelf, takeBird } from "./emblems-api.js";
import { buy, creditState, equip, playingKey, reconcile } from "./credits.js";
import { attachInvite, listedKey } from "./profile.js";
import { forgetProfile } from "./profile-cache.js";
import { isDevice, type SignedBase } from "./signed.js";
import { restorableByDevice, restoreAccount } from "./trash.js";

/** Eşleme kodu bu kadar geçerli. */
export const PAIR_TTL_SECONDS = 10 * 60;
/** Webe bağlama ve "uygulamayla gir" kodları da aynı süre geçerli. */
export const LINK_TTL = PAIR_TTL_SECONDS;

export interface Kv {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, opts: { ex: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

export interface Deps {
  db: Db;
  kv: Kv;
  /** Hesap başına sınır (ör. günde 30 arkadaşlık isteği); verilmezse sınırsız (testler). */
  limit?: (name: string, key: string) => Promise<boolean>;
}

export interface Pairing {
  device: string;
  label: string;
  /** Onaylanınca hesabın kimliği. */
  account: string | null;
}

export const pairKey = (code: string) => `pair:${code}`;
export const pairDeviceKey = (device: string) => `pairdev:${device}`;

/** Uygulamadan webe bağlama (`/link/KOD`). */
export interface LinkRecord {
  device: string;
  label: string;
  /** Kod alındığında cihazın hesabı (hızlı profil) ya da null. */
  account: string | null;
  /** Bağlanınca cihazın hesabı. */
  done: string | null;
}
export const linkKey = (code: string) => `link:${code}`;
export const linkDeviceKey = (device: string) => `linkdev:${device}`;

/** Webde "Cubby uygulamasıyla gir": tarayıcı kodu gösterir, uygulama onaylar. */
export interface AppLogin {
  /** Tarayıcının çerezindeki gizli değerin özeti: kodu gören başkası oturumu alamasın. */
  secret: string;
  account: string | null;
  /** Kodu isteyen tarayıcı: onaylarken uygulamada gösterilir (oltalamaya karşı). IP saklanmaz. */
  from?: LoginFrom;
}

/** Kodu isteyen tarayıcının yaklaşık yeri (IP'den, Vercel'in başlıkları) ve adı. */
export interface LoginFrom {
  city?: string;
  region?: string;
  country?: string;
  agent: string;
  at: number;
}
export const appLoginKey = (code: string) => `applogin:${code}`;

export type Payload = SignedBase & Record<string, unknown>;
export type Reply = { status: number; body: unknown };

const ok = (body: unknown): Reply => ({ status: 200, body });
const fail = (error: string, status = 400): Reply => ({ status, body: { error } });

export const ACCOUNT_ACTIONS = [
  "account.me",
  "account.create",
  "account.update",
  "account.skin",
  "account.devices",
  "account.device.rename",
  "account.device.remove",
  "account.delete",
  "account.restore",
  "handle.check",
  "pair.start",
  "pair.status",
  "pair.approve",
  "link.start",
  "link.status",
  "weblogin.peek",
  "weblogin.approve",
  "invite.attach",
  "friends.list",
  "friends.request",
  "friends.accept",
  "friends.decline",
  "friends.cancel",
  "friends.remove",
  "friends.invite",
  "friends.dismiss",
  "friends.suggest",
  "presence.beat",
  "presence.hide",
  "emblems.report",
  "emblems.me",
  "emblems.shelf",
  "emblems.bird",
  "credits.me",
  "cosmetics.buy",
  "cosmetics.equip",
] as const;

/** Uygulamanın düzenli yokladığı eylemler: ayrı (geniş) hız sınırı kovası. */
export const POLL_ACTIONS: readonly string[] = ["friends.list", "presence.beat", "presence.hide"];

async function sha256Hex(b: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", b as BufferSource);
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Ad geçerli ve alınabilir mi; değilse hatanın adı. */
export async function checkHandle(d: Db, v: unknown, self: string | null): Promise<string | { error: string }> {
  const h = normalizeHandle(v);
  if (!h) return { error: "bad_handle" };
  if (isReserved(h)) return { error: "handle_reserved" };
  if (!(await handleAvailable(d, h, self))) return { error: "handle_taken" };
  return h;
}

const withDevices = async (d: Db, a: Account, self: string) => ({
  account: a,
  devices: (await listDevices(d, a.id)).map((x) => ({ ...x, self: x.key === self })),
});

/** Hesapta aynı adlı cihaz varsa sona numara: "Bilgisayarım 2". */
export function uniqueLabel(label: string, taken: string[]): string {
  const used = new Set(taken.map((x) => x.toLocaleLowerCase()));
  if (!used.has(label.toLocaleLowerCase())) return label;
  for (let n = 2; ; n++) {
    const next = `${label.slice(0, 28)} ${n}`;
    if (!used.has(next.toLocaleLowerCase())) return next;
  }
}

export async function runAction(p: Payload, body: Record<string, unknown>, { db: d, kv, limit }: Deps): Promise<Reply> {
  const me = p.action === "pair.start" || p.action === "pair.status" || p.action === "link.status"
    ? null
    : await accountByDevice(d, p.device);
  switch (p.action) {
    case "account.me":
      if (me) return ok(await withDevices(d, me, p.device));
      {
        const restorable = await restorableByDevice(d, p.device);
        return ok(restorable ? { account: null, restorable } : { account: null });
      }

    // Bu cihazdan silinmiş hesap (30 gün içinde) geri gelir; cihaz kopyadaki cihazlardan biri olmalı.
    case "account.restore": {
      if (me) return fail("device_has_account", 409);
      const r = await restorableByDevice(d, p.device);
      if (!r) return fail("not_found", 404);
      const done = await restoreAccount(d, r.trashId);
      const back = done ? await accountByDevice(d, p.device) : null;
      if (!back) return fail("not_found", 404);
      return ok(await withDevices(d, back, p.device));
    }

    case "handle.check": {
      const h = await checkHandle(d, p.handle, me?.id ?? null);
      return ok(typeof h === "string" ? { handle: h, available: true } : { available: false, reason: h.error });
    }

    case "account.create": {
      if (me) return fail("device_has_account", 409);
      const name = cleanDisplay(p.name);
      const avatar = parseAvatar(p.avatar ?? "preset:0");
      const label = cleanLabel(p.label);
      if (!name || !avatar || !label) return fail("bad_request");
      const h = await checkHandle(d, p.handle, null);
      if (typeof h !== "string") return fail(h.error, h.error === "handle_taken" ? 409 : 400);
      const a = await createAccount(d, { device: p.device, label, handle: h, displayName: name, avatar });
      if (typeof a === "string") return fail(a, 409);
      return ok(await withDevices(d, a, p.device));
    }
  }

  if (p.action.startsWith("pair.")) return pair(p, me, { db: d, kv });
  if (p.action.startsWith("link.") || p.action.startsWith("weblogin.")) {
    if (me && limit && !(await limit("weblogin", me.id))) return fail("rate_limited", 429);
    return link(p, me, { db: d, kv });
  }
  if (p.action === "invite.attach") {
    const r = await attachInvite(kv, me?.id ?? null, p.code, p.owner, p.listed);
    if (r !== "ok") return fail(r, r === "not_found" ? 404 : r === "forbidden" ? 403 : r === "too_many" ? 409 : 400);
    // Profilde gösterilen dünyalar değişti.
    await forgetProfile(kv, me?.handle);
    return ok({ ok: true });
  }
  if (!me) return fail("no_account", 404);
  if (p.action.startsWith("friends.") || p.action.startsWith("presence.")) return friends(p, me, { db: d, kv, limit });
  if (p.action.startsWith("emblems.")) return emblems(p, me, d, kv);
  if (p.action.startsWith("credits.") || p.action.startsWith("cosmetics.")) return credits(p, me, { db: d, kv, limit });

  switch (p.action) {
    case "account.update": {
      const v: Parameters<typeof updateProfile>[2] = {};
      if (p.handle !== undefined) {
        const h = await checkHandle(d, p.handle, me.id);
        if (typeof h !== "string") return fail(h.error, h.error === "handle_taken" ? 409 : 400);
        if (h !== me.handle) v.handle = h;
      }
      if (p.name !== undefined) {
        const name = cleanDisplay(p.name);
        if (!name) return fail("bad_request");
        v.displayName = name;
      }
      if (p.avatar !== undefined) {
        const avatar = parseAvatar(p.avatar);
        if (!avatar) return fail("bad_request");
        v.avatar = avatar;
      }
      if (p.public !== undefined) {
        if (typeof p.public !== "boolean") return fail("bad_request");
        v.profilePublic = p.public;
      }
      // Kapak: "" otomatik; yoksa profilde gösterilen dünyalardan birinin kodu.
      if (p.cover !== undefined) {
        if (p.cover === "") v.profileCover = null;
        else {
          const code = normalizeCode(typeof p.cover === "string" ? p.cover : null);
          const listed = (await kv.get<string[]>(listedKey(me.id))) ?? [];
          if (!code || !listed.includes(code)) return fail("bad_cover");
          v.profileCover = code;
        }
      }
      const a = await updateProfile(d, me.id, v);
      if (a === null) return fail("no_account", 404);
      if (typeof a === "string") return fail(a, 409);
      await forgetProfile(kv, me.handle, a.handle);
      return ok({ account: a });
    }

    case "account.skin": {
      const png = typeof body.png === "string" ? decodeBase64(body.png) : null;
      if (!png || !isSkinPng(png)) return fail("bad_skin");
      if (typeof p.sha256 !== "string" || p.sha256 !== (await sha256Hex(png))) return fail("bad_request");
      const source = p.source === "mojang" ? "mojang" : "upload";
      return ok({ account: await setSkin(d, me.id, body.png as string, source) });
    }

    case "account.devices":
      return ok(await withDevices(d, me, p.device));

    case "account.device.rename": {
      const label = cleanLabel(p.label);
      if (!isDevice(p.target) || !label) return fail("bad_request");
      if (!(await renameDevice(d, me.id, p.target, label))) return fail("not_found", 404);
      return ok(await withDevices(d, me, p.device));
    }

    case "account.device.remove": {
      if (!isDevice(p.target)) return fail("bad_request");
      const r = await removeDevice(d, me.id, p.target);
      if (r !== "ok") return fail(r, r === "not_found" ? 404 : 409);
      if (p.target === p.device) return ok({ account: null });
      return ok(await withDevices(d, me, p.device));
    }

    case "account.delete":
      await deleteAccount(d, me.id, "app", p.device);
      return ok({ account: null });
  }
  return fail("bad_request");
}

const nowSec = () => Math.floor(Date.now() / 1000);

/** Oynanan dünyanın kodu (görünmezken de): arkadaşlara gösterilmez, yalnız oynama süresi için. */
async function setPlaying(kv: Kv, me: string, play: unknown) {
  const code = normalizeCode(typeof play === "string" ? play : null);
  if (code) await kv.set(playingKey(me), code, { ex: PRESENCE_TTL });
  else await kv.del(playingKey(me));
}

/** Son defter hareketi; uygulama arkadaş listesiyle görür, değişince bakiyeyi çeker. */
async function creditsAt(d: Db, me: string): Promise<number> {
  const [r] = await d.query<{ id: string | number | null }>("select max(id) as id from credit_ledger where account_id = $1::uuid", [me]);
  return Number(r?.id ?? 0);
}

async function credits(p: Payload, me: Account, { db: d, kv, limit }: Deps): Promise<Reply> {
  const now = Date.now();
  const emblems = await emblemState(d, me.id);
  switch (p.action) {
    case "credits.me":
      await reconcile(d, me.id, emblems, now);
      return ok(await creditState(d, me.id, emblems, now));
    case "cosmetics.buy": {
      if (limit && !(await limit("cosmetics", me.id))) return fail("rate_limited", 429);
      const r = await buy(d, me.id, p.id, emblems, now);
      if (r !== "ok") return fail(r, r === "unknown" ? 404 : r === "locked" ? 403 : 409);
      return ok(await creditState(d, me.id, emblems, now));
    }
    case "cosmetics.equip": {
      if (limit && !(await limit("cosmetics", me.id))) return fail("rate_limited", 429);
      const eq = await equip(d, me.id, p.slot, p.id === undefined ? null : p.id, emblems);
      if (!eq) return fail("bad_request");
      await forgetProfile(kv, me.handle);
      return ok(await creditState(d, me.id, emblems, now));
    }
  }
  return fail("bad_request");
}

async function emblems(p: Payload, me: Account, d: Db, kv: Kv): Promise<Reply> {
  switch (p.action) {
    case "emblems.report": {
      if ((await report(d, me.id, p.device, p, { kv, now: Date.now() })) !== "ok") return fail("bad_request");
      return ok({ ...(await emblemState(d, me.id)), at: await emblemsAt(d, me.id) });
    }
    case "emblems.me":
      return ok({ ...(await emblemState(d, me.id)), at: await emblemsAt(d, me.id) });
    case "emblems.shelf": {
      const shelf = await setShelf(d, me.id, p.keys);
      if (shelf) await forgetProfile(kv, me.handle);
      return shelf ? ok({ shelf }) : fail("bad_request");
    }
    case "emblems.bird": {
      if (normalizeCode(String(p.code ?? "")) !== BIRD_CODE) return fail("bad_request");
      const fresh = await takeBird(d, me.id);
      const state = await emblemState(d, me.id);
      await reconcile(d, me.id, state, Date.now());
      if (fresh) await forgetProfile(kv, me.handle);
      return ok({ ...state, at: await emblemsAt(d, me.id) });
    }
  }
  return fail("bad_request");
}

async function friends(p: Payload, me: Account, { db: d, kv, limit }: Deps): Promise<Reply> {
  const now = nowSec();
  const done = (r: boolean) => (r ? ok({ ok: true }) : fail("not_found", 404));
  switch (p.action) {
    case "friends.list": {
      // `emblemsAt`: kupalar değişince uygulama ayrıca sormadan fark eder (arkadaşın dünyasında kazanılan).
      const [view, at, cc] = await Promise.all([friendsOf(d, kv, me.id, now), emblemsAt(d, me.id), creditsAt(d, me.id)]);
      return ok({ ...view, emblemsAt: at, creditsAt: cc });
    }
    case "friends.request": {
      const h = normalizeHandle(p.handle);
      if (!h) return fail("bad_handle");
      if (limit && !(await limit("friendreq", me.id))) return fail("rate_limited", 429);
      const r = await requestFriend(d, me.id, h);
      if (r === "sent" || r === "accepted") return ok({ status: r });
      return fail(r, r === "not_found" ? 404 : r === "self" ? 400 : 409);
    }
    case "friends.accept": {
      const r = await acceptRequest(d, me.id, p.account);
      return r === "ok" ? ok({ ok: true }) : fail(r, r === "not_found" ? 404 : 409);
    }
    case "friends.decline":
      return done(await declineRequest(d, me.id, p.account));
    case "friends.cancel":
      return done(await cancelRequest(d, me.id, p.account));
    case "friends.remove":
      return done(await removeFriend(d, kv, me.id, p.account));
    case "friends.invite": {
      if (limit && !(await limit("friendinv", me.id))) return fail("rate_limited", 429);
      const from = { id: me.id, handle: me.handle, name: me.displayName, avatar: avatarUrl(me), equipped: me.equipped };
      const r = await sendInvite(d, kv, from, p.to, p.code, p.owner, now);
      if (r === "ok") return ok({ ok: true });
      return fail(r, r === "not_found" ? 404 : r === "forbidden" ? 403 : r === "not_friend" ? 409 : 400);
    }
    case "friends.dismiss":
      await dismissInvite(kv, me.id, p.id, now);
      return ok({ ok: true });
    case "friends.suggest": {
      const list = await suggestions(d, me.id, p.devices);
      return list ? ok({ suggestions: list }) : fail("bad_request");
    }
    case "presence.beat": {
      const presence = parsePresence(p.state, p.world, now, p.player);
      if (!presence) return fail("bad_request");
      await setPresence(kv, me.id, presence);
      await setPlaying(kv, me.id, p.play);
      return ok({ ok: true });
    }
    case "presence.hide":
      await hidePresence(kv, me.id);
      await setPlaying(kv, me.id, p.play);
      return ok({ ok: true });
  }
  return fail("bad_request");
}

async function pair(p: Payload, me: Account | null, { db: d, kv }: Deps): Promise<Reply> {
  switch (p.action) {
    case "pair.start": {
      if (await accountByDevice(d, p.device)) return fail("device_has_account", 409);
      const label = cleanLabel(p.label);
      if (!label) return fail("bad_request");
      // Aynı cihaz tekrar isterse eski kod geçersiz olur.
      const old = await kv.get<string>(pairDeviceKey(p.device));
      if (old) await kv.del(pairKey(old));
      const code = newCode();
      const v: Pairing = { device: p.device, label, account: null };
      await kv.set(pairKey(code), v, { ex: PAIR_TTL_SECONDS });
      await kv.set(pairDeviceKey(p.device), code, { ex: PAIR_TTL_SECONDS });
      return ok({ code, expiresIn: PAIR_TTL_SECONDS });
    }

    case "pair.status": {
      const code = await kv.get<string>(pairDeviceKey(p.device));
      const v = code ? await kv.get<Pairing>(pairKey(code)) : null;
      if (!code || !v || v.device !== p.device) return ok({ status: "expired" });
      if (!v.account) return ok({ status: "pending" });
      await kv.del(pairKey(code));
      await kv.del(pairDeviceKey(p.device));
      const a = await accountByDevice(d, p.device);
      return ok(a ? { status: "done", ...(await withDevices(d, a, p.device)) } : { status: "expired" });
    }

    case "pair.approve": {
      if (!me) return fail("no_account", 404);
      const code = normalizeCode(typeof p.code === "string" ? p.code : null);
      const v = code ? await kv.get<Pairing>(pairKey(code)) : null;
      if (!code || !v || v.account) return fail("bad_code", 404);
      const r = await addDevice(d, me.id, v.device, uniqueLabel(v.label, (await listDevices(d, me.id)).map((x) => x.label)));
      if (r !== "ok") return fail(r, 409);
      await kv.set(pairKey(code), { ...v, account: me.id }, { ex: PAIR_TTL_SECONDS });
      const added = (await listDevices(d, me.id)).find((x) => x.key === v.device)?.label ?? v.label;
      return ok({ ...(await withDevices(d, me, p.device)), added });
    }
  }
  return fail("bad_request");
}

async function link(p: Payload, me: Account | null, { db: d, kv }: Deps): Promise<Reply> {
  switch (p.action) {
    case "link.start": {
      const label = cleanLabel(p.label);
      if (!label) return fail("bad_request");
      const old = await kv.get<string>(linkDeviceKey(p.device));
      if (old) await kv.del(linkKey(old));
      const code = newCode();
      const v: LinkRecord = { device: p.device, label, account: me?.id ?? null, done: null };
      await kv.set(linkKey(code), v, { ex: PAIR_TTL_SECONDS });
      await kv.set(linkDeviceKey(p.device), code, { ex: PAIR_TTL_SECONDS });
      return ok({ code, expiresIn: PAIR_TTL_SECONDS });
    }

    case "link.status": {
      const code = await kv.get<string>(linkDeviceKey(p.device));
      const v = code ? await kv.get<LinkRecord>(linkKey(code)) : null;
      if (!code || !v || v.device !== p.device) return ok({ status: "expired" });
      if (!v.done) return ok({ status: "pending" });
      await kv.del(linkKey(code));
      await kv.del(linkDeviceKey(p.device));
      const a = await accountByDevice(d, p.device);
      return ok(a ? { status: "done", ...(await withDevices(d, a, p.device)) } : { status: "expired" });
    }

    // Onaydan önce: kodu isteyen tarayıcının yeri ve adı. Hiçbir şeyi değiştirmez.
    case "weblogin.peek": {
      if (!me) return fail("no_account", 404);
      const code = normalizeCode(typeof p.code === "string" ? p.code : null);
      const v = code ? await kv.get<AppLogin>(appLoginKey(code)) : null;
      if (!code || !v || v.account) return fail("bad_code", 404);
      const f = v.from;
      return ok({ city: f?.city ?? null, region: f?.region ?? null, country: f?.country ?? null, agent: f?.agent ?? "", at: f?.at ?? null });
    }

    case "weblogin.approve": {
      if (!me) return fail("no_account", 404);
      const code = normalizeCode(typeof p.code === "string" ? p.code : null);
      const v = code ? await kv.get<AppLogin>(appLoginKey(code)) : null;
      if (!code || !v || v.account) return fail("bad_code", 404);
      await kv.set(appLoginKey(code), { ...v, account: me.id }, { ex: PAIR_TTL_SECONDS });
      return ok({ handle: me.handle });
    }
  }
  return fail("bad_request");
}
