import { describe, expect, test } from "bun:test";
import { TOPIC, confirmSubscription, handleDaily, handlePing, videoMessage, videosIn, type Deps } from "./youtube.js";

const HOOK = "https://discord.test/api/webhooks/1/gizli";
const entry = (id: string, title: string) => `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><title>${title}</title></entry>`;
const feed = (...e: string[]) => `<feed><title>Cubby App</title>${e.join("")}</feed>`;
const A = entry("aaaaaaaaaaa", "One block");
const B = entry("bbbbbbbbbbb", "Tom &amp; Max&#39;s [world]");

function setup(xml: string, over: Partial<Deps> = {}, discord = 200) {
  const seen = new Set<string>();
  const sent: { content: string }[] = [];
  const subs: URLSearchParams[] = [];
  const state = { xml, discord };
  const d: Deps = {
    webhook: HOOK,
    cronSecret: "anahtar",
    callback: "https://cubby.test/api/youtube",
    fetch: async (url, init) => {
      if (url.startsWith(HOOK)) {
        if (state.discord === 200) sent.push(JSON.parse(String(init?.body)));
        return new Response("{}", { status: state.discord });
      }
      if (url.includes("pubsubhubbub")) {
        subs.push(init?.body as URLSearchParams);
        return new Response(null, { status: 202 });
      }
      return new Response(state.xml);
    },
    claim: async (id) => !seen.has(id) && !!seen.add(id),
    release: async (id) => void seen.delete(id),
    limit: async () => true,
    ...over,
  };
  return { d, sent, subs, state };
}
const ping = (body: string, d: Deps) => handlePing(new Request("https://cubby.test/api/youtube", { method: "POST", body }), d);
const daily = (d: Deps, auth = "Bearer anahtar") => handleDaily(new Request("https://cubby.test/api/youtube", { headers: { authorization: auth } }), d);

describe("akış", () => {
  test("eskiden yeniye, kaçışlar çözülür", () => {
    expect(videosIn(feed(B, A))).toEqual([
      { id: "aaaaaaaaaaa", title: "One block" },
      { id: "bbbbbbbbbbb", title: "Tom & Max's [world]" },
    ]);
  });
  test("başlık biçimi bozamaz ve kimseyi etiketlemez", () => {
    const m = videoMessage({ id: "aaaaaaaaaaa", title: "a](https://kotu.test) @everyone" });
    expect(m.content).toContain("a\\]\\(https://kotu.test\\) @everyone](https://www.youtube.com/watch?v=aaaaaaaaaaa)");
    expect(m.allowed_mentions).toEqual({ parse: [] });
  });
});

describe("abonelik doğrulama", () => {
  const q = (over = {}) => new URLSearchParams({ "hub.mode": "subscribe", "hub.topic": TOPIC, "hub.challenge": "12345", ...over });
  test("kendi kanalımız", async () => {
    const r = confirmSubscription(q());
    expect([r.status, await r.text()]).toEqual([200, "12345"]);
  });
  test("başka kanal, iptal ve bozuk değer reddedilir", () => {
    for (const o of [{ "hub.topic": "https://x.test" }, { "hub.mode": "unsubscribe" }, { "hub.challenge": "<b>" }]) {
      expect(confirmSubscription(q(o)).status).toBe(404);
    }
  });
});

describe("haber", () => {
  test("video bir kez duyurulur", async () => {
    const { d, sent } = setup(feed(A));
    expect((await ping(feed(A), d)).status).toBe(204);
    expect((await ping(feed(A), d)).status).toBe(204);
    expect(sent.map((m) => m.content)).toEqual(["## New video\n**[One block](https://www.youtube.com/watch?v=aaaaaaaaaaa)**"]);
  });
  test("akışta olmayan (sahte ya da henüz görünmeyen) video duyurulmaz", async () => {
    const { d, sent } = setup(feed());
    expect((await ping(feed(A), d)).status).toBe(503);
    expect(sent).toEqual([]);
  });
  test("Discord'a gidemeyen video sonra yeniden denenir", async () => {
    const { d, sent, state } = setup(feed(A), {}, 500);
    expect((await ping(feed(A), d)).status).toBe(503);
    state.discord = 200;
    expect((await ping(feed(A), d)).status).toBe(204);
    expect(sent.length).toBe(1);
  });
  test("webhook yokken video duyurulmuş sayılmaz", async () => {
    const { d, sent } = setup(feed(A), { webhook: undefined });
    expect((await ping(feed(A), d)).status).toBe(503);
    await ping(feed(A), { ...d, webhook: HOOK });
    expect(sent.length).toBe(1);
  });
  test("sınır aşılınca akışa bakılmaz", async () => {
    const { d } = setup(feed(A), { limit: async () => false });
    expect((await ping(feed(A), d)).status).toBe(429);
  });
});

describe("günlük iş", () => {
  test("anahtarsız çalışmaz", async () => {
    const { d, subs } = setup(feed(A));
    expect((await daily(d, "Bearer yanlis")).status).toBe(401);
    expect((await daily({ ...d, cronSecret: undefined }, "Bearer undefined")).status).toBe(401);
    expect(subs).toEqual([]);
  });
  test("aboneliği yeniler ve kaçanı duyurur", async () => {
    const { d, sent, subs } = setup(feed(B, A));
    expect((await daily(d)).status).toBe(200);
    expect(subs[0].get("hub.callback")).toBe("https://cubby.test/api/youtube");
    expect(sent.length).toBe(2);
  });
});
