import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
  accountByDevice,
  addDevice,
  createAccount,
  deleteAccount,
  handleAvailable,
  listDevices,
  removeDevice,
  setSkin,
  updateProfile,
  type Account,
} from "./accounts.js";
import type { Db } from "./db.js";
import { cleanDisplay, isReserved, normalizeHandle, parseAvatar } from "./handle.js";
import { isSkinPng } from "./png.js";
import { testDb } from "./testdb.js";

const dev = (c: string) => c.repeat(64);
const A = dev("a");
const B = dev("b");
const C = dev("c");

describe("ad kuralları", () => {
  test("normalizeHandle", () => {
    expect(normalizeHandle("@Firat")).toBe("firat");
    expect(normalizeHandle(" firat_mio ")).toBe("firat_mio");
    expect(normalizeHandle("a.b")).toBe("a.b");
    expect(normalizeHandle("ab")).toBeNull();
    expect(normalizeHandle("a".repeat(21))).toBeNull();
    expect(normalizeHandle("a..b")).toBeNull();
    expect(normalizeHandle(".ab")).toBeNull();
    expect(normalizeHandle("ab.")).toBeNull();
    expect(normalizeHandle("_ab")).toBeNull();
    expect(normalizeHandle("şeker")).toBeNull();
    expect(normalizeHandle("a b c")).toBeNull();
    expect(normalizeHandle(42)).toBeNull();
  });
  test("ayrılmış adlar", () => {
    expect(isReserved("admin")).toBe(true);
    expect(isReserved("cub.by")).toBe(true);
    expect(isReserved("firat")).toBe(false);
  });
  test("görünen ad ve avatar", () => {
    expect(cleanDisplay("  Fırat​ ")).toBe("Fırat");
    expect(cleanDisplay(" \u0000 ")).toBeNull();
    expect(parseAvatar("preset:7")).toBe("preset:7");
    expect(parseAvatar("preset:8")).toBeNull();
    expect(parseAvatar("skin")).toBe("skin");
    expect(parseAvatar("x")).toBeNull();
  });
  test("skin PNG", () => {
    const png = (w: number, h: number, len = 100) => {
      const b = new Uint8Array(len);
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
      new DataView(b.buffer).setUint32(16, w);
      new DataView(b.buffer).setUint32(20, h);
      return b;
    };
    expect(isSkinPng(png(64, 64))).toBe(true);
    expect(isSkinPng(png(64, 32))).toBe(true);
    expect(isSkinPng(png(128, 128))).toBe(false);
    expect(isSkinPng(png(64, 64, 17 * 1024))).toBe(false);
    const bad = png(64, 64);
    bad[1] = 0;
    expect(isSkinPng(bad)).toBe(false);
  });
});

describe("hesaplar (PGlite)", () => {
  let d: Db;
  beforeAll(async () => {
    d = await testDb();
  });
  beforeEach(async () => {
    await d.query("truncate accounts, handle_history, account_trash cascade");
  });
  const make = (device: string, handle: string) =>
    createAccount(d, { device, label: "Masaüstü", handle, displayName: handle, avatar: "preset:1" }) as Promise<Account>;

  test("hesap açılır, cihazla bulunur", async () => {
    const a = await make(A, "firat");
    expect(a.handle).toBe("firat");
    expect(a.avatar).toBe("preset:1");
    expect(a.hasLogin).toBe(false);
    expect(a.profilePublic).toBe(false);
    expect((await accountByDevice(d, A))?.id).toBe(a.id);
    expect(await accountByDevice(d, B)).toBeNull();
  });

  test("aynı ad ve aynı cihaz ikinci kez alınamaz", async () => {
    await make(A, "firat");
    expect(await createAccount(d, { device: B, label: "x", handle: "firat", displayName: "x", avatar: "preset:0" })).toBe("handle_taken");
    expect(await createAccount(d, { device: A, label: "x", handle: "baska", displayName: "x", avatar: "preset:0" })).toBe(
      "device_has_account",
    );
    // Yarım kalan hesap oluşmadı.
    expect(await handleAvailable(d, "baska")).toBe(true);
  });

  test("ad değişince eski ad 30 gün tutulur, sahibi geri alabilir", async () => {
    const a = await make(A, "firat");
    const b = await make(B, "ayse");
    const r = (await updateProfile(d, a.id, { handle: "firatmio" })) as Account;
    expect(r.handle).toBe("firatmio");
    expect(await handleAvailable(d, "firat")).toBe(false);
    expect(await handleAvailable(d, "firat", a.id)).toBe(true);
    expect(await updateProfile(d, b.id, { handle: "firat" })).toBe("handle_taken");
    expect(await updateProfile(d, b.id, { handle: "firatmio" })).toBe("handle_taken");
    const back = (await updateProfile(d, a.id, { handle: "firat" })) as Account;
    expect(back.handle).toBe("firat");
    // Geri alınca bıraktığı "firatmio" tutulur, "firat" kaydı silinir.
    expect(await handleAvailable(d, "firatmio")).toBe(false);
    expect(await handleAvailable(d, "firat", b.id)).toBe(false);
  });

  test("profil ve skin", async () => {
    const a = await make(A, "firat");
    const r = (await updateProfile(d, a.id, { displayName: "Fırat", profilePublic: true, avatar: "preset:3" })) as Account;
    expect(r.displayName).toBe("Fırat");
    expect(r.profilePublic).toBe(true);
    expect(r.avatarVersion).toBe(1);
    expect(await updateProfile(d, a.id, { avatar: "skin" })).toBe("no_skin");
    const s = (await setSkin(d, a.id, "AAAA", "upload"))!;
    expect(s.avatar).toBe("skin");
    expect(s.avatarVersion).toBe(2);
    const same = (await updateProfile(d, a.id, { avatar: "skin" })) as Account;
    expect(same.avatarVersion).toBe(2);
  });

  test("cihaz ekleme ve çıkarma", async () => {
    const a = await make(A, "firat");
    await make(C, "ayse");
    expect(await addDevice(d, a.id, B, "Laptop")).toBe("ok");
    expect(await addDevice(d, a.id, C, "Başkası")).toBe("device_has_account");
    expect((await listDevices(d, a.id)).map((x) => x.label)).toEqual(["Masaüstü", "Laptop"]);
    expect(await removeDevice(d, a.id, C)).toBe("not_found");
    expect(await removeDevice(d, a.id, A)).toBe("ok");
    // Son cihaz, web girişi yok: çıkarılamaz.
    expect(await removeDevice(d, a.id, B)).toBe("last_device");
    await d.query(`insert into logins (account_id, kind, subject) values ($1, 'email', 'x@y.z')`, [a.id]);
    expect(await removeDevice(d, a.id, B)).toBe("ok");
  });

  test("cihaz sınırı", async () => {
    const a = await make(A, "firat");
    for (let i = 1; i < 10; i++) expect(await addDevice(d, a.id, i.toString(16).padStart(64, "1"), `#${i}`)).toBe("ok");
    expect(await addDevice(d, a.id, dev("e"), "fazla")).toBe("too_many");
  });

  test("hesap silinince her şey gider; adı 30 gün geri getirme için ayrılır", async () => {
    const a = await make(A, "firat");
    await updateProfile(d, a.id, { handle: "firat2" });
    await deleteAccount(d, a.id, "app");
    expect(await accountByDevice(d, A)).toBeNull();
    // Eski ad (handle_history) hesapla gider; son ad geri getirilebilir hesabın.
    expect(await handleAvailable(d, "firat")).toBe(true);
    expect(await handleAvailable(d, "firat2")).toBe(false);
    await d.query(`update account_trash set deleted_at = now() - interval '31 days'`);
    expect(await handleAvailable(d, "firat2")).toBe(true);
  });
});
