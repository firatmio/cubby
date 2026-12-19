import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PAIR_TTL_SECONDS, runAction, uniqueLabel, type Payload } from "./account-api.js";
import type { Db } from "./db.js";
import { verifyPayload } from "./signed.js";
import { testDb } from "./testdb.js";
import { MemKv, device } from "./testkit.js";

test("aynı adlı cihaza numara", () => {
  expect(uniqueLabel("Laptop", ["Masaüstü"])).toBe("Laptop");
  expect(uniqueLabel("Bilgisayarım", ["bilgisayarım"])).toBe("Bilgisayarım 2");
  expect(uniqueLabel("PC", ["PC", "PC 2"])).toBe("PC 3");
});

describe("hesap uçları", () => {
  let d: Db;
  let kv: MemKv;
  beforeAll(async () => {
    d = await testDb();
  });
  beforeEach(async () => {
    await d.query("truncate accounts, handle_history, account_trash cascade");
    kv = new MemKv();
  });

  type Dev = Awaited<ReturnType<typeof device>>;
  const call = async (dv: Dev, fields: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    const body = { ...(await dv.sign(fields)), ...extra };
    const p = await verifyPayload(body, Math.floor(Date.now() / 1000));
    if (typeof p === "string") throw new Error(p);
    return runAction(p as Payload, body, { db: d, kv });
  };

  test("imza bozulursa reddedilir", async () => {
    const a = await device();
    const body = await a.sign({ action: "account.me" });
    body.payload = body.payload.replace("account.me", "account.delete");
    expect(await verifyPayload(body, Math.floor(Date.now() / 1000))).toBe("bad_signature");
  });

  test("hesap aç, ad denetimi, güncelle", async () => {
    const a = await device();
    expect((await call(a, { action: "account.me" })).body).toEqual({ account: null });
    expect((await call(a, { action: "handle.check", handle: "Admin" })).body).toEqual({ available: false, reason: "handle_reserved" });
    expect((await call(a, { action: "handle.check", handle: "@Firat" })).body).toEqual({ handle: "firat", available: true });
    const r = await call(a, { action: "account.create", handle: "Firat", name: "Fırat", avatar: "preset:2", label: "Masaüstü" });
    expect(r.status).toBe(200);
    const body = r.body as { account: { handle: string }; devices: { self: boolean; label: string }[] };
    expect(body.account.handle).toBe("firat");
    expect(body.devices).toMatchObject([{ self: true, label: "Masaüstü" }]);
    expect((await call(a, { action: "account.create", handle: "x2x", name: "x", label: "x" })).status).toBe(409);
    const u = await call(a, { action: "account.update", name: "  F  ", public: true });
    expect(u.body).toMatchObject({ account: { displayName: "F", profilePublic: true } });
    expect((await call(a, { action: "account.update", public: "evet" })).status).toBe(400);
  });

  test("profil kapağı: yalnız profilde gösterilen dünya, boş otomatik", async () => {
    const a = await device();
    const r = await call(a, { action: "account.create", handle: "firat", name: "F", label: "PC" });
    const id = (r.body as { account: { id: string; profileCover: string | null } }).account.id;
    expect((r.body as { account: { profileCover: string | null } }).account.profileCover).toBeNull();
    expect((await call(a, { action: "account.update", cover: "K7M-2QX" })).body).toEqual({ error: "bad_cover" });
    await kv.set(`acctinv:${id}`, ["K7M2QX"]);
    const u = await call(a, { action: "account.update", cover: "k7m-2qx" });
    expect(u.body).toMatchObject({ account: { profileCover: "K7M2QX" } });
    // Başka alan değişince kapak kalır; "" otomatiğe döner.
    expect((await call(a, { action: "account.update", name: "G" })).body).toMatchObject({ account: { profileCover: "K7M2QX" } });
    expect((await call(a, { action: "account.update", cover: "" })).body).toMatchObject({ account: { profileCover: null, equipped: {} } });
  });

  test("skin yükleme: özet tutmalı, PNG 64×64 olmalı", async () => {
    const a = await device();
    await call(a, { action: "account.create", handle: "firat", name: "F", label: "PC" });
    const png = new Uint8Array(200);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
    new DataView(png.buffer).setUint32(16, 64);
    new DataView(png.buffer).setUint32(20, 64);
    const b64 = btoa(String.fromCharCode(...png));
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", png))].map((x) => x.toString(16).padStart(2, "0")).join("");
    expect((await call(a, { action: "account.skin", sha256: "00" }, { png: b64 })).status).toBe(400);
    const r = await call(a, { action: "account.skin", sha256: hash, source: "mojang" }, { png: b64 });
    expect(r.body).toMatchObject({ account: { avatar: "skin", avatarVersion: 1 } });
  });

  test("cihaz eşleme: kod, onay, durum", async () => {
    const a = await device();
    const b = await device();
    const c = await device();
    await call(a, { action: "account.create", handle: "firat", name: "F", label: "Masaüstü" });
    expect((await call(a, { action: "pair.start", label: "x" })).status).toBe(409);

    const start = (await call(b, { action: "pair.start", label: "Laptop" })).body as { code: string; expiresIn: number };
    expect(start.expiresIn).toBe(PAIR_TTL_SECONDS);
    // Yeniden isteyince eski kod geçersiz.
    const again = (await call(b, { action: "pair.start", label: "Laptop" })).body as { code: string };
    expect((await call(a, { action: "pair.approve", code: start.code })).status).toBe(404);
    expect((await call(b, { action: "pair.status" })).body).toEqual({ status: "pending" });
    // Hesabı olmayan onaylayamaz.
    expect((await call(c, { action: "pair.approve", code: again.code })).status).toBe(404);

    const ap = await call(a, { action: "pair.approve", code: again.code.toLowerCase().replace(/^(...)/, "$1-") });
    expect(ap.status).toBe(200);
    expect((ap.body as { added: string }).added).toBe("Laptop");
    // İkinci onay işe yaramaz.
    expect((await call(a, { action: "pair.approve", code: again.code })).status).toBe(404);

    const st = (await call(b, { action: "pair.status" })).body as { status: string; account: { handle: string }; devices: unknown[] };
    expect(st.status).toBe("done");
    expect(st.account.handle).toBe("firat");
    expect(st.devices).toHaveLength(2);
    expect((await call(b, { action: "pair.status" })).body).toEqual({ status: "expired" });
  });

  test("cihaz çıkarma ve hesap silme", async () => {
    const a = await device();
    const b = await device();
    await call(a, { action: "account.create", handle: "firat", name: "F", label: "Masaüstü" });
    const { code } = (await call(b, { action: "pair.start", label: "Laptop" })).body as { code: string };
    await call(a, { action: "pair.approve", code });
    expect((await call(b, { action: "account.device.rename", target: b.id, label: "Dizüstü" })).status).toBe(200);
    // Laptop kendini çıkarır.
    expect((await call(b, { action: "account.device.remove", target: b.id })).body).toEqual({ account: null });
    expect((await call(b, { action: "account.me" })).body).toEqual({ account: null });
    // Son cihaz çıkarılamaz, hesap silinir.
    expect((await call(a, { action: "account.device.remove", target: a.id })).status).toBe(409);
    expect((await call(a, { action: "account.delete" })).body).toEqual({ account: null });
    // Silinen hesap 30 gün bu cihazdan geri getirilebilir.
    expect((await call(a, { action: "account.me" })).body).toMatchObject({ account: null, restorable: { handle: "firat" } });
  });
  test("arkadaş eylemleri: istek, kabul, durum, liste; hesapsız cihaz ve sınır", async () => {
    const [a, b, c] = [await device(), await device(), await device()];
    expect((await call(c, { action: "friends.list" })).status).toBe(404);
    await call(a, { action: "account.create", handle: "ali", name: "Ali", label: "PC" });
    await call(b, { action: "account.create", handle: "can", name: "Can", label: "PC" });

    expect((await call(a, { action: "friends.request", handle: "@Can" })).body).toEqual({ status: "sent" });
    expect((await call(a, { action: "friends.request", handle: "yok_boyle" })).status).toBe(404);
    expect((await call(a, { action: "friends.request", handle: "!!" })).status).toBe(400);
    const incoming = ((await call(b, { action: "friends.list" })).body as { incoming: { id: string }[] }).incoming;
    expect((await call(b, { action: "friends.accept", account: incoming[0].id })).body).toEqual({ ok: true });

    expect((await call(a, { action: "presence.beat", state: "hosting", world: { name: "Ada", players: 1, max: 8 } })).status).toBe(200);
    expect((await call(a, { action: "presence.beat", state: "uyuyor" })).status).toBe(400);
    const list = (await call(b, { action: "friends.list" })).body as { friends: { handle: string; presence: { state: string } | null }[] };
    expect(list.friends).toMatchObject([{ handle: "ali", presence: { state: "hosting" } }]);
    await call(a, { action: "presence.hide" });
    expect(((await call(b, { action: "friends.list" })).body as typeof list).friends[0].presence).toBeNull();

    // Hesap başına sınır uygulanır.
    const body = await b.sign({ action: "friends.request", handle: "ali" });
    const p = await verifyPayload(body, Math.floor(Date.now() / 1000));
    const r = await runAction(p as Payload, body, { db: d, kv, limit: async () => false });
    expect(r).toEqual({ status: 429, body: { error: "rate_limited" } });
  });
});
