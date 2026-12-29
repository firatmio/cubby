import { describe, expect, test } from "bun:test";
import { helloCard, helloName, helloResponse, photoUrl } from "./hello.js";
import { decodePng, encodePng } from "./png.js";

const HASH = "0123456789abcdef0123456789abcdef";
const red = encodePng(8, 8, new Uint8Array(8 * 8 * 3).map((_, i) => (i % 3 ? 0 : 255)));
const pixel = (png: Uint8Array, x: number, y: number) => {
  const im = decodePng(png, 4096)!;
  return [...im.px.subarray((y * im.w + x) * 4, (y * im.w + x) * 4 + 3)];
};
const ask = (qs: string, http: () => Promise<Response>) => helloResponse(new URLSearchParams(qs), http as unknown as typeof fetch);

describe("karşılama kartı", () => {
  test("yalnız Discord kullanıcı adı yazılır", () => {
    expect(helloName("deniz_01.x")).toBe("deniz_01.x");
    for (const n of [null, "", "a", "Deniz", "iki kelime", "<b>", "a".repeat(33), "{user(name)}"]) expect(helloName(n)).toBeNull();
  });

  test("kullanıcı adında geçebilecek her harf çizilir", () => {
    for (const n of ["abcdefghijklmnopqrstuvwxyz", "0123456789._"]) expect(decodePng(helloCard(n, null), 4096)?.w).toBe(1200);
  });

  test("fotoğraf yalnız Discord'dan, küçük ve hareketsiz istenir", () => {
    expect(photoUrl(`https://cdn.discordapp.com/avatars/12/a_${HASH}.gif?size=1024`)).toBe(`https://cdn.discordapp.com/avatars/12/a_${HASH}.png?size=256`);
    expect(photoUrl("https://cdn.discordapp.com/embed/avatars/3.png")).toBe("https://cdn.discordapp.com/embed/avatars/3.png?size=256");
    expect(photoUrl(`https://cdn.discordapp.com/guilds/1/users/2/avatars/${HASH}.png`)).toContain("/guilds/1/users/2/avatars/");
    for (const a of [null, "http://localhost/x.png", `https://cdn.discordapp.com.kotu.test/avatars/1/${HASH}.png`, `https://cdn.discordapp.com/avatars/../${HASH}.png`, "https://cdn.discordapp.com/attachments/1/2/x.png"])
      expect(photoUrl(a)).toBeNull();
  });

  test("fotoğraf yeşil bloğun içine oturur, yoksa blok boş kalır", () => {
    expect(pixel(helloCard("deniz", decodePng(red, 64)), 200, 200)).toEqual([255, 0, 0]);
    const [r, g, b] = pixel(helloCard("deniz", null), 200, 200);
    expect(g).toBeGreaterThan(Math.max(r, b));
  });

  test("kart her durumda çıkar; eksik kart saklanmaz", async () => {
    const a = `n=deniz&a=https://cdn.discordapp.com/avatars/12/${HASH}.png?size=1024`;
    const ok = await ask(a, async () => new Response(Buffer.from(red)));
    expect([ok.status, ok.headers.get("content-type"), ok.headers.get("cache-control")]).toEqual([200, "image/png", "public, max-age=86400"]);
    for (const http of [async () => new Response(null, { status: 404 }), async () => new Response("bozuk"), () => Promise.reject(new Error("ağ yok"))]) {
      const r = await ask(a, http);
      expect([r.status, r.headers.get("cache-control")]).toEqual([200, "no-store"]);
    }
    let asked = false;
    await ask("n=x&a=http://localhost/", async () => ((asked = true), new Response()));
    expect(asked).toBe(false);
  });
});
