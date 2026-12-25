import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";
import { createAccount, updateProfile, type Account } from "./accounts.js";
import type { Db } from "./db.js";
import { accountData, linkedAccount, linkedDiscord, pushRole, shareDiscord, unshareDiscord } from "./discord-account.js";
import { discordPage } from "./discord-page.js";
import { COMMANDS, COMPONENTS_V2, EPHEMERAL, GUILD_ID, LINKED_COMMANDS, creditsMessage, type Message } from "./discord-ui.js";
import { finishReply, handleDiscord, type Deps } from "./discord.js";
import { facePng } from "./face.js";
import { accountByLogin, addLogin, loginsOf } from "./logins.js";
import { finishOAuth, startOAuth, takeState } from "./oauth.js";
import { testDb } from "./testdb.js";
import { MemKv, device } from "./testkit.js";

let d: Db;
let kv: MemKv;
let pair: CryptoKeyPair;
let publicKey = "";
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

beforeAll(async () => {
  d = await testDb();
  pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  publicKey = hex(await crypto.subtle.exportKey("raw", pair.publicKey));
});
beforeEach(async () => {
  await d.query("truncate accounts, handle_history, sessions, account_trash cascade");
  kv = new MemKv();
});

async function account(handle: string): Promise<Account> {
  const a = await createAccount(d, { device: (await device()).id, label: "PC", handle, displayName: `${handle} *ad*`, avatar: "preset:2" });
  if (typeof a === "string") throw new Error(a);
  return a;
}
async function link(a: Account, discord: string) {
  expect(await addLogin(d, a.id, "discord", discord, `d${discord}`)).toBe("ok");
  await shareDiscord(d, a.id, discord);
}

/** Komutu imzalı gönderir, arkadan yazılan cevabı bekler. */
async function run(name: string, user: string, options: Record<string, unknown> = {}, over: Partial<Deps> = {}, locale = "tr") {
  let work: Promise<void> = Promise.resolve();
  let done: Message | null = null;
  const body = JSON.stringify({
    type: 2,
    token: "gizli",
    guild_id: GUILD_ID,
    locale,
    member: { user: { id: user } },
    data: { name, options: Object.entries(options).map(([n, value]) => ({ name: n, value })) },
  });
  const sig = hex(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, new TextEncoder().encode(`1${body}`)));
  const res = await handleDiscord(
    new Request("https://cubby.test/api/discord", { method: "POST", body, headers: { "x-signature-ed25519": sig, "x-signature-timestamp": "1" } }),
    {
      publicKey,
      origin: "https://cubby.test",
      now: 1,
      preview: async () => null,
      release: async () => null,
      limit: async () => true,
      once: async () => true,
      account: accountData(d, kv),
      background: (w) => void (work = w),
      finish: async (_t, m) => void (done = m),
      ...over,
    },
  );
  const first = (await res.json()) as { type: number; data: { flags: number } };
  await work;
  return { first, hidden: (first.data.flags & EPHEMERAL) !== 0, text: JSON.stringify((done as Message | null)?.components ?? null) };
}

describe("bağ", () => {
  test("Discord ile giriş yetmez; bağlayınca bulunur, kapatınca bulunmaz ama giriş yöntemi kalır", async () => {
    const a = await account("ali");
    await addLogin(d, a.id, "discord", "42", "ali_dc");
    expect(await linkedAccount(d, "42")).toBeNull();
    expect(await linkedDiscord(d, a.id)).toBeNull();
    await shareDiscord(d, a.id, "42");
    expect((await linkedAccount(d, "42"))?.id).toBe(a.id);
    expect(await linkedDiscord(d, a.id)).toBe("ali_dc");
    expect((await loginsOf(d, a.id))[0].shared).toBe(true);
    await unshareDiscord(d, a.id);
    expect(await linkedAccount(d, "42")).toBeNull();
    expect((await accountByLogin(d, "discord", "42"))?.id).toBe(a.id);
  });
  test("ikinci Discord birincinin yerine geçer; başkasınınki bağlanamaz", async () => {
    const a = await account("ali");
    await link(a, "42");
    await link(a, "43");
    expect(await linkedAccount(d, "42")).toBeNull();
    expect((await linkedAccount(d, "43"))?.id).toBe(a.id);
    const b = await account("veli");
    expect(await addLogin(d, b.id, "discord", "43", "x")).toBe("login_taken");
    await shareDiscord(d, b.id, "43");
    expect((await linkedAccount(d, "43"))?.id).toBe(a.id);
  });
});

describe("Discord onayı", () => {
  const saved = process.env.DISCORD_BOT_CLIENT_SECRET;
  afterEach(() => {
    if (saved === undefined) delete process.env.DISCORD_BOT_CLIENT_SECRET;
    else process.env.DISCORD_BOT_CLIENT_SECRET = saved;
  });
  test("PKCE'siz, izin ekranıyla; state bir kez geçer ve hesabı taşır", async () => {
    process.env.DISCORD_BOT_CLIENT_SECRET = "gizli";
    const { url, state } = await startOAuth(kv, "discord-bot", "https://cubby.test", "add", "/discord", "hesap");
    const q = new URL(url).searchParams;
    expect(q.get("scope")).toBe("identify role_connections.write");
    expect(q.get("prompt")).toBe("consent");
    expect(q.has("code_challenge")).toBe(false);
    expect(await takeState(kv, "x".repeat(32))).toBeNull();
    const s = (await takeState(kv, state))!;
    expect(s.account).toBe("hesap");
    expect(await takeState(kv, state)).toBeNull();

    const bodies: string[] = [];
    const http = (async (u: string, init: RequestInit) => {
      if (u.endsWith("/token")) {
        bodies.push(String(init.body));
        return Response.json({ access_token: "tok" });
      }
      return Response.json({ id: "42", username: "ali" });
    }) as unknown as typeof fetch;
    expect(await finishOAuth(s, "kod", "https://cubby.test", http)).toEqual({ subject: "42", label: "ali", accessToken: "tok" });
    expect(bodies[0]).not.toContain("code_verifier");
  });
  test("rol bilgisi: doğru gövde; Discord reddederse false", async () => {
    let sent: { url: string; body: unknown } | null = null;
    const http = (status: number) =>
      (async (url: string, init: RequestInit) => ((sent = { url, body: JSON.parse(String(init.body)) }), new Response("{}", { status }))) as unknown as typeof fetch;
    expect(await pushRole("tok", "ali", http(200))).toBe(true);
    expect(sent!).toMatchObject({ body: { platform_username: "@ali", metadata: { linked: "1" } } });
    expect(await pushRole("tok", "ali", http(401))).toBe(false);
    expect(await pushRole("tok", "ali", (async () => Promise.reject(new Error("x"))) as unknown as typeof fetch)).toBe(false);
  });
});

describe("komutlar", () => {
  test("önce 'düşünüyor'; bağlı olmayana bağlama düğmesi", async () => {
    for (const name of ["link", ...LINKED_COMMANDS]) {
      const r = await run(name, "42");
      expect(r.first.type).toBe(5);
      expect(r.hidden).toBe(true);
      expect(r.text).toContain("https://cubby.test/discord");
    }
  });
  test("kendi profili: gizliyken yalnız kendine, herkese göster denince gösterilmez", async () => {
    const a = await account("ali");
    await link(a, "42");
    await updateProfile(d, a.id, { profilePublic: false });
    const own = await run("profile", "42");
    expect(own.text).toContain("/u/ali");
    expect(own.text).toContain("/heads/face-2.png");
    expect(own.text).toContain("ali \\\\*ad\\\\*");
    const open = await run("profile", "42", { public: true });
    expect(open.hidden).toBe(false);
    expect(open.text).toContain("Profilin gizli");
    expect(open.text).not.toContain("/u/ali");
  });
  test("başkası: bağlamadıysa söylenmez, gizliyse yalnız gizli, açıksa kart", async () => {
    const [a, b] = [await account("ali"), await account("veli")];
    await link(a, "42");
    await addLogin(d, b.id, "discord", "7", "veli_dc");
    expect((await run("profile", "42", { person: "7" })).text).toContain("bağlamamış");
    await shareDiscord(d, b.id, "7");
    await updateProfile(d, b.id, { profilePublic: false });
    const hidden = await run("profile", "42", { person: "7" });
    expect(hidden.text).toContain("profili gizli");
    expect(hidden.text).not.toContain("veli");
    await updateProfile(d, b.id, { profilePublic: true });
    kv = new MemKv();
    expect((await run("profile", "42", { person: "7" })).text).toContain("/u/veli");
  });
  test("görev, kredi ve dünyalar iki dilde", async () => {
    const a = await account("ali");
    await link(a, "42");
    expect((await run("quests", "42")).text).toContain("Bugün bir arkadaşınla 30 dakika oyna");
    expect((await run("quests", "42", {}, {}, "en-US")).text).toContain("Play with a friend for 30 minutes today");
    expect((await run("credits", "42")).text).toContain("Kredin: 100 CC");
    expect((await run("myworlds", "42")).text).toContain("listelenen dünya yok");
  });
  test("sınır ve hata yine cevaplanır; cevap yazılamazsa istek düşmez", async () => {
    expect((await run("profile", "42", {}, { limit: async () => false })).text).toContain("Çok hızlı");
    const broken = { ...accountData(d, kv), linked: async () => Promise.reject(new Error("db")) };
    expect((await run("profile", "42", {}, { account: broken })).text).toContain("ters gitti");
    expect((await run("link", "42", {}, { finish: async () => Promise.reject(new Error("x")) })).first.type).toBe(5);
  });
  test("ertelenen cevap: görünürlük bayrağı gitmez, belirteç hataya sızmaz", async () => {
    let body: Message | null = null;
    const m: Message = { flags: COMPONENTS_V2 | EPHEMERAL, allowed_mentions: { parse: [] }, components: [] };
    const http = (status: number) => (async (_u: string, i: RequestInit) => ((body = JSON.parse(String(i.body))), new Response("", { status }))) as unknown as typeof fetch;
    await finishReply("gizli", m, http(200));
    expect(body!.flags).toBe(COMPONENTS_V2);
    const e = await finishReply("gizli", m, http(404)).catch((x: Error) => x.message);
    expect(e).toBe("reply 404");
  });
  test("kredi satırları okunur adla", () => {
    const row = (amount: number, reason: string, ref: string) => ({ id: 1, amount, reason, ref, at: 0 });
    const m = creditsMessage("tr", {
      balance: 1250, owned: [], equipped: {}, today: { minutes: 0, cc: 0 }, week: "", quests: [], events: [], now: 0,
      recent: [row(50, "tier", "miner:3"), row(-120, "buy", "yok"), row(10, "quest", "2026-12-25:daily")],
    });
    const s = JSON.stringify(m);
    expect(s).toContain("1.250 CC");
    expect(s).toContain("Elmas");
    expect(s).toContain("−120");
    expect(s).toContain("30 dakika oyna");
  });
  test("Discord'un komut sınırları", () => {
    expect(new Set(COMMANDS.map((c) => c.name)).size).toBe(COMMANDS.length);
    for (const c of COMMANDS) {
      expect(c.description.length).toBeLessThanOrEqual(100);
      expect(c.description_localizations.tr.length).toBeLessThanOrEqual(100);
      expect(c.name_localizations.tr).toMatch(/^[-_\p{L}\p{N}]{1,32}$/u);
    }
    for (const n of LINKED_COMMANDS) expect(COMMANDS.some((c) => c.name === n)).toBe(true);
  });
});

test("sayfa: durumlara göre doğru düğme", () => {
  const v = { lang: "tr" as const, origin: "https://cubby.test", me: null, linked: null, enabled: true, flash: "" };
  expect(discordPage(v)).toContain("Önce Cubby");
  expect(discordPage({ ...v, enabled: false })).not.toContain('href="/discord/start"');
  const on = discordPage({ ...v, linked: "<b>ali", flash: "linked" });
  expect(on).toContain("&lt;b&gt;ali");
  expect(on).toContain("Bağlantılı Roller");
  expect(on).not.toContain('href="/discord/start"');
  expect(discordPage({ ...v, linked: "ali", flash: "norole" })).toContain('href="/discord/start"');
});

describe("yüz", () => {
  const u32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const chunk = (t: string, b: Uint8Array) => [...u32(b.length), ...new TextEncoder().encode(t), ...b, 0, 0, 0, 0];
  const png = (h: number, color: number, depth: number, rows: Uint8Array, extra: number[] = []) =>
    new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ...chunk("IHDR", new Uint8Array([...u32(64), ...u32(h), depth, color, 0, 0, 0])),
      ...extra,
      ...chunk("IDAT", deflateSync(rows)),
      ...chunk("IEND", new Uint8Array()),
    ]);
  /** Çıkan yüzün (0,0) pikseli. */
  const first = (b: Uint8Array | null) => {
    const at = Buffer.from(b!).indexOf("IDAT");
    const len = new DataView(b!.buffer, b!.byteOffset).getUint32(at - 4);
    return [...inflateSync(b!.subarray(at + 4, at + 4 + len)).subarray(1, 4)];
  };
  test("RGBA, şapka üstte; eski 64×32; paletli", () => {
    const rgba = (h: number, hat: boolean) => {
      const r = new Uint8Array((64 * 4 + 1) * h);
      r.set([10, 20, 30, 255], 8 * 257 + 1 + 8 * 4);
      if (hat) r.set([200, 100, 50, 255], 8 * 257 + 1 + 40 * 4);
      return r;
    };
    expect(first(facePng(png(64, 6, 8, rgba(64, false))))).toEqual([10, 20, 30]);
    expect(first(facePng(png(64, 6, 8, rgba(64, true))))).toEqual([200, 100, 50]);
    expect(first(facePng(png(32, 6, 8, rgba(32, false))))).toEqual([10, 20, 30]);
    const pal = new Uint8Array(33 * 64);
    pal[8 * 33 + 1 + 4] = 0x10; // (8,8) → renk 1
    const extra = [...chunk("PLTE", new Uint8Array([0, 0, 0, 7, 8, 9])), ...chunk("tRNS", new Uint8Array([0]))];
    expect(first(facePng(png(64, 3, 4, pal, extra)))).toEqual([7, 8, 9]);
  });
  test("bozuk ya da şişirilmiş dosya null", () => {
    expect(facePng(new Uint8Array(10))).toBeNull();
    expect(facePng(png(64, 6, 8, new Uint8Array(5_000_00)))).toBeNull();
    expect(facePng(png(64, 6, 8, new Uint8Array(10)))).toBeNull();
    for (let i = 0; i < 8; i++) expect(facePng(new Uint8Array(readFileSync(`${import.meta.dir}/../public/heads/preset-${i}.png`)))).not.toBeNull();
  });
});
