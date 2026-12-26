import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { profilePage } from "./account-pages.js";
import { accountByHandle, createAccount, deleteAccount, updateProfile, type Account } from "./accounts.js";
import { hashOwner } from "./code.js";
import type { Db } from "./db.js";
import { loadPreview } from "./preview.js";
import { MAX_LISTED, attachInvite, listedCodes, listedKey } from "./profile.js";
import { inviteKey, type InviteRecord } from "./store.js";
import { testDb } from "./testdb.js";
import { MemKv } from "./testkit.js";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

async function invite(kv: MemKv, code: string, owner = `sahip-${code}`): Promise<string> {
  const r: InviteRecord = {
    invite: "uzun",
    ownerHash: await hashOwner(owner),
    name: "Dünya",
    loader: "vanilla",
    mc: "1.21.1",
    loaderVersion: null,
    createdAt: 0,
  };
  await kv.set(inviteKey(code), r);
  return owner;
}

const rec = (kv: MemKv, code: string) => kv.get<InviteRecord>(inviteKey(code));

describe("invite.attach", () => {
  let kv: MemKv;
  beforeEach(() => {
    kv = new MemKv();
  });

  test("yanlış sahip, olmayan davet ve bozuk istek", async () => {
    await invite(kv, "K7M2QX");
    expect(await attachInvite(kv, A, "K7M2QX", "baskasi", true)).toBe("forbidden");
    expect(await attachInvite(kv, A, "AAAAAA", "x", true)).toBe("not_found");
    expect(await attachInvite(kv, A, "K7M2QX", "x", "evet")).toBe("bad_request");
    expect(await attachInvite(kv, A, 5, "x", true)).toBe("bad_request");
    expect((await rec(kv, "K7M2QX"))?.account).toBeUndefined();
  });

  test("listeye ekler, gizleyince çıkarır; kod biçimi esnek", async () => {
    const owner = await invite(kv, "K7M2QX");
    expect(await attachInvite(kv, A, "k7m-2qx", owner, true)).toBe("ok");
    expect(await rec(kv, "K7M2QX")).toMatchObject({ account: A, listed: true });
    expect(await listedCodes(kv, A)).toEqual(["K7M2QX"]);
    // Tekrar göndermek çoğaltmaz.
    expect(await attachInvite(kv, A, "K7M2QX", owner, true)).toBe("ok");
    expect(await listedCodes(kv, A)).toEqual(["K7M2QX"]);

    expect(await attachInvite(kv, A, "K7M2QX", owner, false)).toBe("ok");
    expect(await rec(kv, "K7M2QX")).toMatchObject({ account: A, listed: false });
    expect(await listedCodes(kv, A)).toEqual([]);
    expect(await kv.get(listedKey(A))).toBeNull();
  });

  test("hesapsız cihaz bağı çözer, başka hesaba geçince eski listeden düşer", async () => {
    const owner = await invite(kv, "K7M2QX");
    await attachInvite(kv, A, "K7M2QX", owner, true);
    await attachInvite(kv, B, "K7M2QX", owner, true);
    expect(await listedCodes(kv, A)).toEqual([]);
    expect(await listedCodes(kv, B)).toEqual(["K7M2QX"]);

    expect(await attachInvite(kv, null, "K7M2QX", owner, true)).toBe("ok");
    const r = await rec(kv, "K7M2QX");
    expect(r?.account).toBeUndefined();
    expect(r?.listed).toBeUndefined();
    expect(await listedCodes(kv, B)).toEqual([]);
  });

  test("süresi dolan ya da elden çıkan davetler listeden temizlenir", async () => {
    const o1 = await invite(kv, "AAAAA2");
    const o2 = await invite(kv, "BBBBB2");
    await attachInvite(kv, A, "AAAAA2", o1, true);
    await attachInvite(kv, A, "BBBBB2", o2, true);
    await kv.del(inviteKey("AAAAA2"));
    expect(await listedCodes(kv, A)).toEqual(["BBBBB2"]);
    expect(await kv.get(listedKey(A))).toEqual(["BBBBB2"]);
  });

  test("en çok MAX_LISTED dünya", async () => {
    const codes = Array.from({ length: MAX_LISTED + 1 }, (_, i) => `QQQQ${"23456789ABCDEFGHJ"[i]}2`);
    for (const c of codes.slice(0, MAX_LISTED)) {
      expect(await attachInvite(kv, A, c, await invite(kv, c), true)).toBe("ok");
    }
    const last = codes[MAX_LISTED];
    expect(await attachInvite(kv, A, last, await invite(kv, last), true)).toBe("too_many");
    // Listelenmeden bağlanmak serbest.
    expect(await attachInvite(kv, A, last, `sahip-${last}`, false)).toBe("ok");
  });
});

describe("profil sayfası (PGlite)", () => {
  let d: Db;
  let kv: MemKv;
  beforeAll(async () => {
    d = await testDb();
  });
  beforeEach(async () => {
    await d.query("truncate accounts, handle_history, account_trash cascade");
    kv = new MemKv();
  });
  const make = (handle: string, dev = "a") =>
    createAccount(d, { device: dev.repeat(64), label: "Masaüstü", handle, displayName: `Ad ${handle}`, avatar: "preset:2" }) as Promise<Account>;

  test("adla bulunur; eski ad yenisine yönlenir; olmayan ad null", async () => {
    const a = await make("firat");
    expect(await accountByHandle(d, "firat")).toMatchObject({ account: { id: a.id } });
    await updateProfile(d, a.id, { handle: "firat_mio" });
    expect(await accountByHandle(d, "firat")).toEqual({ moved: "firat_mio" });
    expect(await accountByHandle(d, "yok_boyle")).toBeNull();
  });

  test("davet sayfası profil bağlantısını yalnız açık profilde gösterir", async () => {
    const a = await make("firat");
    const owner = await invite(kv, "K7M2QX");
    await attachInvite(kv, a.id, "K7M2QX", owner, false);
    expect((await loadPreview("K7M2QX", { kv, db: d }))?.hostProfile).toBeNull();

    await updateProfile(d, a.id, { profilePublic: true });
    // Kod bakanın kendisininse `mine`; başkasında alan hiç yok.
    expect((await loadPreview("K7M2QX", { kv, db: d, viewer: { id: a.id } }))?.mine).toBe(true);
    expect(await loadPreview("K7M2QX", { kv, db: d, viewer: { id: B } })).not.toHaveProperty("mine");
    expect((await loadPreview("K7M2QX", { kv, db: d }))?.hostProfile).toEqual({
      handle: "firat",
      name: "Ad firat",
      avatar: "/heads/preset-2.png",
    });
    // Hesap silinince bağlantı kalmaz.
    await deleteAccount(d, a.id, "app");
    expect((await loadPreview("K7M2QX", { kv, db: d }))?.hostProfile).toBeNull();
  });

  test("profil sayfası: dünyalar, gizli profil uyarısı, kaçış", async () => {
    const a = { ...(await make("firat")), displayName: "<b>Fırat</b>" };
    const owner = await invite(kv, "K7M2QX");
    await attachInvite(kv, a.id, "K7M2QX", owner, true);
    const preview = (await loadPreview("K7M2QX", { kv, db: d }))!;
    const own = profilePage({ lang: "tr", origin: "https://x", me: a, account: a, own: true, worlds: [{ code: "K7M2QX", preview }], relation: "self" });
    expect(own).toContain("Profilin gizli");
    expect(own).toContain('href="/join/K7M2QX"');
    expect(own).toContain("&lt;b&gt;Fırat&lt;/b&gt;");
    expect(own).not.toContain("<b>Fırat</b>");
    expect(own).toContain('name="robots" content="noindex"');

    // Kapak: seçilen dünya otomatiğin önüne geçer.
    const p1 = { ...preview, cover: "/c/one.webp" };
    const p2 = { ...preview, cover: "/c/two.webp" };
    const two = [{ code: "AAAAAA", preview: p1 }, { code: "K7M2QX", preview: p2 }];
    expect(profilePage({ lang: "tr", origin: "https://x", account: a, own: true, worlds: two, relation: "self" })).toContain('<div class="pcover"><img src="/c/one.webp"');
    expect(
      profilePage({ lang: "tr", origin: "https://x", account: { ...a, profileCover: "K7M2QX" }, own: true, worlds: two, relation: "self" }),
    ).toContain('<div class="pcover"><img src="/c/two.webp"');

    const pub = profilePage({ lang: "en", origin: "https://x", account: { ...a, profilePublic: true }, own: false, worlds: [], relation: null });
    expect(pub).toContain('href="/u/firat/add"');
    expect(pub).not.toContain("noindex");
    expect(pub).not.toContain("Make public");
    expect(pub).toContain("No worlds on this profile yet.");
    expect(pub).toContain('href="/privacy"');
  });
});
