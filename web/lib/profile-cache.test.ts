import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createAccount, updateProfile, type Account } from "./accounts.js";
import type { Db } from "./db.js";
import { forgetProfile, loadProfile, profileKey } from "./profile-cache.js";
import { testDb } from "./testdb.js";
import { MemKv } from "./testkit.js";

describe("profil önbelleği (PGlite)", () => {
  let d: Db;
  let n = 0;
  beforeAll(async () => {
    d = await testDb();
  });
  beforeEach(async () => {
    await d.query("truncate accounts, handle_history, account_trash cascade");
  });
  const make = async (handle: string, profilePublic = true): Promise<Account> => {
    const device = (n++).toString(16).padStart(64, "0");
    const a = (await createAccount(d, { device, label: "PC", handle, displayName: handle, avatar: "preset:1" })) as Account;
    await updateProfile(d, a.id, { profilePublic });
    return a;
  };
  /** Sınır sayacı: her önbellek kaçışında bir kez sorulur. */
  const deps = (kv: MemKv, budget = Infinity) => {
    const o = { asked: 0, db: d, kv, allow: async () => ++o.asked <= budget };
    return o;
  };

  test("ikinci okuma önbellekten; sınır yalnız kaçışta sayılır", async () => {
    await make("firat");
    const kv = new MemKv();
    const x = deps(kv);
    const first = await loadProfile(x, "firat");
    expect(first !== "limited" && first.kind).toBe("public");
    for (let i = 0; i < 50; i++) await loadProfile(x, "firat");
    expect(x.asked).toBe(1);
  });

  test("sınır dolunca yeni okuma yok ama önbellekteki profil açılır", async () => {
    await make("firat");
    await make("ali");
    const kv = new MemKv();
    const x = deps(kv, 1);
    expect(await loadProfile(x, "firat")).not.toBe("limited");
    expect(await loadProfile(x, "ali")).toBe("limited");
    expect(await loadProfile(x, "firat")).not.toBe("limited");
  });

  test("olmayan ad ve gizli profil de önbelleklenir; gizlide dünya ve arkadaş yok", async () => {
    await make("gizli", false);
    const kv = new MemKv();
    const x = deps(kv);
    expect(await loadProfile(x, "yok")).toEqual({ kind: "missing" });
    await loadProfile(x, "yok");
    const p = await loadProfile(x, "gizli");
    expect(p !== "limited" && p.kind).toBe("private");
    expect(Object.keys(p as object)).not.toContain("worlds");
    await loadProfile(x, "gizli");
    expect(x.asked).toBe(2);
  });

  test("sahibi önbelleği atlar; gizli profilini tam görür ama önbelleğe yazılmaz", async () => {
    await make("gizli", false);
    const kv = new MemKv();
    const x = deps(kv);
    const own = await loadProfile(x, "gizli", true);
    expect(own !== "limited" && own.kind).toBe("public");
    expect(kv.m.has(profileKey("gizli"))).toBe(false);
    expect(x.asked).toBe(0);
  });

  test("değişince unutulur: yeni ad görünür", async () => {
    const a = await make("firat");
    const kv = new MemKv();
    const x = deps(kv);
    await loadProfile(x, "firat");
    await updateProfile(d, a.id, { displayName: "Yeni" });
    const stale = await loadProfile(x, "firat");
    expect(stale !== "limited" && stale.kind === "public" && stale.account.displayName).toBe("firat");
    await forgetProfile(kv, "firat", null);
    const fresh = await loadProfile(x, "firat");
    expect(fresh !== "limited" && fresh.kind === "public" && fresh.account.displayName).toBe("Yeni");
  });
});
