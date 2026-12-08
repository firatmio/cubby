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
import { newCode, normalizeCode } from "./code.js";
import type { Db } from "./db.js";
import { cleanDisplay, cleanLabel, isReserved, normalizeHandle, parseAvatar } from "./handle.js";
import { decodeBase64 } from "./meta.js";
import { isSkinPng } from "./png.js";
import { isDevice, type SignedBase } from "./signed.js";

/** Eşleme kodu bu kadar geçerli. */
export const PAIR_TTL_SECONDS = 10 * 60;

export interface Kv {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, opts: { ex: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

export interface Deps {
  db: Db;
  kv: Kv;
}

export interface Pairing {
  device: string;
  label: string;
  /** Onaylanınca hesabın kimliği. */
  account: string | null;
}

export const pairKey = (code: string) => `pair:${code}`;
export const pairDeviceKey = (device: string) => `pairdev:${device}`;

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
  "handle.check",
  "pair.start",
  "pair.status",
  "pair.approve",
] as const;

async function sha256Hex(b: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", b as BufferSource);
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Ad geçerli ve alınabilir mi; değilse hatanın adı. */
async function checkHandle(d: Db, v: unknown, self: string | null): Promise<string | { error: string }> {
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

export async function runAction(p: Payload, body: Record<string, unknown>, { db: d, kv }: Deps): Promise<Reply> {
  const me = p.action === "pair.start" || p.action === "pair.status" ? null : await accountByDevice(d, p.device);
  switch (p.action) {
    case "account.me":
      return ok(me ? await withDevices(d, me, p.device) : { account: null });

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
  if (!me) return fail("no_account", 404);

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
      const a = await updateProfile(d, me.id, v);
      if (a === null) return fail("no_account", 404);
      if (typeof a === "string") return fail(a, 409);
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
      await deleteAccount(d, me.id);
      return ok({ account: null });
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
