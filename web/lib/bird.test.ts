import { describe, expect, test } from "bun:test";
import type { Account } from "./accounts.js";
import { BIRD_CODE, BIRD_PATH } from "./bird.js";
import { birdPage } from "./bird-page.js";
import { ALPHABET, newCode } from "./code.js";
import { cabinetHtml, emblemItem } from "./emblems.js";
import { JOIN_SCRIPT } from "./join-widget.js";
import { safeNext } from "./web-auth.js";
import { GET as join } from "../api/join.js";
import { GET as peek } from "../api/peek.js";

const bytes = (code: string) => [...code].map((c) => ALPHABET.indexOf(c));
const me = { id: "u", handle: "ali", displayName: "Ali", avatar: "preset:0", avatarVersion: 0, equipped: {} } as unknown as Account;

describe("K7M-2QX", () => {
  test("hiçbir dünyaya verilmez", () => {
    const seq = [bytes(BIRD_CODE), bytes("Q4R8TW")];
    const code = newCode((b) => {
      b.set(seq.shift()!);
      b.fill(255, 6);
      return b;
    });
    expect(code).toBe("Q4R8TW");
    expect(seq).toHaveLength(0);
  });

  test("Katıl ve bağlantı, veritabanına bakmadan kuşun sayfasına gider", async () => {
    const r = await peek(new Request("https://x.test/api/peek?code=k7m-2qx"));
    expect(await r.json()).toEqual({ code: BIRD_CODE, go: BIRD_PATH });
    expect(JOIN_SCRIPT).toContain(`r.go==="${BIRD_PATH}"`);
    for (const c of ["K7M2QX", "k7m-2qx"]) {
      const j = await join(new Request(`https://x.test/join?code=${c}`));
      expect([j.status, j.headers.get("location")]).toEqual([307, BIRD_PATH]);
    }
    const { rewrites } = (await import("../vercel.json")).default as { rewrites: { source: string }[] };
    const at = (s: string) => rewrites.findIndex((x) => x.source === s);
    expect(at(BIRD_PATH)).toBeGreaterThanOrEqual(0);
    expect(at(BIRD_PATH)).toBeLessThan(at("/join/:code"));
  });

  test("girişten sonra buraya dönülür, başka davete dönülmez", () => {
    expect(safeNext(BIRD_PATH)).toBe(BIRD_PATH);
    for (const s of ["/join/Q4R-8TW", BIRD_PATH + "/x", "//x.test" + BIRD_PATH]) expect(safeNext(s)).toBeNull();
  });

  test("sayfanın hâlleri, iki dilde", () => {
    const v = { lang: "tr" as const, origin: "https://x.test", me: null, has: false, fresh: false };
    const out = birdPage(v);
    expect(out).toContain("Bu kodu nereden bulduğunu biliyoruz.");
    expect(out).toContain("op=bird.take");
    expect(out).toContain("Hesabın yoksa");
    expect(birdPage({ ...v, me })).not.toContain("Hesabın yoksa");
    const got = birdPage({ ...v, me, has: true, fresh: true });
    expect(got).toContain("412 Gün rozeti senin");
    expect(got).toContain('href="/u/ali"');
    expect(got).not.toContain("op=bird.take");
    expect(birdPage({ ...v, me, has: true })).toContain("Kuş seni hatırlıyor.");
    expect(birdPage({ ...v, lang: "en" })).toContain("We know where you found this code.");
  });

  test("rozeti olmayanın sayfasında görünmez", () => {
    const s = { progress: { miner: 50 }, specials: ["first"], shelf: ["412"] };
    expect(emblemItem("tr", s, "412")).toBeNull();
    expect(cabinetHtml("tr", s)).not.toContain("412 Gün");
  });
});
