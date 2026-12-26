import { describe, expect, test } from "bun:test";
import { avatarResponse, contributors, contributorsFrom, contributorsPage, type Contributor, type Deps } from "./contributors.js";

const O = "https://cubby.test";
const gh = (id: number, login: string, type = "User") => ({ id, login, type, contributions: 1 });
const ALI: Contributor = { id: 1, login: "ali" };
const VELI: Contributor = { id: 2, login: "veli-2" };

/** Saati 10.000; kayıt ve GitHub cevabı verilir, yazılanlar toplanır. */
function deps(over: Partial<Deps> = {}) {
  const written: unknown[] = [];
  const d: Deps = {
    read: async () => null,
    write: async (s) => written.push(s),
    fetch: async () => Response.json([gh(1, "ali"), gh(2, "veli-2")]),
    now: () => 10_000,
    ...over,
  };
  return { d, written };
}

describe("katkıda bulunanlar", () => {
  test("botlar ve bozuk kayıtlar listeye girmez", () => {
    expect(contributorsFrom([gh(1, "ali"), gh(9, "dependabot[bot]", "Bot"), gh(3, '"><script>'), gh(-1, "x"), null, gh(2, "veli-2")])).toEqual([ALI, VELI]);
    expect(contributorsFrom({ message: "rate limited" })).toEqual([]);
  });

  test("liste GitHub'dan okunur ve saklanır; tazeyse GitHub'a gidilmez", async () => {
    const a = deps();
    expect(await contributors(a.d)).toEqual([ALI, VELI]);
    expect(a.written).toEqual([{ at: 10_000, list: [ALI, VELI] }]);
    const b = deps({ read: async () => ({ at: 9_000, list: [ALI] }), fetch: () => Promise.reject(new Error("gidilmemeli")) });
    expect(await contributors(b.d)).toEqual([ALI]);
    expect(b.written).toEqual([]);
  });

  test("eskiyen liste yenilenir; GitHub cevap vermezse son bilinen kalır", async () => {
    const old = { read: async () => ({ at: 0, list: [ALI] }) };
    expect(await contributors(deps(old).d)).toEqual([ALI, VELI]);
    for (const fetch of [() => Promise.reject(new Error("ağ")), async () => new Response("{}", { status: 403 }), async () => Response.json([])]) {
      const x = deps({ ...old, fetch });
      expect(await contributors(x.d)).toEqual([ALI]);
      expect(x.written).toEqual([]);
    }
  });

  test("saklama bozuksa sayfa yine açılır", async () => {
    const x = deps({ read: () => Promise.reject(new Error("redis")), write: () => Promise.reject(new Error("redis")) });
    expect(await contributors(x.d)).toEqual([ALI, VELI]);
  });

  test("fotoğraf yalnız listedeki kişi için ve yalnız resimse verilir", async () => {
    const asked: string[] = [];
    const get = (type: string) => (async (u: string) => (asked.push(u), new Response("x", { headers: { "content-type": type } }))) as unknown as typeof fetch;
    const ok = await avatarResponse("1", [ALI], get("image/png"));
    expect([ok.status, ok.headers.get("content-type"), ok.headers.get("x-content-type-options")]).toEqual([200, "image/png", "nosniff"]);
    expect(asked).toEqual(["https://avatars.githubusercontent.com/u/1?v=4&s=160"]);
    for (const id of ["2", "", "1/../9", "https://kotu.test"]) expect((await avatarResponse(id, [ALI], get("image/png"))).status).toBe(404);
    expect(asked.length).toBe(1);
    for (const type of ["text/html", "image/svg+xml"]) expect((await avatarResponse("1", [ALI], get(type))).status).toBe(404);
  });

  test("sayfa iki dilde: fotoğraf, ad ve profil bağlantısı; resimler kendi adresimizden", () => {
    for (const lang of ["tr", "en"] as const) {
      const p = contributorsPage(lang, O, [ALI, VELI]);
      expect(p).toContain('<a href="https://github.com/veli-2" rel="noopener"><img src="/contributors/2"');
      expect(p).toContain("<span>veli-2</span>");
      expect(p).not.toContain("githubusercontent");
      expect(p).toContain("CONTRIBUTING.md");
      expect(p).toContain(`<link rel="canonical" href="${O}${lang === "tr" ? "/tr" : ""}/contributors">`);
    }
    // Liste alınamasa da sayfa ve boş yer durur.
    expect(contributorsPage("tr", O, [])).toContain("Sıradaki sen ol");
  });
});
