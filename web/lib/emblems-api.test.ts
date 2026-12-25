import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createAccount, type Account } from "./accounts.js";
import { runAction, type Payload } from "./account-api.js";
import type { Db } from "./db.js";
import { LIMITS, REPORT_GAP_MS, emblemState, emblemsAt, report, setShelf } from "./emblems-api.js";
import { creditState, playingKey, reconcile } from "./credits.js";
import { meets } from "./cosmetics.js";
import { SPECIALS } from "./emblems-data.js";
import { testDb } from "./testdb.js";
import { MemKv } from "./testkit.js";

describe("kupalar (PGlite)", () => {
  let d: Db;
  let n = 0;
  beforeAll(async () => {
    d = await testDb();
  });
  beforeEach(async () => {
    await d.query("truncate accounts, handle_history, account_trash cascade");
  });
  const make = async (handle: string): Promise<Account & { device: string }> => {
    const device = (n++).toString(16).padStart(64, "0");
    const a = (await createAccount(d, { device, label: "PC", handle, displayName: handle, avatar: "preset:1" })) as Account;
    return { ...a, device };
  };
  const stranger = "f".repeat(64);
  // Her test kendi Redis'i ve saatiyle; `rep` her raporda saati rapor aralığı kadar ilerletir.
  let kv: MemKv;
  let clock: number;
  beforeEach(() => {
    kv = new MemKv();
    clock = Date.parse("2026-12-11T12:00:00+03:00");
  });
  const rep = (me: { id: string; device: string }, body: Record<string, unknown>) => {
    clock += REPORT_GAP_MS;
    return report(d, me.id, me.device, body, { kv, now: clock });
  };
  /** Misafirin kendi cihazı bu dünyada olduğunu söyler (`presence.beat` `play`). */
  const playing = (a: { id: string }, code = "K7M2QX") => kv.set(playingKey(a.id), code);

  test("değer kazanan oyuncunun hesabına yazılır; misafir doğrulanmalı, hesabı olmayan atlanır", async () => {
    const [host, ali, can] = [await make("host"), await make("ali"), await make("can")];
    await playing(ali);
    const r = await rep(host, {
      world: "w1",
      code: "K7M-2QX",
      players: [
        { self: true, stats: { miner: 12, explorer: 3 } },
        { device: ali.device, stats: { miner: 40, warrior: 150 } },
        // Can'ın cihazı bu dünyada olduğunu söylemiyor: ev sahibinin uydurması olabilir.
        { device: can.device, stats: { miner: 30 } },
        { device: stranger, stats: { miner: 999 } },
      ],
    });
    expect(r).toBe("ok");
    expect((await emblemState(d, host.id)).progress).toEqual({ miner: 12, explorer: 3 });
    expect((await emblemState(d, ali.id)).progress).toEqual({ miner: 40, warrior: 150 });
    expect((await emblemState(d, can.id)).progress).toEqual({});
  });

  test("dünya başına en büyük değer tutulur, dünyalar toplanır, değer düşmez", async () => {
    const me = await make("me");
    await rep(me, { world: "a", players: [{ self: true, stats: { miner: 10 } }] });
    await rep(me, { world: "a", players: [{ self: true, stats: { miner: 4 } }] });
    await rep(me, { world: "b", players: [{ self: true, stats: { miner: 5 } }] });
    expect((await emblemState(d, me.id)).progress.miner).toBe(15);
  });

  test("sınırlar: tek raporda en fazla step, yeni dünya da step'ten başlar, günde en fazla day", async () => {
    const me = await make("me");
    await rep(me, { world: "a", players: [{ self: true, stats: { miner: 5 } }] });
    await rep(me, { world: "a", players: [{ self: true, stats: { miner: 5000 } }] });
    expect((await emblemState(d, me.id)).progress.miner).toBe(5 + LIMITS.miner.step);
    await rep(me, { world: "c", players: [{ self: true, stats: { explorer: 10_000_000 } }] });
    expect((await emblemState(d, me.id)).progress.explorer).toBe(LIMITS.explorer.step);
    // Gün boyu her raporda uydurulsa da günlük payı geçmez; ertesi gün kalanı gelir.
    for (let i = 0; i < 40; i++) await rep(me, { world: "c", players: [{ self: true, stats: { explorer: 10_000_000 } }] });
    expect((await emblemState(d, me.id)).progress.explorer).toBe(LIMITS.explorer.day);
    clock += 86_400_000;
    await rep(me, { world: "c", players: [{ self: true, stats: { explorer: 10_000_000 } }] });
    expect((await emblemState(d, me.id)).progress.explorer).toBe(LIMITS.explorer.day + LIMITS.explorer.step);
  });

  test("rapor aralığı: arka arkaya gelen raporun değerleri sonrakine kalır", async () => {
    const me = await make("me");
    await rep(me, { world: "a", players: [{ self: true, stats: { miner: 3 } }] });
    // Aynı anda ikinci rapor (saat ilerlemeden): yok sayılır.
    await report(d, me.id, me.device, { world: "a", players: [{ self: true, stats: { miner: 9 } }] }, { kv, now: clock });
    expect((await emblemState(d, me.id)).progress.miner).toBe(3);
    await rep(me, { world: "a", players: [{ self: true, stats: { miner: 9 } }] });
    expect((await emblemState(d, me.id)).progress.miner).toBe(9);
  });

  test("oyuncudan yalnız oyun kupaları; Cubby kupaları dünyanın sahibine, yalnız doğrulanan misafirler", async () => {
    const [host, ali, can, eda] = [await make("host"), await make("ali"), await make("can"), await make("eda")];
    await playing(ali);
    await playing(can);
    await rep(host, {
      world: "w",
      code: "K7M2QX",
      players: [{ device: ali.device, stats: { crowd: 50, miner: 1 } }, { device: can.device }],
      // Eda'nın cihazı burada olduğunu söylemiyor: sayılmaz.
      host: { crowd: 4, night: 1, guests: [ali.device, can.device, ali.device, host.device, eda.device, stranger] },
    });
    expect((await emblemState(d, ali.id)).progress).toEqual({ miner: 1 });
    // Ev sahibi: farklı arkadaşlar (kendisi ve hesapsız cihaz sayılmaz), ikinci rapor tekrar saymaz.
    await rep(host, { world: "w", code: "K7M2QX", players: [{ device: can.device }], host: { guests: [can.device] } });
    // "Dolu ev": ev sahibi + iki doğrulanmış misafir = en çok 3.
    expect((await emblemState(d, host.id)).progress).toEqual({ crowd: 3, night: 1, host: 2 });
  });

  test("Dolu ev en kalabalık dünyanın değeri, toplam değil", async () => {
    const me = await make("me");
    const [ali, can] = [await make("ali"), await make("can")];
    await playing(ali);
    await playing(can);
    const guests = [{ device: ali.device }, { device: can.device }];
    await rep(me, { world: "a", code: "K7M2QX", players: guests, host: { crowd: 3 } });
    await rep(me, { world: "b", code: "K7M2QX", players: guests.slice(0, 1), host: { crowd: 2 } });
    expect((await emblemState(d, me.id)).progress.crowd).toBe(3);
  });

  test("geçersiz rapor reddedilir", async () => {
    const me = await make("me");
    expect(await rep(me, { world: "../x", players: [] })).toBe("bad_request");
    expect(await rep(me, { world: "a", players: "x" })).toBe("bad_request");
    expect(await rep(me, { world: "a", players: Array(65).fill({ self: true, stats: {} }) })).toBe("bad_request");
    // Bozuk değerler atlanır.
    await rep(me, { world: "a", players: [{ self: true, stats: { miner: -3, warrior: "9", explorer: 2.7 } }] });
    expect((await emblemState(d, me.id)).progress).toEqual({ explorer: 2 });
  });

  test("vitrin yalnız sahip olunan amblemler; İlk 100 kendiliğinden", async () => {
    const me = await make("me");
    expect((await emblemState(d, me.id)).specials).toEqual(["first"]);
    expect(await setShelf(d, me.id, ["miner"])).toBeNull();
    await rep(me, { world: "a", players: [{ self: true, stats: { miner: 1 } }] });
    expect(await setShelf(d, me.id, ["miner", "first", "miner"])).toEqual(["miner", "first"]);
    expect((await emblemState(d, me.id)).shelf).toEqual(["miner", "first"]);
    expect(await setShelf(d, me.id, Array(7).fill("miner"))).toBeNull();
  });

  test("elle verilen rozet ve değişim zamanı", async () => {
    const me = await make("me");
    expect(await emblemsAt(d, me.id)).toBe(0);
    await d.query("insert into emblem_specials (account_id, special) values ($1, 'dev'), ($1, 'bilinmeyen')", [me.id]);
    expect((await emblemState(d, me.id)).specials.sort()).toEqual(["dev", "first"]);
    expect(await emblemsAt(d, me.id)).toBeGreaterThan(0);
  });

  test("tek sahipli rozet: Kurucu ikinci hesaba verilemez", async () => {
    const me = await make("me");
    const other = await make("other");
    const grant = (id: string, special: string) =>
      d.query("insert into emblem_specials (account_id, special) values ($1, $2)", [id, special]);
    await grant(me.id, "founder");
    await expect(grant(other.id, "founder")).rejects.toThrow();
    // Tek sahipli olmayanlar herkese verilebilir.
    await grant(me.id, "dev");
    await grant(other.id, "dev");
    expect((await emblemState(d, me.id)).specials).toContain("founder");
    expect((await emblemState(d, other.id)).specials).not.toContain("founder");
  });

  test("tek sahipli rozetlerin hepsi tekil dizinde", async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync(new URL("../db/006_unique_specials.sql", import.meta.url), "utf8");
    for (const s of SPECIALS.filter((x) => x.unique)) expect(sql).toContain(`'${s.id}'`);
  });

  test("eylemler: report, me, shelf ve friends.list'te emblemsAt", async () => {
    const me = await make("me");
    const deps = { db: d, kv: new MemKv() };
    const call = (action: string, extra: Record<string, unknown> = {}) =>
      runAction({ action, device: me.device, ts: 0, nonce: "x", ...extra } as unknown as Payload, {}, deps);
    const r = await call("emblems.report", { world: "w", players: [{ self: true, stats: { miner: 10 } }] });
    expect(r.status).toBe(200);
    expect((r.body as { progress: Record<string, number> }).progress.miner).toBe(10);
    expect(((await call("emblems.me")).body as { at: number }).at).toBeGreaterThan(0);
    expect((await call("emblems.shelf", { keys: ["miner"] })).body).toEqual({ shelf: ["miner"] });
    expect((await call("emblems.shelf", { keys: ["dragon"] })).status).toBe(400);
    expect(((await call("friends.list")).body as { emblemsAt: number }).emblemsAt).toBeGreaterThan(0);
  });

  test("kuşun rozeti: yalnız doğru kodla, bir kez, 100 CC", async () => {
    const [me, other] = [await make("me"), await make("other")];
    const bird = (code: unknown) =>
      runAction({ action: "emblems.bird", device: me.device, ts: 0, nonce: "x", code } as unknown as Payload, {}, { db: d, kv: new MemKv() });
    for (const bad of [undefined, "", "K7M2QZ", { a: 1 }]) expect((await bird(bad)).status).toBe(400);
    expect((await emblemState(d, me.id)).specials).not.toContain("412");
    const before = (await creditState(d, me.id, await emblemState(d, me.id), clock)).balance;
    const cc = async () => (await d.query("select amount from credit_ledger where account_id = $1::uuid and ref = '412'", [me.id])).map((r) => Number((r as { amount: number }).amount));
    for (const code of ["K7M-2QX", "k7m2qx"]) {
      const r = await bird(code);
      expect(r.status).toBe(200);
      expect((r.body as { specials: string[] }).specials.filter((s) => s === "412")).toHaveLength(1);
      expect(await cc()).toEqual([100]);
    }
    expect((await creditState(d, me.id, await emblemState(d, me.id), clock)).balance).toBeGreaterThanOrEqual(before + 100);
    expect(await setShelf(d, me.id, ["412"])).toEqual(["412"]);
    // Rozeti olmayan onu ne görür ne sergiler.
    expect((await emblemState(d, other.id)).specials).not.toContain("412");
    expect(await setShelf(d, other.id, ["412"])).toBeNull();
  });

  describe("saldırgan gözüyle", () => {
    test("uydurma raporla kupa ve CC basılamaz (dünya adı değiştirerek de)", async () => {
      const me = await make("me");
      const huge = { miner: 1e9, explorer: 1e9, warrior: 1e9, dragon: 1e9, nether: 1e9 };
      for (let i = 0; i < 50; i++) await rep(me, { world: `sahte-${i}`, players: [{ self: true, stats: huge }], host: { crowd: 200, night: 1e9 } });
      const st = await emblemState(d, me.id);
      for (const [id, l] of Object.entries(LIMITS)) if (st.progress[id] !== undefined && id !== "crowd") expect(st.progress[id]).toBeLessThanOrEqual(l.day);
      // Misafir doğrulanmadan "Dolu ev" yalnız ev sahibinin kendisi.
      expect(st.progress.crowd).toBe(1);
      expect(st.progress.dragon).toBe(LIMITS.dragon.day);
      // Kilitli eşya (Ejderha kupası 3. derece) bir günde açılamaz; CC bir günlük gerçek oyun kadar.
      expect(meets({ trophy: "dragon", tier: 3 }, st)).toBe(false);
      await reconcile(d, me.id, st, clock);
      expect((await creditState(d, me.id, st, clock)).balance).toBeLessThan(700);
    });

    test("başkasının hesabına değer ve ev sahibi kupası yazılamaz", async () => {
      const [me, victim] = [await make("me"), await make("victim")];
      await rep(me, {
        world: "w",
        code: "K7M2QX",
        players: [{ device: victim.device, stats: { miner: 50 } }],
        host: { guests: [victim.device] },
      });
      expect((await emblemState(d, victim.id)).progress).toEqual({});
      expect((await emblemState(d, me.id)).progress.host).toBeUndefined();
    });

    test("uygulama yolu: emblems.report eylemi de sınırlı", async () => {
      const me = await make("me");
      const deps = { db: d, kv: new MemKv() };
      const r = await runAction(
        { action: "emblems.report", device: me.device, ts: 0, nonce: "x", world: "w", players: [{ self: true, stats: { dragon: 99 } }] } as unknown as Payload,
        {},
        deps,
      );
      expect((r.body as { progress: Record<string, number> }).progress.dragon).toBe(LIMITS.dragon.step);
    });
  });
});
