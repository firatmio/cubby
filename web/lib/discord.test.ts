import { beforeAll, describe, expect, test } from "bun:test";
import { codeFrom, handleDiscord, type Deps } from "./discord.js";
import { COMMANDS, EPHEMERAL, GUILD_ID, HELP, HELP_CHANNEL, WORLD_CHANNELS, escapeMd } from "./discord-ui.js";
import { bullets, shortNotes } from "./notes.js";
import type { InvitePreview } from "./preview.js";

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
let pair: CryptoKeyPair;
let publicKey = "";
beforeAll(async () => {
  pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  publicKey = hex(await crypto.subtle.exportKey("raw", pair.publicKey));
});

const world: InvitePreview = {
  world: "Kuzey *Ormanı* @everyone",
  tech: "Fabric 0.19.5 · Minecraft 1.21.1",
  host: "Alex",
  cover: "/api/cover?code=Q4R8TW&v=3",
  status: { state: "open", players: 2, maxPlayers: 8 },
  shared: null,
  mods: 4,
  hostProfile: null,
};
const release = { version: "0.3.0", url: "https://dl.test/x.exe", size: 6_000_000, prerelease: true, notes: "Bir şey eklendi. İkinci şey düzeldi." };

function deps(over: Partial<Deps> = {}): Deps {
  const seen = new Set<string>();
  return {
    publicKey,
    origin: "https://cubby.test",
    now: 1_800_000_000,
    preview: async (c) => (c === "Q4R8TW" ? world : null),
    release: async () => release,
    limit: async () => true,
    once: async (k) => !seen.has(k) && !!seen.add(k),
    account: {
      linked: async () => null,
      profile: async () => ({ kind: "missing" }),
      worlds: async () => [],
      credits: async () => Promise.reject(new Error("yok")),
    },
    background: () => {},
    finish: async () => {},
    ...over,
  };
}

async function signed(body: string, ts = "1800000000") {
  const sig = await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, new TextEncoder().encode(ts + body));
  return { "x-signature-ed25519": hex(sig), "x-signature-timestamp": ts };
}
async function send(i: unknown, d = deps(), headers?: Record<string, string>) {
  const body = JSON.stringify(i);
  return handleDiscord(new Request("https://cubby.test/api/discord", { method: "POST", body, headers: headers ?? (await signed(body)) }), d);
}
const base = { guild_id: GUILD_ID, channel_id: WORLD_CHANNELS[0], locale: "tr", member: { user: { id: "42" } } };
const cmd = (name: string, options: Record<string, unknown> = {}, over = {}) => ({
  ...base,
  type: 2,
  data: { name, options: Object.entries(options).map(([n, value]) => ({ name: n, value })) },
  ...over,
});
const press = (custom_id: string, over = {}) => ({ ...base, type: 3, message: { id: "m1" }, data: { custom_id }, ...over });

type Reply = { type: number; data: { flags: number; allowed_mentions: { parse: string[] }; components: unknown[] } };
async function ask(i: unknown, d = deps()) {
  const res = await send(i, d);
  expect(res.status).toBe(200);
  const r = (await res.json()) as Reply;
  return { ...r, text: JSON.stringify(r.data.components), hidden: (r.data.flags & EPHEMERAL) !== 0 };
}

describe("imza", () => {
  test("PING'e PONG", async () => {
    expect(await (await send({ type: 1 })).json()).toEqual({ type: 1 });
  });
  test("eksik, yanlış ve başka gövdenin imzası 401", async () => {
    expect((await send({ type: 1 }, deps(), {})).status).toBe(401);
    expect((await send({ type: 1 }, deps(), { "x-signature-ed25519": "00".repeat(64), "x-signature-timestamp": "1" })).status).toBe(401);
    expect((await send({ type: 1 }, deps(), await signed('{"type":2}'))).status).toBe(401);
    expect((await send({ type: 1 }, deps({ publicKey: "" }))).status).toBe(401);
  });
  test("başka sunucudan ve özel mesajdan çalışmaz", async () => {
    expect((await ask(cmd("download", {}, { guild_id: "1" }))).text).toContain("yalnız Cubby sunucusunda");
    expect((await ask(cmd("download", {}, { guild_id: undefined, locale: "en-US" }))).text).toContain("only work in the Cubby server");
  });
});

describe("komutlar", () => {
  test("dil yazanın Discord'undan; varsayılan yalnız yazana", async () => {
    const tr = await ask(cmd("download"));
    expect(tr.hidden).toBe(true);
    expect(tr.text).toContain("Cubby'yi indir");
    const en = await ask(cmd("download", {}, { locale: "de" }));
    expect(en.text).toContain("Download Cubby");
    expect(en.text).not.toContain("İndir");
  });
  test("herkese göster: Türkçe, altında İngilizce", async () => {
    const r = await ask(cmd("download", { public: true }, { locale: "en-US" }));
    expect(r.hidden).toBe(false);
    expect(r.text).toContain("Cubby'yi indir");
    expect(r.text).toContain("-# Install it");
  });
  test("sürüm notları maddeli; GitHub'dan yanıt yoksa yalnız bağlantı", async () => {
    expect((await ask(cmd("version"))).text).toContain("- Bir şey eklendi.\\n- İkinci şey düzeldi.");
    const none = await ask(cmd("version"), deps({ release: () => new Promise(() => {}) }));
    expect(none.text).toContain("/releases");
    expect((await ask(cmd("download"), deps({ release: async () => Promise.reject(new Error("x")) }))).text).toContain("/download");
  });
  test("her yardım konusu iki dilde, yardım kanalına yönlendirir", async () => {
    for (const topic of Object.keys(HELP))
      for (const locale of ["tr", "en-US"]) {
        const r = await ask(cmd("help", { topic }, { locale }));
        expect(r.text).toContain(`<#${HELP_CHANNEL}>`);
      }
  });
});

describe("dünya kartı", () => {
  test("bağlantı ve kod biçimleri", () => {
    for (const s of ["k7m-2qx", " K7M 2QX ", "https://cubby.quacomes.com/join/K7M2QX", "https://x.test/join?code=K7M-2QX&a=1", "cubby://join?c=K7M2QX"])
      expect(codeFrom(s)).toBe("K7M2QX");
    for (const s of ["", "K7M", "https://x.test/", "K7M2Q0"]) expect(codeFrom(s)).toBeNull();
  });
  test("önce yalnız yazana, uyarıyla", async () => {
    expect((await ask(cmd("world", { code: "K7M-2QX" }))).text).toContain("bir sahibi var");
    const r = await ask(cmd("world", { code: "Q4R-8TW" }));
    expect(r.hidden).toBe(true);
    expect(r.text).toContain("davet bağlantını açabilir");
    expect(r.text).toContain("share:Q4R8TW");
    expect(r.text).toContain("https://cubby.test/api/cover?code=Q4R8TW&v=3");
  });
  test("yalnız iki kanalda; alt başlık kanalı sayılır", async () => {
    expect((await ask(cmd("world", { code: "Q4R8TW" }, { channel_id: "9" }))).text).toContain(`<#${WORLD_CHANNELS[1]}>`);
    expect((await ask(cmd("world", { code: "Q4R8TW" }, { channel_id: "9", channel: { parent_id: WORLD_CHANNELS[1] } }))).text).toContain("share:");
    expect((await ask(press("share:Q4R8TW", { channel_id: "9" }))).hidden).toBe(true);
  });
  test("bozuk kod, olmayan davet ve sınır", async () => {
    expect((await ask(cmd("world", { code: "abc" }))).text).toContain("okuyamadım");
    expect((await ask(cmd("world", { code: "K7M2QZ" }))).text).toContain("bulamadım");
    const keys: string[] = [];
    const r = await ask(cmd("world", { code: "Q4R8TW" }), deps({ limit: async (n, k) => (keys.push(`${n}:${k}`), false) }));
    expect(r.text).toContain("çok hızlı".replace("ç", "Ç"));
    expect(keys).toEqual(["discord-lookup:42"]);
  });
  test("paylaş bir kez; kart herkese açık, kimseyi etiketlemez, ad biçimlenmez", async () => {
    const d = deps();
    const card = await ask(press("share:Q4R8TW"), d);
    expect(card.type).toBe(4);
    expect(card.hidden).toBe(false);
    expect(card.data.allowed_mentions.parse).toEqual([]);
    expect(card.text).toContain("https://cubby.test/join/Q4R8TW");
    expect(card.text).toContain("<@42>");
    expect(card.text).toContain("Kuzey \\\\*Ormanı\\\\* \\\\@everyone");
    const again = await ask(press("share:Q4R8TW"), d);
    expect(again.hidden).toBe(true);
    expect(again.text).toContain("zaten paylaştın");
  });
  test("yenile kartı yerinde değiştirir, paylaşan ve dil aynı kalır", async () => {
    const r = await ask(press("refresh:Q4R8TW:42:tr", { member: { user: { id: "7" } }, locale: "en-US" }));
    expect(r.type).toBe(7);
    expect(r.text).toContain("remove:Q4R8TW:42:tr");
    expect(r.text).toContain("2 oyuncu oyunda");
    const gone = await ask(press("refresh:K7M2QZ:42:tr"));
    expect(gone.type).toBe(7);
    expect(gone.text).toContain("artık geçerli değil");
    expect(gone.text).not.toContain("custom_id");
  });
  test("yalnız paylaşan kaldırır", async () => {
    const other = await ask(press("remove:Q4R8TW:42:tr", { member: { user: { id: "7" } } }));
    expect(other.type).toBe(4);
    expect(other.hidden).toBe(true);
    const mine = await ask(press("remove:Q4R8TW:42:tr"));
    expect(mine.type).toBe(7);
    expect(mine.text).not.toContain("Q4R");
  });
  test("altyapı hatası oyuncuya kısa bildirim olur", async () => {
    const r = await ask(cmd("world", { code: "Q4R8TW" }), deps({ preview: async () => Promise.reject(new Error("redis")) }));
    expect(r.hidden).toBe(true);
    expect(r.text).toContain("Birazdan tekrar dene");
  });
});

describe("Discord sınırları", () => {
  test("metin toplamı 4000'i aşmaz", async () => {
    const long = `${"- çok uzun bir yenilik maddesi\n".repeat(400)}`;
    const r = await ask(cmd("version", { public: true }), deps({ release: async () => ({ ...release, notes: long }) }));
    const texts = [...r.text.matchAll(/"type":10,"content":"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`) as string);
    expect(texts.join("").length).toBeLessThan(4000);
    expect(shortNotes("a".repeat(5000)).length).toBeLessThan(3100);
  });
  test("komut adları küçük harf ve kurala uygun, açıklamalar 100 karakteri aşmaz", () => {
    const walk = (o: Record<string, unknown>) => {
      const loc = (o.name_localizations as { tr: string }).tr;
      for (const n of [o.name as string, loc]) {
        expect(n).toMatch(/^[-_\p{L}\p{N}]{1,32}$/u);
        expect(n).toBe(n.toLowerCase());
      }
      for (const d of [o.description as string, (o.description_localizations as { tr: string }).tr]) {
        expect(d.length).toBeGreaterThan(0);
        expect(d.length).toBeLessThanOrEqual(100);
      }
      for (const c of (o.options as Record<string, unknown>[] | undefined) ?? []) walk(c);
    };
    for (const c of COMMANDS) walk(c);
  });
  test("ad kaçışı bağlantıyı da kırar, satırı tek yapar", () => {
    expect(escapeMd("a\n# b https://x.y")).toBe("a \\# b https\\:\\/\\/x\\.y");
  });
  test("tek paragraf maddelenir, satırlı not olduğu gibi", () => {
    expect(bullets("Bir. İki.")).toBe("- Bir.\n- İki.");
    expect(bullets("- a\n- b")).toBe("- a\n- b");
  });
});
