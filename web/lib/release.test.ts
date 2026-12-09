import { afterEach, describe, expect, test } from "bun:test";
import { latestFrom, latestRelease } from "./release.js";

const rel = (tag: string, prerelease: boolean) => ({
  tag_name: tag,
  prerelease,
  draft: false,
  body: "",
  published_at: null,
  assets: [
    { name: `Cubby_${tag.slice(1)}_x64-setup.exe`, browser_download_url: `https://dl.test/${tag}.exe`, size: 6_000_000 },
    { name: `Cubby_${tag.slice(1)}_x64-setup.exe.sig`, browser_download_url: `https://dl.test/${tag}.sig`, size: 400 },
  ],
});

describe("son sürüm", () => {
  test("tam sürüm varsa onu seçer", () => {
    const l = latestFrom([rel("v0.3.0-beta.2", true), rel("v0.2.1", false), rel("v0.2.0", false)] as never);
    expect(l?.version).toBe("0.2.1");
    expect(l?.url).toBe("https://dl.test/v0.2.1.exe");
  });

  test("tam sürüm yoksa en yeni betayı seçer", () => {
    const l = latestFrom([rel("v0.2.0-beta.6", true), rel("v0.2.0-beta.7", true)] as never);
    expect(l?.version).toBe("0.2.0-beta.7");
    expect(l?.prerelease).toBe(true);
  });

  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("Redis yokken de sürümü döndürür", async () => {
    for (const k of ["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN"]) delete process.env[k];
    globalThis.fetch = (async () => new Response(JSON.stringify([rel("v0.2.0-beta.7", true)]))) as unknown as typeof fetch;
    expect((await latestRelease())?.url).toBe("https://dl.test/v0.2.0-beta.7.exe");
  });
});
