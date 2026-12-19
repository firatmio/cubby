import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createAccount, type Account } from "./accounts.js";
import { runAction, type Payload } from "./account-api.js";
import { DAILY, PLAY_DAY_CAP, SPECIAL_CC, TIER_CC, dayOf, weekOf, weeklyQuests, WEEKLY_COUNT } from "./credits-data.js";
import { buy, creditState, equip, playingKey, reconcile, reportPlay } from "./credits.js";
import { cleanEquipped, frameSvg, onSale } from "./cosmetics.js";
import { FRAMES, SKINS } from "./cosmetics-data.js";
import type { Db } from "./db.js";
import type { EmblemState } from "./emblems.js";
import { report } from "./emblems-api.js";
import { testDb } from "./testdb.js";
import { MemKv } from "./testkit.js";

const none: EmblemState = { progress: {}, specials: [], shelf: [] };
const NOW = Date.parse("2026-12-10T12:00:00+03:00");

describe("Cubby Kredisi (PGlite)", () => {
  let d: Db;
  let kv: MemKv;
  let n = 0;
  beforeAll(async () => {
    d = await testDb();
  });
  beforeEach(async () => {
    await d.query("truncate accounts, handle_history, account_trash cascade");
    kv = new MemKv();
  });
  const make = async (handle: string): Promise<Account & { device: string }> => {
    const device = (n++).toString(16).padStart(64, "0");
    const a = (await createAccount(d, { device, label: "PC", handle, displayName: handle, avatar: "preset:1" })) as Account;
    return { ...a, device };
  };
  const balance = async (id: string) => (await creditState(d, id, none, NOW)).balance;
  const give = (id: string, amount: number, ref: string) =>
    d.query("insert into credit_ledger (account_id, amount, reason, ref) values ($1, $2, 'test', $3)", [id, amount, ref]);

  test("kupa dereceleri ve rozetler bir kez yazılır; ilk uzlaştırma geçmişe", async () => {
    const me = await make("me");
    const s: EmblemState = { progress: { miner: 100 }, specials: ["tester"], shelf: [] }; // Madenci Altın (0,1,2)
    await reconcile(d, me.id, s, NOW);
    await reconcile(d, me.id, s, NOW);
    expect(await balance(me.id)).toBe(TIER_CC[0] + TIER_CC[1] + TIER_CC[2] + SPECIAL_CC);
    // Eski dereceler "bu hafta derece atla"yı doldurmaz ve yeni kazanç gibi görünmez.
    const st = await creditState(d, me.id, s, NOW);
    expect(st.recent.every((r) => r.at === 0)).toBe(true);
    // Sonra gelen derece bugüne yazılır.
    await reconcile(d, me.id, { ...s, progress: { miner: 500 } }, NOW);
    const after = await creditState(d, me.id, s, NOW);
    const tier = after.recent.find((r) => r.reason === "tier" && r.ref === "miner:3");
    expect(tier).toMatchObject({ amount: TIER_CC[3] });
    expect(tier!.at).toBeGreaterThan(0);
  });

  test("alım: bakiye, sahiplik, koşul; aynı eşya iki kez alınamaz", async () => {
    const me = await make("me");
    expect(await buy(d, me.id, "frame.stone", none)).toBe("poor");
    await give(me.id, 100, "a");
    expect(await buy(d, me.id, "frame.nope", none)).toBe("unknown");
    expect(await buy(d, me.id, "title.dragon", none)).toBe("locked");
    expect(await buy(d, me.id, "frame.stone", none)).toBe("ok");
    expect(await buy(d, me.id, "frame.stone", none)).toBe("owned");
    expect(await balance(me.id)).toBe(80);
    expect(await buy(d, me.id, "frame.iron", none)).toBe("ok"); // 80 - 50
    expect(await buy(d, me.id, "color.red", none)).toBe("ok"); // 30 - 30
    expect(await balance(me.id)).toBe(0);
    expect(await buy(d, me.id, "color.aqua", none)).toBe("poor");
  });

  test("aynı anda iki alım bakiyeyi eksiye düşüremez", async () => {
    const me = await make("me");
    await give(me.id, 60, "a");
    const r = await Promise.all([buy(d, me.id, "frame.iron", none), buy(d, me.id, "color.red", none), buy(d, me.id, "color.aqua", none)]);
    expect(await balance(me.id)).toBeGreaterThanOrEqual(0);
    expect(r.filter((x) => x === "ok").length).toBeLessThanOrEqual(2);
  });

  test("giyme: yalnız sahip olunan, yuvasına uyan; bedava rozet çerçevesi koşulla", async () => {
    const me = await make("me");
    expect(await equip(d, me.id, "frame", "frame.stone", none)).toBeNull();
    await give(me.id, 20, "a");
    await buy(d, me.id, "frame.stone", none);
    expect(await equip(d, me.id, "color", "frame.stone", none)).toBeNull();
    expect(await equip(d, me.id, "frame", "frame.stone", none)).toEqual({ frame: "frame.stone" });
    expect(await equip(d, me.id, "frame", "frame.dev", none)).toBeNull();
    const dev = { ...none, specials: ["dev"] };
    expect(await equip(d, me.id, "frame", "frame.dev", dev)).toEqual({ frame: "frame.dev" });
    expect((await creditState(d, me.id, dev, NOW)).owned).toContain("frame.dev");
    expect(await equip(d, me.id, "frame", null, dev)).toEqual({});
  });

  test("oynama: misafirin kendi cihazı aynı kodda değilse sayılmaz", async () => {
    const [host, ali] = [await make("host"), await make("ali")];
    await reportPlay(d, kv, host.id, "w", "K7M2QX", [{ account: host.id, minutes: 10 }, { account: ali.id, minutes: 10 }], NOW);
    expect((await creditState(d, ali.id, none, NOW)).today.minutes).toBe(0);
    await kv.set(playingKey(ali.id), "AAAAAA");
    await reportPlay(d, kv, host.id, "w", "K7M2QX", [{ account: host.id, minutes: 10 }, { account: ali.id, minutes: 10 }], NOW + 600_000);
    expect((await creditState(d, ali.id, none, NOW)).today.minutes).toBe(0);
    await kv.set(playingKey(ali.id), "K7M2QX");
    await reportPlay(d, kv, host.id, "w", "K7M2QX", [{ account: host.id, minutes: 10 }, { account: ali.id, minutes: 10 }], NOW + 1_200_000);
    expect((await creditState(d, ali.id, none, NOW)).today).toEqual({ minutes: 10, cc: 1 });
    expect((await creditState(d, host.id, none, NOW)).today).toEqual({ minutes: 10, cc: 1 });
  });

  test("oynama: tek başına yazılmaz; geçen süreyi ve günlük sınırı aşmaz", async () => {
    const [host, ali] = [await make("host"), await make("ali")];
    await reportPlay(d, kv, host.id, "w", "K7M2QX", [{ account: host.id, minutes: 10 }], NOW);
    expect((await creditState(d, host.id, none, NOW)).today.minutes).toBe(0);
    await kv.set(playingKey(ali.id), "K7M2QX");
    // Bir dakika sonra 60 dakika: en çok 1 (+ yuvarlama).
    await reportPlay(d, kv, host.id, "w", "K7M2QX", [{ account: host.id, minutes: 60 }, { account: ali.id, minutes: 60 }], NOW + 60_000);
    expect((await creditState(d, ali.id, none, NOW)).today.minutes).toBe(1);
    let t = NOW + 60_000;
    for (let i = 0; i < 40; i++) {
      t += 15 * 60_000;
      await reportPlay(d, kv, host.id, "w", "K7M2QX", [{ account: host.id, minutes: 15 }, { account: ali.id, minutes: 15 }], t);
    }
    expect((await creditState(d, ali.id, none, t)).today.cc).toBe(PLAY_DAY_CAP);
    expect(await balance(ali.id)).toBe(PLAY_DAY_CAP);
  });

  test("görevler: günlük ve haftalık bir kez ödenir", async () => {
    const [host, ali] = [await make("host"), await make("ali")];
    await kv.set(playingKey(ali.id), "K7M2QX");
    let t = NOW;
    for (let i = 0; i < 3; i++) {
      t += 15 * 60_000;
      await reportPlay(d, kv, host.id, "w", "K7M2QX", [{ account: host.id, minutes: 15 }, { account: ali.id, minutes: 15 }], t);
    }
    const q = (await creditState(d, ali.id, none, t)).quests;
    expect(q[0]).toMatchObject({ id: DAILY.id, scope: "daily", done: true });
    await reconcile(d, ali.id, none, t);
    await reconcile(d, ali.id, none, t);
    const st = await creditState(d, ali.id, none, t);
    const daily = st.recent.filter((r) => r.reason === "quest" && r.ref === `${dayOf(t)}:daily`);
    expect(daily.length).toBe(1);
    // Ev sahibi "dünyanda arkadaş ağırla"yı doldurdu (haftaya düştüyse ödenir).
    const hq = (await creditState(d, host.id, none, t)).quests.find((x) => x.id === "host1");
    if (hq) expect(hq.done).toBe(true);
  });

  test("emblems.report: play ve code ile süre yazılır", async () => {
    const [host, ali] = [await make("host"), await make("ali")];
    await kv.set(playingKey(ali.id), "K7M2QX");
    const r = await report(d, host.id, host.device, { world: "w1", code: "k7m-2qx", players: [{ self: true, play: 5 }, { device: ali.device, play: 5 }] }, { kv, now: NOW });
    expect(r).toBe("ok");
    expect((await creditState(d, ali.id, none, NOW)).today.minutes).toBe(5);
  });

  test("credits.me, cosmetics.buy ve equip eylemleri", async () => {
    const me = await make("me");
    await give(me.id, 200, "a");
    const call = (action: string, extra: Record<string, unknown> = {}) =>
      runAction({ v: 1, action, device: me.device, t: 0, nonce: "x", ...extra } as Payload, {}, { db: d, kv });
    expect((await call("credits.me")).status).toBe(200);
    expect((await call("cosmetics.buy", { id: "frame.gold" })).status).toBe(200);
    const eq = await call("cosmetics.equip", { slot: "frame", id: "frame.gold" });
    expect((eq.body as { equipped: unknown }).equipped).toEqual({ frame: "frame.gold" });
    expect((await call("cosmetics.buy", { id: "frame.gold" })).status).toBe(409);
    const meRes = await call("account.me");
    expect((meRes.body as { account: Account }).account.equipped).toEqual({ frame: "frame.gold" });
  });

  test("süreli satış: süre dışında alınamaz, alanlarda kalır", async () => {
    const me = await make("me");
    await give(me.id, 1000, "a");
    const before = Date.parse("2026-12-14T23:59:00+03:00");
    const first = Date.parse("2026-12-15T00:00:00+03:00");
    const last = Date.parse("2027-01-15T23:59:00+03:00");
    const after = Date.parse("2027-01-16T00:00:00+03:00");
    expect(await buy(d, me.id, "skin.frost", none, before)).toBe("closed");
    expect(await buy(d, me.id, "skin.frost", none, after)).toBe("closed");
    expect(await buy(d, me.id, "skin.frost", none, first)).toBe("ok");
    expect(await buy(d, me.id, "skin.frost", none, last)).toBe("owned");
    expect(await buy(d, me.id, "skin.frost", none, after)).toBe("owned");
    expect(await equip(d, me.id, "skin", "skin.frost", none)).toEqual({ skin: "skin.frost" });
  });

  test("etkinlik görevi: ödül bir kez, yalnız etkinlik süresince; satılmaz", async () => {
    const me = await make("me");
    const friend = await make("friend");
    await give(me.id, 1000, "a");
    const inEvent = Date.parse("2026-12-20T12:00:00+03:00");
    expect(await buy(d, me.id, "cape.snow", none, inEvent)).toBe("locked");
    expect(await equip(d, me.id, "cape", "cape.snow", none)).toBeNull();
    // Etkinlikten önce oynanan sayılmaz.
    await d.query("insert into play_days (account_id, day, minutes) values ($1, '2026-12-10', 600)", [me.id]);
    await reconcile(d, me.id, none, inEvent);
    let st = await creditState(d, me.id, none, inEvent);
    expect(st.events[0]).toMatchObject({ id: "winter-2026", quest: { progress: 0, done: false } });
    expect(st.owned).not.toContain("cape.snow");
    for (const day of ["2026-12-16", "2026-12-18"]) {
      await d.query("insert into play_days (account_id, day, minutes) values ($1, $2, 150)", [me.id, day]);
      await d.query("insert into play_partners (account_id, partner_id, day, host) values ($1, $2, $3, false)", [me.id, friend.id, day]);
    }
    await reconcile(d, me.id, none, inEvent);
    await reconcile(d, me.id, none, inEvent);
    st = await creditState(d, me.id, none, inEvent);
    expect(st.owned).toContain("cape.snow");
    const grants = st.recent.filter((r) => r.reason === "grant" && r.ref === "cape.snow");
    expect(grants).toHaveLength(1);
    expect(grants[0].amount).toBe(0);
    expect(await equip(d, me.id, "cape", "cape.snow", none)).toEqual({ cape: "cape.snow" });
    // Etkinlik bitince başkasına verilmez.
    const late = await make("late");
    await d.query("insert into play_days (account_id, day, minutes) values ($1, '2027-01-10', 400)", [late.id]);
    await reconcile(d, late.id, none, Date.parse("2027-01-20T12:00:00+03:00"));
    expect((await creditState(d, late.id, none, Date.parse("2027-01-20T12:00:00+03:00"))).owned).not.toContain("cape.snow");
  });
});

describe("görevler ve çizim", () => {
  test("haftanın görevleri herkese aynı, türleri farklı", () => {
    const w = weekOf(NOW);
    expect(w).toBe("2026-W50");
    const a = weeklyQuests(w);
    expect(a).toEqual(weeklyQuests(w));
    expect(a.length).toBe(WEEKLY_COUNT);
    expect(new Set(a.map((q) => q.kind)).size).toBe(WEEKLY_COUNT);
  });

  test("hafta ve gün Türkiye saatiyle", () => {
    expect(dayOf(Date.parse("2026-12-10T22:30:00Z"))).toBe("2026-12-11");
    expect(weekOf(Date.parse("2027-01-01T12:00:00Z"))).toBe("2026-W53");
  });

  test("skin ve pelerin yuvaları tanınır; satış günleri iki uç dahil", () => {
    expect(cleanEquipped({ skin: "skin.sprout", cape: "cape.cubby", frame: "cape.cubby" })).toEqual({ skin: "skin.sprout", cape: "cape.cubby" });
    const frost = SKINS.find((s) => s.id === "skin.frost")!;
    expect(onSale(frost, Date.parse("2026-12-15T00:00:00+03:00"))).toBe(true);
    expect(onSale(frost, Date.parse("2026-12-14T23:59:59+03:00"))).toBe(false);
    expect(onSale(SKINS[0], 0)).toBe(true);
  });

  test("giyilenler temizlenir; çerçeve SVG'si kimlikleri ayırır", () => {
    expect(cleanEquipped({ frame: "frame.gold", color: "frame.gold", title: "x", extra: 1 })).toEqual({ frame: "frame.gold" });
    expect(cleanEquipped(null)).toEqual({});
    const svg = frameSvg(FRAMES[4], "u1");
    expect(svg).toContain('id="cf-u1"');
    expect(svg.startsWith("<svg")).toBe(true);
  });
});
