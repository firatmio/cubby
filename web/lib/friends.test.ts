import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createAccount, deleteAccount, type Account } from "./accounts.js";
import { hashOwner } from "./code.js";
import type { Db } from "./db.js";
import {
  INVITE_TTL,
  MAX_OUTGOING,
  acceptRequest,
  areFriends,
  cancelRequest,
  declineRequest,
  dismissInvite,
  friendsOf,
  hidePresence,
  parsePresence,
  profileFriends,
  relation,
  removeFriend,
  requestFriend,
  sendInvite,
  setPresence,
  suggestions,
  type Person,
} from "./friends.js";
import { inviteKey, type InviteRecord } from "./store.js";
import { testDb } from "./testdb.js";
import { MemKv } from "./testkit.js";

const T = 1_800_000_000;

describe("arkadaşlar (PGlite)", () => {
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
  const make = async (handle: string): Promise<Account> => {
    const dev = (n++).toString(16).padStart(64, "0");
    return (await createAccount(d, { device: dev, label: "PC", handle, displayName: handle.toUpperCase(), avatar: "preset:1" })) as Account;
  };
  const asPerson = (a: Account): Person => ({ id: a.id, handle: a.handle, name: a.displayName, avatar: "/heads/preset-1.png" });

  test("istek, kabul, kaldır", async () => {
    const [ali, can] = [await make("ali"), await make("can")];
    expect(await requestFriend(d, ali.id, "can")).toBe("sent");
    expect(await requestFriend(d, ali.id, "can")).toBe("sent");
    expect(await relation(d, ali.id, can.id)).toBe("sent");
    expect(await relation(d, can.id, ali.id)).toBe("received");

    const v = await friendsOf(d, kv, can.id, T);
    expect(v.incoming.map((p) => p.handle)).toEqual(["ali"]);
    expect((await friendsOf(d, kv, ali.id, T)).outgoing.map((p) => p.handle)).toEqual(["can"]);

    expect(await acceptRequest(d, can.id, ali.id)).toBe("ok");
    expect(await areFriends(d, ali.id, can.id)).toBe(true);
    expect(await relation(d, ali.id, can.id)).toBe("friends");
    expect((await friendsOf(d, kv, can.id, T)).incoming).toEqual([]);
    expect((await friendsOf(d, kv, ali.id, T)).friends.map((p) => p.handle)).toEqual(["can"]);
    expect(await requestFriend(d, ali.id, "can")).toBe("already");

    expect(await removeFriend(d, kv, can.id, ali.id)).toBe(true);
    expect(await areFriends(d, ali.id, can.id)).toBe(false);
    expect(await removeFriend(d, kv, can.id, ali.id)).toBe(false);
  });

  test("profil özeti: arkadaş sayısı ve ortak arkadaşlar", async () => {
    const [ali, can, ece, mert] = [await make("ali"), await make("can"), await make("ece"), await make("mert")];
    const friend = async (x: Account, y: Account) => {
      await requestFriend(d, x.id, y.handle);
      await acceptRequest(d, y.id, x.id);
    };
    await friend(ali, ece);
    await friend(ali, mert);
    await friend(can, ece);
    const v = await profileFriends(d, ali.id, can.id);
    expect(v.count).toBe(2);
    expect(v.mutual.map((p) => p.handle)).toEqual(["ece"]);
    expect(v.mutualCount).toBe(1);
    // Kendi profilinde ve girişsizken ortak arkadaş yok.
    expect((await profileFriends(d, ali.id, ali.id)).mutual).toEqual([]);
    expect(await profileFriends(d, can.id, null)).toEqual({ count: 1, mutual: [], mutualCount: 0 });
  });

  test("karşılıklı istek kendiliğinden kabul; kendine, olmayana istek", async () => {
    const [ali, can] = [await make("ali"), await make("can")];
    await requestFriend(d, ali.id, "can");
    expect(await requestFriend(d, can.id, "ali")).toBe("accepted");
    expect(await areFriends(d, ali.id, can.id)).toBe(true);
    expect((await friendsOf(d, kv, ali.id, T)).outgoing).toEqual([]);
    expect(await requestFriend(d, ali.id, "ali")).toBe("self");
    expect(await requestFriend(d, ali.id, "yok_boyle")).toBe("not_found");
  });

  test("ret ve iptal; bozuk kimlik", async () => {
    const [ali, can] = [await make("ali"), await make("can")];
    await requestFriend(d, ali.id, "can");
    expect(await declineRequest(d, can.id, ali.id)).toBe(true);
    expect(await relation(d, ali.id, can.id)).toBe("none");
    await requestFriend(d, ali.id, "can");
    expect(await cancelRequest(d, ali.id, can.id)).toBe(true);
    expect(await cancelRequest(d, ali.id, can.id)).toBe(false);
    expect(await acceptRequest(d, can.id, ali.id)).toBe("not_found");
    expect(await acceptRequest(d, can.id, "x'; drop table accounts")).toBe("not_found");
  });

  test("giden istek sınırı", async () => {
    const ali = await make("ali");
    for (let i = 0; i < MAX_OUTGOING; i++) {
      await make(`k${i}`);
      expect(await requestFriend(d, ali.id, `k${i}`)).toBe("sent");
    }
    await make("son");
    expect(await requestFriend(d, ali.id, "son")).toBe("too_many");
  });

  test("durum yalnız arkadaşlara görünür, gizlenebilir", async () => {
    const [ali, can, eda] = [await make("ali"), await make("can"), await make("eda")];
    await requestFriend(d, ali.id, "can");
    await acceptRequest(d, can.id, ali.id);
    const p = parsePresence("hosting", { name: "Ada", code: "k7m-2qx", players: 2, max: 10 }, T)!;
    expect(p).toEqual({ state: "hosting", world: { name: "Ada", code: "K7M2QX", players: 2, max: 10 }, at: T });
    await setPresence(kv, ali.id, p);
    expect((await friendsOf(d, kv, can.id, T)).friends[0].presence).toEqual(p);
    // Arkadaşı olmayan ali'yi listesinde hiç görmez.
    expect((await friendsOf(d, kv, eda.id, T)).friends).toEqual([]);
    await hidePresence(kv, ali.id);
    expect((await friendsOf(d, kv, can.id, T)).friends[0].presence).toBeNull();
  });

  test("durum doğrulaması", () => {
    expect(parsePresence("online", undefined, T)).toEqual({ state: "online", at: T });
    expect(parsePresence("online", undefined, T, "Selin_42")).toEqual({ state: "online", player: "Selin_42", at: T });
    // Geçersiz ad yok sayılır.
    expect(parsePresence("online", undefined, T, "a b<script>")).toEqual({ state: "online", at: T });
    expect(parsePresence("playing", { name: "Ada", players: 1, max: 5 }, T, "x".repeat(17))?.player).toBeUndefined();
    expect(parsePresence("playing", { name: "Ada", players: 1, max: 5 }, T)?.world).toEqual({ name: "Ada", players: 1, max: 5 });
    expect(parsePresence("hosting", null, T)).toBeNull();
    expect(parsePresence("hosting", { name: "", players: 1, max: 5 }, T)).toBeNull();
    expect(parsePresence("hosting", { name: "Ada", players: -1, max: 5 }, T)).toBeNull();
    expect(parsePresence("hosting", { name: "Ada", code: "??", players: 1, max: 5 }, T)).toBeNull();
    expect(parsePresence("away", undefined, T)).toBeNull();
  });

  test("davet: yalnız arkadaşa, yalnız kendi koduyla; tekrar etmez; kapatılır, süresi dolar", async () => {
    const [ali, can, eda] = [await make("ali"), await make("can"), await make("eda")];
    await requestFriend(d, ali.id, "can");
    await acceptRequest(d, can.id, ali.id);
    const rec: InviteRecord = {
      invite: "uzun",
      ownerHash: await hashOwner("sahip"),
      name: "Ada",
      loader: "vanilla",
      mc: "1.21.1",
      loaderVersion: null,
      createdAt: 0,
    };
    await kv.set(inviteKey("K7M2QX"), rec);
    const me = asPerson(ali);

    expect(await sendInvite(d, kv, me, eda.id, "K7M2QX", "sahip", T)).toBe("not_friend");
    expect(await sendInvite(d, kv, me, can.id, "K7M2QX", "baska", T)).toBe("forbidden");
    expect(await sendInvite(d, kv, me, can.id, "AAAAAA", "sahip", T)).toBe("not_found");
    expect(await sendInvite(d, kv, me, can.id, "K7M2QX", "sahip", T)).toBe("ok");
    expect(await sendInvite(d, kv, me, can.id, "k7m-2qx", "sahip", T + 5)).toBe("ok");

    let inv = (await friendsOf(d, kv, can.id, T + 10)).invites;
    expect(inv.length).toBe(1);
    expect(inv[0]).toMatchObject({ code: "K7M2QX", world: "Ada", from: { handle: "ali" }, at: T + 5 });

    await dismissInvite(kv, can.id, inv[0].id, T + 10);
    expect((await friendsOf(d, kv, can.id, T + 10)).invites).toEqual([]);

    await sendInvite(d, kv, me, can.id, "K7M2QX", "sahip", T);
    expect((await friendsOf(d, kv, can.id, T + INVITE_TTL + 1)).invites).toEqual([]);

    // Arkadaşlıktan çıkınca davet de düşer.
    await sendInvite(d, kv, me, can.id, "K7M2QX", "sahip", T);
    await removeFriend(d, kv, ali.id, can.id);
    expect((await friendsOf(d, kv, can.id, T)).invites).toEqual([]);
  });

  test("öneriler: dünyana gelen hesaplar, arkadaşlar ve istekler hariç", async () => {
    const [ali, can, eda, fu] = [await make("ali"), await make("can"), await make("eda"), await make("fu")];
    const keyOf = async (a: Account) =>
      (await d.query<{ key: string }>(`select key from devices where account_id = $1`, [a.id]))[0].key;
    const devs = [await keyOf(can), await keyOf(eda), await keyOf(fu), await keyOf(ali), "f".repeat(64), "bozuk"];
    await requestFriend(d, ali.id, "can");
    await requestFriend(d, fu.id, "ali");
    expect((await suggestions(d, ali.id, devs))?.map((p) => p.handle)).toEqual(["eda"]);
    expect(await suggestions(d, ali.id, "x")).toBeNull();
    expect(await suggestions(d, ali.id, Array(101).fill("a".repeat(64)))).toBeNull();
    expect(await suggestions(d, ali.id, [])).toEqual([]);
  });

  test("hesap silinince arkadaşlık ve istekler gider", async () => {
    const [ali, can, eda] = [await make("ali"), await make("can"), await make("eda")];
    await requestFriend(d, ali.id, "can");
    await acceptRequest(d, can.id, ali.id);
    await requestFriend(d, eda.id, "can");
    await deleteAccount(d, ali.id, "app");
    await deleteAccount(d, eda.id, "app");
    const v = await friendsOf(d, kv, can.id, T);
    expect(v.friends).toEqual([]);
    expect(v.incoming).toEqual([]);
  });
});
