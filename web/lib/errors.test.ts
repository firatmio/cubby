import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createAccount, type Account } from "./accounts.js";
import { setDb, type Db } from "./db.js";
import { errorPage, errorsPage } from "./errors-page.js";
import { fingerprint, groupDetail, handleReport, isFounder, listGroups, parseFilter, purgeReports, scrub, setResolved, type ReportDeps } from "./errors.js";
import type { Mail } from "./mail.js";
import { testDb } from "./testdb.js";

let d: Db;
let mails: Mail[];
let blocked: Set<string>;
let deps: ReportDeps;
const NOW = Math.floor(Date.now() / 1000);
const A = "aaaaaa00-0000-4000-8000-000000000001";
const B = "bbbbbb00-0000-4000-8000-000000000002";

beforeAll(async () => {
  d = await testDb();
  setDb(d);
});
beforeEach(async () => {
  await d.query("truncate accounts, error_groups cascade");
  mails = [];
  blocked = new Set();
  deps = {
    db: d,
    limit: async (name) => !blocked.has(name),
    mail: async (m) => void mails.push(m),
    mailTo: "k@ornek.com",
    origin: "https://x.test",
  };
});

const rep = (o: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  kind: "panic",
  place: "src/a.rs:10",
  message: "index out of bounds: 5",
  trace: "",
  count: 1,
  version: "0.3.0-alpha.5",
  at: NOW,
  context: {},
  ...o,
});
const send = (install: string, ...reports: unknown[]) => handleReport({ install, reports }, NOW, deps);
const list = (q = "") => listGroups(d, parseFilter(new URLSearchParams(q)));

describe("kayıt", () => {
  test("aynı hata tek grupta; kurulumlar ayrı sayılır", async () => {
    expect((await send(A, rep(), rep({ message: "index out of bounds: 9", count: 3 }))).body).toEqual({ ok: true, saved: 2 });
    await send(B, rep());
    const [g, ...rest] = await list();
    expect(rest).toEqual([]);
    expect(g).toMatchObject({ count: 5, installs: 2, kind: "panic", resolved: false });
  });

  test("aynı numara ikinci kez sayılmaz", async () => {
    const r = rep();
    await send(A, r);
    expect((await send(A, r)).body).toEqual({ ok: true, saved: 0 });
    expect((await list())[0].count).toBe(1);
  });

  test("bozuk girdi: istek reddedilir, tek bozuk rapor atlanır", async () => {
    expect((await handleReport(null, NOW, deps)).status).toBe(400);
    expect((await send("kurulum", rep())).status).toBe(400);
    expect((await send(A)).status).toBe(400);
    expect((await send(A, ...Array.from({ length: 21 }, () => rep()))).status).toBe(400);
    const r = await send(A, null, rep({ kind: "x" }), rep({ version: "'; drop" }), rep({ message: 5 }), rep());
    expect(r.body).toEqual({ ok: true, saved: 1 });
  });

  test("sınır dolunca yazılmaz", async () => {
    for (const name of ["report-install", "report-all"]) {
      blocked = new Set([name]);
      expect((await send(A, rep())).status).toBe(429);
    }
    expect(await list()).toEqual([]);
  });

  test("bir kurulumdan en çok 5 rapor saklanır, sayaç sürer", async () => {
    for (let i = 0; i < 8; i++) await send(A, rep());
    await send(B, rep());
    const [g] = await list();
    expect(g.count).toBe(9);
    expect((await groupDetail(d, g.id))!.reports).toHaveLength(6);
  });

  test("90 günden eskiler silinir", async () => {
    await send(A, rep(), rep({ place: "src/b.rs:1" }));
    await d.query(`update error_reports set at = now() - interval '91 days' where message is not null and group_id = (select min(id) from error_groups)`);
    await d.query(`update error_groups set last_seen = now() - interval '91 days' where id = (select min(id) from error_groups)`);
    await purgeReports(d);
    expect((await list()).map((g) => g.place)).toEqual(["src/b.rs:1"]);
  });

  test("izni geri çekenin raporları silinir, başkasınınki kalır", async () => {
    await send(A, rep(), rep({ place: "src/b.rs:1" }));
    await send(B, rep());
    expect((await handleReport({ install: A, forget: true }, NOW, deps)).status).toBe(200);
    const all = await list();
    expect(all.map((g) => [g.place, g.installs])).toEqual([["src/a.rs:10", 1]]);
  });
});

describe("temizlik ve parmak izi", () => {
  test("kişisel bilgi çıkar, sürüm numarası kalır", () => {
    expect(scrub("C:\\Users\\Ayşe Nur\\AppData\\x.jar")).toBe("~\\AppData\\x.jar");
    expect(scrub("/home/ali/.minecraft")).toBe("~/.minecraft");
    expect(scrub("a@b.com 88.12.3.4:25565 0.3.0 1.21.11")).toBe("<e-posta> <ip>:25565 0.3.0 1.21.11");
    expect(scrub("k " + "ab".repeat(32))).toBe("k <anahtar>");
  });

  test("sayı, yol ve ad farkı aynı; yer farkı ayrı grup", async () => {
    const f = (message: string, place = "p") => fingerprint({ kind: "background", place, message, trace: "" });
    expect(await f("dosya ~\\a\\b.txt 'x' 12")).toBe(await f("dosya ~\\c.txt 'y' 7"));
    expect(await f("a")).not.toBe(await f("a", "q"));
    expect(await f("a")).not.toBe(await f("b"));
  });
});

describe("e-posta", () => {
  test("yalnız yeni grupta; arka plan ve komut hatalarında gitmez", async () => {
    await send(A, rep({ kind: "background" }), rep({ kind: "command" }));
    expect(mails).toHaveLength(0);
    await send(A, rep());
    await send(B, rep());
    expect(mails).toHaveLength(1);
    expect(mails[0].text).toContain("https://x.test/errors/");
  });

  test("sınır dolunca birikir, sonra tek postada gelir", async () => {
    blocked.add("report-mail");
    await send(A, rep(), rep({ place: "b" }));
    expect(mails).toHaveLength(0);
    blocked.clear();
    await send(A, rep({ kind: "background" }));
    expect(mails.map((m) => m.subject)).toEqual(["Cubby: 2 yeni hata"]);
  });

  test("gönderilemezse rapor yine kaydolur, haber sonra verilir", async () => {
    const ok = deps.mail;
    deps.mail = async () => {
      throw new Error("smtp");
    };
    const log = console.error;
    console.error = () => {};
    expect((await send(A, rep())).status).toBe(200);
    console.error = log;
    deps.mail = ok;
    await send(B, rep());
    expect(mails).toHaveLength(1);
  });

  test("çözülen hata eski sürümde kapalı kalır, yenisinde açılıp haber verir", async () => {
    await send(A, rep());
    const [g] = await list();
    await setResolved(d, g.id, true);
    await send(B, rep());
    expect(await list()).toEqual([]);
    expect(await list("tab=resolved")).toHaveLength(1);
    await send(B, rep({ version: "0.3.0-alpha.10" }));
    expect(await list()).toHaveLength(1);
    expect(mails).toHaveLength(2);
  });

  test("konu satırı ve gövde kaçışlı", async () => {
    await send(A, rep({ message: "<img src=x>\r\nBcc: z" }));
    expect(mails[0].subject).not.toMatch(/[\r\n]/);
    expect(mails[0].html).not.toContain("<img");
  });
});

describe("kurucu sayfası", () => {
  const base = { lang: "tr" as const, origin: "https://x.test", user: null, now: NOW };

  test("süzgeçler", async () => {
    await send(A, rep());
    await send(B, rep({ place: "b", version: "0.3.0-alpha.6" }), rep({ kind: "command", place: "c" }));
    expect(await list()).toHaveLength(2);
    expect((await list("code=BBBBBB")).map((g) => g.place)).toEqual(["b"]);
    expect((await list("version=0.3.0-alpha.5")).map((g) => g.place)).toEqual(["src/a.rs:10"]);
    expect((await list("tab=command")).map((g) => g.place)).toEqual(["c"]);
    expect(parseFilter(new URLSearchParams("tab=x&code=%27&version=y"))).toEqual({ tab: "crashes", version: null, code: null });
  });

  test("rapor metni sayfaya kod olarak giremez; tam kurulum numarası görünmez", async () => {
    const bad = "<script>alert(1)</script>";
    await send(A, rep({ message: bad, place: bad, trace: bad, context: { mods: [bad], culprits: [bad], os: bad } }));
    const [g] = await list();
    const det = (await groupDetail(d, g.id))!;
    for (const h of [errorsPage(base, parseFilter(new URLSearchParams()), [g], ["0.3.0"]), errorPage(base, det.group, det.reports)]) {
      expect(h).not.toContain("<script>alert");
      expect(h).toContain("&lt;script&gt;alert");
      expect(h).not.toContain(A);
    }
  });

  test("yalnız kurucu rozetinin sahibi", async () => {
    const make = (k: string, handle: string) =>
      createAccount(d, { device: k.repeat(64), label: "PC", handle, displayName: handle, avatar: "preset:1" }) as Promise<Account>;
    const [f, o] = [await make("a", "kurucu1"), await make("b", "baska1")];
    await d.query(`insert into emblem_specials (account_id, special) values ($1, 'founder'), ($2, 'tester')`, [f.id, o.id]);
    expect(await isFounder(d, f.id)).toBe(true);
    expect(await isFounder(d, o.id)).toBe(false);
  });
});
