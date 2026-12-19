import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { runAction, type Payload } from "./account-api.js";
import { accountByDevice, createAccount, deleteAccount, type Account } from "./accounts.js";
import type { Db } from "./db.js";
import { addLogin, mergeAccounts } from "./logins.js";
import { verifyPayload } from "./signed.js";
import { testDb } from "./testdb.js";
import { MemKv, device } from "./testkit.js";
import { restorableByDevice, restorableByLogin, restoreAccount } from "./trash.js";

let d: Db;
let kv: MemKv;

beforeAll(async () => {
  d = await testDb();
});
beforeEach(async () => {
  await d.query("truncate accounts, handle_history, sessions, account_trash cascade");
  kv = new MemKv();
});

const dev = (c: string) => c.repeat(64);
const make = (key: string, handle: string) =>
  createAccount(d, { device: key, label: "Masaüstü", handle, displayName: handle, avatar: "preset:1" }) as Promise<Account>;

type Dev = Awaited<ReturnType<typeof device>>;
const call = async (dv: Dev, fields: Record<string, unknown>) => {
  const body = await dv.sign(fields);
  const p = await verifyPayload(body, Math.floor(Date.now() / 1000));
  if (typeof p === "string") throw new Error(p);
  return runAction(p as Payload, body, { db: d, kv });
};
const data = (r: Awaited<ReturnType<typeof call>>) => r.body as Record<string, any>;

/** Kupa, CC (kazanç + alış), özel rozet, arkadaş, istek, ortak oyun ve giriş: geri gelmesi gereken her şey. */
async function fill(me: string, friend: string, gone: string) {
  await d.query(`insert into emblem_progress (account_id, trophy, world, value) values ($1, 'miner', 'w1', 500)`, [me]);
  await d.query(`insert into emblem_specials (account_id, special) values ($1, 'tester')`, [me]);
  await d.query(`insert into credit_ledger (account_id, amount, reason, ref) values ($1, 100, 'tier', 'miner:1')`, [me]);
  await d.query(`insert into credit_ledger (account_id, amount, reason, ref) values ($1, -80, 'buy', 'frame.gold')`, [me]);
  await d.query(`insert into credit_ledger (account_id, amount, reason, ref) values ($1, 30, 'quest', 'w:daily')`, [me]);
  for (const other of [friend, gone]) {
    const [a, b] = me < other ? [me, other] : [other, me];
    await d.query(`insert into friendships (a, b) values ($1, $2)`, [a, b]);
    await d.query(`insert into play_partners (account_id, partner_id, day) values ($1, $2, '2026-12-10')`, [me, other]);
  }
  await d.query(`insert into friend_requests (from_id, to_id) values ($1, $2)`, [gone, me]);
  await d.query(`update accounts set equipped = '{"frame":"frame.gold"}' where id = $1`, [me]);
  await addLogin(d, me, "google", "g-123", "Fırat");
}

describe("silinen hesap", () => {
  test("uygulamadan silinir, aynı cihazdan her şeyiyle geri gelir", async () => {
    const pc = await device();
    const created = data(await call(pc, { action: "account.create", handle: "firat", name: "Fırat", avatar: "preset:2", label: "Masaüstü" }));
    const me = created.account.id as string;
    const friend = (await make(dev("b"), "ali")).id;
    const gone = (await make(dev("c"), "eda")).id;
    await fill(me, friend, gone);
    const before = await d.query(`select credits, created_at from accounts where id = $1`, [me]);
    expect(before[0].credits).toBe(50);

    expect(data(await call(pc, { action: "account.delete" })).account).toBeNull();
    const log = await d.query<{ via: string; device: string; handle: string }>(`select via, device, handle from account_trash`);
    expect(log).toEqual([{ via: "app", device: pc.id, handle: "firat" }]);

    // Arada arkadaşlardan biri de hesabını siler: onunla ilgili satırlar geri gelmez.
    await deleteAccount(d, gone, "web");

    const me1 = data(await call(pc, { action: "account.me" }));
    expect(me1.account).toBeNull();
    expect(me1.restorable).toMatchObject({ handle: "firat", displayName: "Fırat" });

    const back = data(await call(pc, { action: "account.restore" }));
    expect(back.account).toMatchObject({ id: me, handle: "firat", displayName: "Fırat", avatar: "preset:2" });
    expect(back.account.equipped).toEqual({ frame: "frame.gold" });
    const after = await d.query(`select credits, created_at from accounts where id = $1`, [me]);
    expect(after).toEqual(before);
    const n = async (q: string) => Number((await d.query<{ n: number }>(`select count(*)::int as n from ${q}`, [me]))[0].n);
    expect(await n(`credit_ledger where account_id = $1`)).toBe(3);
    expect(await n(`emblem_progress where account_id = $1 and value = 500`)).toBe(1);
    expect(await n(`emblem_specials where account_id = $1`)).toBe(1);
    expect(await n(`friendships where a = $1 or b = $1`)).toBe(1);
    expect(await n(`play_partners where account_id = $1`)).toBe(1);
    expect(await n(`friend_requests where to_id = $1`)).toBe(0);
    expect(await n(`logins where account_id = $1 and kind = 'google'`)).toBe(1);
    expect((await accountByDevice(d, pc.id))?.id).toBe(me);

    // Bir kez geri gelir; kopya boşaltılır, kayıt kalır.
    expect(await restorableByDevice(d, pc.id)).toBeNull();
    const rows = await d.query<{ restored: boolean; data: unknown }>(`select restored_at is not null as restored, data from account_trash where account_id = $1`, [me]);
    expect(rows).toEqual([{ restored: true, data: null }]);
    expect((await call(pc, { action: "account.restore" })).status).toBe(409);
  });

  test("aynı girişle (Google) bulunur; 30 gün geçince bulunmaz, kayıt kalır", async () => {
    const a = await make(dev("a"), "firat");
    await addLogin(d, a.id, "google", "g-1", "Fırat");
    await deleteAccount(d, a.id, "web");
    expect(await restorableByLogin(d, "google", "g-1")).toMatchObject({ handle: "firat" });
    expect(await restorableByLogin(d, "discord", "g-1")).toBeNull();

    await d.query(`update account_trash set deleted_at = now() - interval '31 days'`);
    expect(await restorableByLogin(d, "google", "g-1")).toBeNull();
    // Sonraki silme süresi geçenleri boşaltır; kim, ne zaman, nereden kalır, ad ve içerik gider.
    await deleteAccount(d, (await make(dev("b"), "ali")).id, "app");
    const old = await d.query(`select account_id, via, handle, data, logins, purged_at is not null as purged from account_trash where account_id = $1`, [a.id]);
    expect(old).toEqual([{ account_id: a.id, via: "web", handle: "", data: null, logins: null, purged: true }]);
  });

  test("ad bu arada alındıysa boştaki benzer ad verilir", async () => {
    const a = await make(dev("a"), "firat");
    await deleteAccount(d, a.id, "app");
    // Ayrılmış ad normalde alınamaz; elle (eski sürüm, yedekten taşıma) alınmış olsun.
    await d.query(`insert into accounts (handle, display_name) values ('firat', 'Başkası')`);
    const r = await restorableByDevice(d, dev("a"));
    const back = await restoreAccount(d, r!.trashId);
    expect(back).toEqual({ accountId: a.id, handle: "firat_2" });
  });

  test("birleştirmede düşen hesap kaydedilir ama kendi kendine geri getirilmez", async () => {
    const keep = await make(dev("a"), "firat");
    const drop = await make(dev("b"), "firat_web");
    await d.query(`insert into emblem_specials (account_id, special) values ($1, 'tester')`, [drop.id]);
    await mergeAccounts(d, keep.id, drop.id);
    expect((await accountByDevice(d, dev("b")))?.id).toBe(keep.id);
    const log = await d.query<{ via: string; specials: number }>(
      `select via, jsonb_array_length(data->'emblem_specials')::int as specials from account_trash where account_id = $1`,
      [drop.id],
    );
    expect(log).toEqual([{ via: "merge", specials: 1 }]);
    expect(await restorableByDevice(d, dev("b"))).toBeNull();
  });
});
