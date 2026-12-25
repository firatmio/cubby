import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { runAction, type Payload } from "./account-api.js";
import { listDevices } from "./accounts.js";
import type { Db } from "./db.js";
import { checkEmailCode, issueEmailCode, MAX_TRIES, newEmailCode, normalizeEmail } from "./email-code.js";
import { createSession, loginsOf, sessionByToken, type Session } from "./logins.js";
import { verifyPayload } from "./signed.js";
import { testDb } from "./testdb.js";
import { MemKv, device } from "./testkit.js";
import {
  completeSignup,
  confirmLink,
  linkView,
  loginFrom,
  pollAppLogin,
  resolveProof,
  safeNext,
  startAppLogin,
  type Deps,
} from "./web-auth.js";

let d: Db;
let kv: MemKv;
let deps: Deps;

beforeAll(async () => {
  d = await testDb();
});
beforeEach(async () => {
  await d.query("truncate accounts, handle_history, sessions, account_trash cascade");
  kv = new MemKv();
  deps = { db: d, kv };
});

type Dev = Awaited<ReturnType<typeof device>>;
const call = async (dv: Dev, fields: Record<string, unknown>) => {
  const body = await dv.sign(fields);
  const p = await verifyPayload(body, Math.floor(Date.now() / 1000));
  if (typeof p === "string") throw new Error(p);
  return runAction(p as Payload, body, { db: d, kv });
};

async function sessionFor(accountId: string): Promise<Session> {
  return (await sessionByToken(d, await createSession(d, accountId, "test")))!;
}

const email = (s: string) => ({ kind: "email" as const, subject: s, label: null });

describe("e-posta kodu", () => {
  test("doğru kod bir kez geçer", async () => {
    const code = await issueEmailCode(kv, "a@e.com", 1000);
    expect(code).toMatch(/^\d{6}$/);
    expect(await checkEmailCode(kv, "b@e.com", code, 1001)).toBe("expired");
    expect(await checkEmailCode(kv, "a@e.com", ` ${code.slice(0, 3)} ${code.slice(3)} `, 1001)).toBe("ok");
    expect(await checkEmailCode(kv, "a@e.com", code, 1002)).toBe("expired");
  });

  test("süre ve deneme sınırı", async () => {
    const code = await issueEmailCode(kv, "a@e.com", 1000);
    expect(await checkEmailCode(kv, "a@e.com", code, 1000 + 601)).toBe("expired");
    const c2 = await issueEmailCode(kv, "a@e.com", 2000, "123456");
    for (let i = 1; i < MAX_TRIES; i++) expect(await checkEmailCode(kv, "a@e.com", "000000", 2001)).toBe("wrong");
    expect(await checkEmailCode(kv, "a@e.com", "000000", 2001)).toBe("too_many");
    expect(await checkEmailCode(kv, "a@e.com", c2, 2001)).toBe("expired");
  });

  test("biçim", () => {
    expect(normalizeEmail("  Ali@Example.COM ")).toBe("ali@example.com");
    expect(normalizeEmail("ali@example")).toBeNull();
    expect(normalizeEmail("a b@e.com")).toBeNull();
    expect(new Set(Array.from({ length: 50 }, newEmailCode)).size).toBeGreaterThan(40);
  });
});

test("dönüş adresi yalnız kendi sayfalarımız", () => {
  expect(safeNext("/account")).toBe("/account");
  expect(safeNext("/link/K7M2QX")).toBe("/link/K7M2QX");
  expect(safeNext("https://kotu.example/account")).toBeNull();
  expect(safeNext("//kotu.example")).toBeNull();
  expect(safeNext("/link/K7M2QX/../x")).toBeNull();
  expect(safeNext("/@firat_mio/add")).toBe("/@firat_mio/add");
  expect(safeNext("/u/firat_mio/add")).toBe("/u/firat_mio/add");
  expect(safeNext("/u/../x/add")).toBeNull();
  expect(safeNext("/@firat/add/../x")).toBeNull();
  expect(safeNext("/@Firat/add")).toBeNull();
});

describe("kimlik kanıtlanınca", () => {
  test("bilinmeyen kimlik kayda gider; kayıt sonrası aynı kimlik o hesaba girer", async () => {
    const r = await resolveProof(deps, email("a@e.com"), { intent: "login", next: null, session: null });
    expect(r.kind).toBe("signup");
    if (r.kind !== "signup") return;
    const done = await completeSignup(deps, r.token, { handle: "ali", displayName: "Ali", avatar: "preset:1" });
    if (typeof done === "string") throw new Error(done);
    expect(done.account.handle).toBe("ali");
    expect(await completeSignup(deps, r.token, { handle: "ali2", displayName: "A", avatar: "preset:0" })).toBe("expired");

    const again = await resolveProof(deps, email("a@e.com"), { intent: "login", next: null, session: null });
    expect(again).toEqual({ kind: "session", accountId: done.account.id });
  });

  test("açık hesaba yöntem ekleme; başka hesabın yöntemi eklenemez", async () => {
    const a = await device();
    const acc = (await call(a, { action: "account.create", handle: "ali", name: "Ali", label: "PC" })).body as { account: { id: string } };
    const s = await sessionFor(acc.account.id);
    expect(await resolveProof(deps, { kind: "discord", subject: "d1", label: "ali" }, { intent: "add", next: null, session: s })).toEqual({
      kind: "session",
      accountId: acc.account.id,
    });
    const other = await resolveProof(deps, email("b@e.com"), { intent: "login", next: null, session: null });
    if (other.kind !== "signup") throw new Error("signup");
    await completeSignup(deps, other.token, { handle: "veli", displayName: "V", avatar: "preset:0" });
    expect(await resolveProof(deps, email("b@e.com"), { intent: "add", next: null, session: s })).toEqual({
      kind: "error",
      code: "login_taken",
    });
  });
});

describe("uygulamadan webe bağlama", () => {
  test("hızlı profil hesaba çevrilir: giriş yöntemi o profile eklenir", async () => {
    const a = await device();
    await call(a, { action: "account.create", handle: "ali", name: "Ali", label: "PC" });
    const start = (await call(a, { action: "link.start", label: "PC" })).body as { code: string };
    expect((await call(a, { action: "link.status" })).body).toEqual({ status: "pending" });

    const v = await linkView(deps, start.code, null);
    expect(v).toMatchObject({ state: "login", local: { handle: "ali" } });

    const r = await resolveProof(deps, email("a@e.com"), { intent: "login", next: `/link/${start.code}`, session: null });
    if (r.kind !== "session") throw new Error(r.kind);
    expect((await loginsOf(d, r.accountId)).map((l) => l.kind)).toEqual(["email"]);
    // Aynı hesaba girildi: bağlama kendiliğinden biter.
    expect(await linkView(deps, start.code, await sessionFor(r.accountId))).toEqual({ state: "done" });
    const st = (await call(a, { action: "link.status" })).body as { status: string; account: { hasLogin: boolean } };
    expect(st.status).toBe("done");
    expect(st.account.hasLogin).toBe(true);
  });

  test("hesapsız cihaz webdeki hesaba bağlanır", async () => {
    const r = await resolveProof(deps, email("a@e.com"), { intent: "login", next: null, session: null });
    if (r.kind !== "signup") throw new Error("signup");
    const done = await completeSignup(deps, r.token, { handle: "ali", displayName: "Ali", avatar: "preset:0" });
    if (typeof done === "string") throw new Error(done);
    const s = await sessionFor(done.account.id);

    const a = await device();
    const start = (await call(a, { action: "link.start", label: "Laptop" })).body as { code: string };
    expect(await linkView(deps, start.code, s)).toEqual({ state: "confirm", label: "Laptop" });
    expect(await confirmLink(deps, start.code, s)).toEqual({ accountId: done.account.id });
    expect(await confirmLink(deps, start.code, s)).toBe("expired");
    expect((await listDevices(d, done.account.id)).map((x) => x.label)).toEqual(["Laptop"]);
    expect((await call(a, { action: "link.status" })).body).toMatchObject({ status: "done", account: { handle: "ali" } });
  });

  test("cihazda başka profil varsa seçilen kalır, diğeri ona katılır", async () => {
    const r = await resolveProof(deps, email("w@e.com"), { intent: "login", next: null, session: null });
    if (r.kind !== "signup") throw new Error("signup");
    const web = await completeSignup(deps, r.token, { handle: "web", displayName: "W", avatar: "preset:0" });
    if (typeof web === "string") throw new Error(web);
    const s = await sessionFor(web.account.id);

    const a = await device();
    await call(a, { action: "account.create", handle: "yerel", name: "Y", label: "PC" });
    const start = (await call(a, { action: "link.start", label: "PC" })).body as { code: string };
    expect(await linkView(deps, start.code, s)).toMatchObject({ state: "choose", local: { handle: "yerel" } });

    const kept = await confirmLink(deps, start.code, s, "local");
    if (typeof kept === "string") throw new Error(kept);
    const st = (await call(a, { action: "link.status" })).body as { account: { handle: string; hasLogin: boolean } };
    expect(st.account).toMatchObject({ handle: "yerel", hasLogin: true });
    expect(kept.accountId).not.toBe(web.account.id);
    // Webdeki hesap silindi, oturumu da gitti.
    expect((await d.query(`select count(*)::int as n from accounts`))[0]).toEqual({ n: 1 });
    expect((await d.query(`select count(*)::int as n from sessions`))[0]).toEqual({ n: 0 });
  });

  test("bilinmeyen ya da süresi geçen kod", async () => {
    expect(await linkView(deps, "K7M2QX", null)).toEqual({ state: "expired" });
  });
});

describe("Cubby uygulamasıyla gir", () => {
  test("uygulama onaylayınca tarayıcı girer; çerezi olmayan alamaz", async () => {
    const a = await device();
    await call(a, { action: "account.create", handle: "ali", name: "Ali", label: "PC" });
    const { code, secret } = await startAppLogin(kv);
    expect(await pollAppLogin(deps, code, secret)).toEqual({ status: "pending" });
    expect((await call(a, { action: "weblogin.approve", code: code.toLowerCase() })).body).toEqual({ handle: "ali" });
    expect((await call(a, { action: "weblogin.approve", code })).status).toBe(404);
    expect(await pollAppLogin(deps, code, "baska")).toEqual({ status: "expired" });
    const r = await pollAppLogin(deps, code, secret);
    expect(r).toMatchObject({ status: "done", account: { handle: "ali" } });
    expect(await pollAppLogin(deps, code, secret)).toEqual({ status: "expired" });
  });

  test("onaydan önce kodu isteyen tarayıcının yeri ve adı görülür; peek onay vermez", async () => {
    const a = await device();
    await call(a, { action: "account.create", handle: "ali", name: "Ali", label: "PC" });
    const req = new Request("https://cubby.test/account/applogin", {
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
        "x-vercel-ip-city": "%C4%B0stanbul",
        "x-vercel-ip-country-region": "34",
        "x-vercel-ip-country": "TR",
      },
    });
    const from = loginFrom(req, 1000);
    expect(from).toEqual({ city: "İstanbul", region: "34", country: "TR", agent: "Chrome · Windows", at: 1000 });
    const { code, secret } = await startAppLogin(kv, from);
    expect((await call(a, { action: "weblogin.peek", code })).body).toEqual({
      city: "İstanbul",
      region: "34",
      country: "TR",
      agent: "Chrome · Windows",
      at: 1000,
    });
    expect(await pollAppLogin(deps, code, secret)).toEqual({ status: "pending" });
    expect((await call(a, { action: "weblogin.peek", code: "K7M2QX" })).status).toBe(404);
    await call(a, { action: "weblogin.approve", code });
    // Onaylanmış kodun bilgisi artık verilmez.
    expect((await call(a, { action: "weblogin.peek", code })).status).toBe(404);
  });

  test("başlık yoksa konum boş, bozuk kodlama düşmez", async () => {
    expect(loginFrom(new Request("https://x/"), 5)).toEqual({ city: undefined, region: undefined, country: undefined, agent: "", at: 5 });
    const r = new Request("https://x/", { headers: { "x-vercel-ip-city": "%E0%A4%A" } });
    expect(loginFrom(r, 5).city).toBe("%E0%A4%A");
  });

  test("gizlilik sayfası konum bilgisini iki dilde de anlatır", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./privacy.ts", import.meta.url), "utf8");
    expect(src).toContain("IP adresinden tahmin edilen yaklaşık konum");
    expect(src).toContain("approximate location guessed from your IP address");
  });

  test("hesapsız cihaz onaylayamaz", async () => {
    const a = await device();
    const { code } = await startAppLogin(kv);
    expect((await call(a, { action: "weblogin.approve", code })).status).toBe(404);
  });
});
