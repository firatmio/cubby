import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createAccount, type Account } from "./accounts.js";
import { runAction, type Payload } from "./account-api.js";
import type { Db } from "./db.js";
import { LIMITS, emblemState, emblemsAt, report, setShelf } from "./emblems-api.js";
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
    await d.query("truncate accounts, handle_history cascade");
  });
  const make = async (handle: string): Promise<Account & { device: string }> => {
    const device = (n++).toString(16).padStart(64, "0");
    const a = (await createAccount(d, { device, label: "PC", handle, displayName: handle, avatar: "preset:1" })) as Account;
    return { ...a, device };
  };
  const stranger = "f".repeat(64);

  test("değer kazanan oyuncunun hesabına yazılır, hesabı olmayan atlanır", async () => {
    const [host, ali] = [await make("host"), await make("ali")];
    const r = await report(d, host.id, host.device, {
      world: "w1",
      players: [
        { self: true, stats: { miner: 12, explorer: 3 } },
        { device: ali.device, stats: { miner: 40, warrior: 150 } },
        { device: stranger, stats: { miner: 999 } },
      ],
    });
    expect(r).toBe("ok");
    expect((await emblemState(d, host.id)).progress).toEqual({ miner: 12, explorer: 3 });
    expect((await emblemState(d, ali.id)).progress).toEqual({ miner: 40, warrior: 150 });
  });

  test("dünya başına en büyük değer tutulur, dünyalar toplanır, değer düşmez", async () => {
    const me = await make("me");
    await report(d, me.id, me.device, { world: "a", players: [{ self: true, stats: { miner: 10 } }] });
    await report(d, me.id, me.device, { world: "a", players: [{ self: true, stats: { miner: 4 } }] });
    await report(d, me.id, me.device, { world: "b", players: [{ self: true, stats: { miner: 5 } }] });
    expect((await emblemState(d, me.id)).progress.miner).toBe(15);
  });

  test("akıl sınırı: tek raporda en fazla artış ve en büyük değer", async () => {
    const me = await make("me");
    await report(d, me.id, me.device, { world: "a", players: [{ self: true, stats: { dragon: 5 } }] });
    await report(d, me.id, me.device, { world: "a", players: [{ self: true, stats: { dragon: 5000 } }] });
    expect((await emblemState(d, me.id)).progress.dragon).toBe(5 + LIMITS.dragon.step);
    await report(d, me.id, me.device, { world: "c", players: [{ self: true, stats: { explorer: 10_000_000 } }] });
    expect((await emblemState(d, me.id)).progress.explorer).toBe(LIMITS.explorer.max);
  });

  test("oyuncudan yalnız oyun kupaları; Cubby kupaları dünyanın sahibine", async () => {
    const [host, ali, can] = [await make("host"), await make("ali"), await make("can")];
    await report(d, host.id, host.device, {
      world: "w",
      players: [{ device: ali.device, stats: { crowd: 50, miner: 1 } }],
      host: { crowd: 4, night: 1, guests: [ali.device, can.device, ali.device, host.device, stranger] },
    });
    expect((await emblemState(d, ali.id)).progress).toEqual({ miner: 1 });
    // Ev sahibi: farklı arkadaşlar (kendisi ve hesapsız cihaz sayılmaz), ikinci rapor tekrar saymaz.
    await report(d, host.id, host.device, { world: "w", host: { guests: [can.device] } });
    expect((await emblemState(d, host.id)).progress).toEqual({ crowd: 4, night: 1, host: 2 });
  });

  test("Dolu ev en kalabalık dünyanın değeri, toplam değil", async () => {
    const me = await make("me");
    await report(d, me.id, me.device, { world: "a", host: { crowd: 5 } });
    await report(d, me.id, me.device, { world: "b", host: { crowd: 3 } });
    expect((await emblemState(d, me.id)).progress.crowd).toBe(5);
  });

  test("geçersiz rapor reddedilir", async () => {
    const me = await make("me");
    expect(await report(d, me.id, me.device, { world: "../x", players: [] })).toBe("bad_request");
    expect(await report(d, me.id, me.device, { world: "a", players: "x" })).toBe("bad_request");
    expect(await report(d, me.id, me.device, { world: "a", players: Array(65).fill({ self: true, stats: {} }) })).toBe("bad_request");
    // Bozuk değerler atlanır.
    await report(d, me.id, me.device, { world: "a", players: [{ self: true, stats: { miner: -3, warrior: "9", explorer: 2.7 } }] });
    expect((await emblemState(d, me.id)).progress).toEqual({ explorer: 2 });
  });

  test("vitrin yalnız sahip olunan amblemler; İlk 100 kendiliğinden", async () => {
    const me = await make("me");
    expect((await emblemState(d, me.id)).specials).toEqual(["first"]);
    expect(await setShelf(d, me.id, ["miner"])).toBeNull();
    await report(d, me.id, me.device, { world: "a", players: [{ self: true, stats: { miner: 1 } }] });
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
});
