import { beforeEach, describe, expect, test } from "bun:test";
import { addDevice, createAccount, listDevices } from "./accounts.js";
import type { Db } from "./db.js";
import {
  accountByLogin,
  addLogin,
  createSession,
  createWebAccount,
  deleteSession,
  loginsOf,
  mergeAccounts,
  passwordFor,
  refreshSession,
  removeLogin,
  sessionByToken,
  setPassword,
} from "./logins.js";
import { hashPassword, passwordProblem, verifyPassword } from "./password.js";
import { testDb } from "./testdb.js";

const dev = (n: number) => n.toString(16).padStart(64, "0");
let d: Db;

beforeEach(async () => {
  d = await testDb();
});

async function deviceAccount(handle: string, n: number) {
  const a = await createAccount(d, { device: dev(n), label: "PC", handle, displayName: handle, avatar: "preset:0" });
  if (typeof a === "string") throw new Error(a);
  return a;
}

describe("parola", () => {
  test("özet doğrulanır, yanlış parola reddedilir", async () => {
    const h = await hashPassword("çok gizli parola");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("çok gizli parola", h)).toBe(true);
    expect(await verifyPassword("cok gizli parola", h)).toBe(false);
    expect(await verifyPassword("x", "bozuk")).toBe(false);
  });

  test("uzunluk kuralı", () => {
    expect(passwordProblem("1234567")).toBe("too_short");
    expect(passwordProblem("12345678")).toBeNull();
    expect(passwordProblem("x".repeat(257))).toBe("too_long");
    expect(passwordProblem(5)).toBe("bad_request");
  });
});

describe("giriş yöntemleri", () => {
  test("webden kaydolma ve yöntemle bulma", async () => {
    const a = await createWebAccount(d, {
      handle: "ali",
      displayName: "Ali",
      avatar: "preset:2",
      kind: "email",
      subject: "ali@example.com",
      label: null,
    });
    if (typeof a === "string") throw new Error(a);
    expect(a.hasLogin).toBe(true);
    expect((await accountByLogin(d, "email", "ali@example.com"))?.id).toBe(a.id);
    expect(
      await createWebAccount(d, { handle: "ali", displayName: "X", avatar: "preset:0", kind: "email", subject: "x@example.com", label: null }),
    ).toBe("handle_taken");
    expect(
      await createWebAccount(d, { handle: "veli", displayName: "X", avatar: "preset:0", kind: "email", subject: "ali@example.com", label: null }),
    ).toBe("login_taken");
    // Başarısız deneme yarım hesap bırakmaz.
    expect((await d.query(`select count(*)::int as n from accounts`))[0]).toEqual({ n: 1 });
  });

  test("aynı yöntem başka hesaba eklenemez", async () => {
    const a = await deviceAccount("ali", 1);
    const b = await deviceAccount("veli", 2);
    expect(await addLogin(d, a.id, "discord", "111", "ali#0")).toBe("ok");
    expect(await addLogin(d, a.id, "discord", "111", "ali_yeni")).toBe("ok");
    expect(await addLogin(d, b.id, "discord", "111", "x")).toBe("login_taken");
    expect((await loginsOf(d, a.id)).map((l) => [l.kind, l.label])).toEqual([["discord", "ali_yeni"]]);
  });

  test("parola yalnız e-postası olan hesaba; e-posta + parolayla bulunur", async () => {
    const a = await deviceAccount("ali", 1);
    expect(await setPassword(d, a.id, await hashPassword("parola123"))).toBe("no_email");
    await addLogin(d, a.id, "email", "ali@example.com");
    expect(await setPassword(d, a.id, await hashPassword("parola123"))).toBe("ok");
    expect(await setPassword(d, a.id, await hashPassword("yeniparola"))).toBe("ok");
    const p = await passwordFor(d, "ali@example.com");
    expect(p?.accountId).toBe(a.id);
    expect(await verifyPassword("yeniparola", p!.hash)).toBe(true);
    expect(await passwordFor(d, "yok@example.com")).toBeNull();
    expect((await loginsOf(d, a.id)).find((l) => l.kind === "password")?.label).toBe("");
  });

  test("son yol kaldırılamaz; e-posta kalkınca parola da kalkar", async () => {
    const a = await createWebAccount(d, { handle: "ali", displayName: "Ali", avatar: "preset:0", kind: "email", subject: "a@e.com", label: null });
    if (typeof a === "string") throw new Error(a);
    await setPassword(d, a.id, await hashPassword("parola123"));
    const [email, pw] = await loginsOf(d, a.id);
    // Cihaz yok, başka yöntem yok: e-posta son yol.
    expect(await removeLogin(d, a.id, email.id)).toBe("last_method");
    // Parola tek başına kaldırılabilir.
    expect(await removeLogin(d, a.id, pw.id)).toBe("ok");
    await setPassword(d, a.id, await hashPassword("parola123"));
    await addLogin(d, a.id, "google", "g-1", "Ali");
    expect(await removeLogin(d, a.id, email.id)).toBe("ok");
    expect((await loginsOf(d, a.id)).map((l) => l.kind)).toEqual(["google"]);
    expect(await removeLogin(d, a.id, 99999)).toBe("not_found");
  });

  test("cihazı olan hesapta son yöntem kaldırılabilir", async () => {
    const a = await deviceAccount("ali", 1);
    await addLogin(d, a.id, "email", "a@e.com");
    const [email] = await loginsOf(d, a.id);
    expect(await removeLogin(d, a.id, email.id)).toBe("ok");
  });
});

describe("birleştirme", () => {
  test("cihazlar ve yöntemler kalan hesaba geçer, diğeri silinir", async () => {
    const web = await createWebAccount(d, { handle: "web", displayName: "W", avatar: "preset:0", kind: "email", subject: "w@e.com", label: null });
    if (typeof web === "string") throw new Error(web);
    await setPassword(d, web.id, await hashPassword("parola123"));
    const local = await deviceAccount("yerel", 1);
    await addDevice(d, local.id, dev(2), "Laptop");
    await addLogin(d, local.id, "discord", "d-1", "yerel");

    const kept = await mergeAccounts(d, local.id, web.id);
    expect(kept?.handle).toBe("yerel");
    expect((await listDevices(d, local.id)).map((x) => x.label)).toEqual(["PC", "Laptop"]);
    expect((await loginsOf(d, local.id)).map((l) => l.kind).sort()).toEqual(["discord", "email", "password"]);
    expect((await passwordFor(d, "w@e.com"))?.accountId).toBe(local.id);
    expect((await d.query(`select count(*)::int as n from accounts`))[0]).toEqual({ n: 1 });
  });

  test("ikisinde de parola varsa kalanınki geçerli", async () => {
    const a = await createWebAccount(d, { handle: "a1", displayName: "A", avatar: "preset:0", kind: "email", subject: "a@e.com", label: null });
    const b = await createWebAccount(d, { handle: "b1", displayName: "B", avatar: "preset:0", kind: "email", subject: "b@e.com", label: null });
    if (typeof a === "string" || typeof b === "string") throw new Error("create");
    await setPassword(d, a.id, await hashPassword("parola-a1"));
    await setPassword(d, b.id, await hashPassword("parola-b1"));
    await mergeAccounts(d, a.id, b.id);
    const p = await passwordFor(d, "b@e.com");
    expect(await verifyPassword("parola-a1", p!.hash)).toBe(true);
    expect((await loginsOf(d, a.id)).filter((l) => l.kind === "password")).toHaveLength(1);
  });
});

describe("oturumlar", () => {
  test("belirteçle bulunur, silinince geçersiz", async () => {
    const a = await deviceAccount("ali", 1);
    const token = await createSession(d, a.id, "Chrome · Windows");
    const s = await sessionByToken(d, token);
    expect(s).toMatchObject({ accountId: a.id, fresh: true });
    expect(await sessionByToken(d, token.slice(0, -1) + (token.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(await sessionByToken(d, "kisa")).toBeNull();
    // Veritabanında belirtecin kendisi tutulmaz.
    expect((await d.query<{ id: string }>(`select id from sessions`))[0].id).not.toBe(token);

    await d.query(`update sessions set fresh_until = now() - interval '1 minute'`);
    expect((await sessionByToken(d, token))?.fresh).toBe(false);
    await refreshSession(d, s!.id);
    expect((await sessionByToken(d, token))?.fresh).toBe(true);

    await deleteSession(d, s!.id);
    expect(await sessionByToken(d, token)).toBeNull();
  });

  test("süresi geçen oturum geçersiz; hesap silinince oturumlar da gider", async () => {
    const a = await deviceAccount("ali", 1);
    const t1 = await createSession(d, a.id, "");
    await d.query(`update sessions set expires_at = now() - interval '1 second'`);
    expect(await sessionByToken(d, t1)).toBeNull();
    const t2 = await createSession(d, a.id, "");
    await d.query(`delete from accounts where id = $1`, [a.id]);
    expect(await sessionByToken(d, t2)).toBeNull();
  });
});
