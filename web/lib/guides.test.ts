import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { GET, HEAD } from "../api/page.js";
import { downloadPage } from "./download-page.js";
import { GUIDES, guidePage, guidesPage, sitemapXml } from "./guides.js";
import { notFoundPage } from "./html.js";
import { sitePage } from "./site.js";

const O = "https://cubby.test";

describe("arama motorları", () => {
  test("her dilin kendi asıl adresi var", () => {
    const tr = sitePage("tr", O, null, "n");
    expect(tr).toContain(`<link rel="canonical" href="${O}/tr">`);
    expect(tr).toContain(`hreflang="x-default" href="${O}/"`);
    expect(sitePage("en", O, null, "n")).toContain(`<link rel="canonical" href="${O}/">`);
    expect(downloadPage("tr", O, null)).toContain(`<link rel="canonical" href="${O}/tr/download">`);
    expect(notFoundPage("tr", O)).not.toContain("canonical");
  });

  test("yapısal veri geçerli JSON", () => {
    for (const h of [sitePage("tr", O, null, "n"), guidePage("en", GUIDES[0].en.slug, O)!]) {
      const m = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(h)!;
      expect(JSON.parse(m[1])[0]["@context"]).toBe("https://schema.org");
    }
  });

  test("rehber iki dilde birbirine bağlı; bilinmeyen ad yok", () => {
    for (const g of GUIDES)
      for (const l of ["tr", "en"] as const) {
        const h = guidePage(l, g[l].slug, O)!;
        expect(h.match(/<h1>/g)!.length).toBe(1);
        expect(h).toContain(`hreflang="tr" href="${O}/rehber/${g.tr.slug}"`);
        expect(h).toContain(`href="/guide/${g.en.slug}?lang=en"`);
        expect(g[l].desc.length).toBeLessThanOrEqual(165);
        expect(guidesPage(l, O)).toContain(g[l].slug);
        expect(sitemapXml(O)).toContain(`/${g[l].slug}</loc>`);
      }
    expect(guidePage("tr", "yok", O)).toBeNull();
    expect(guidePage("tr", GUIDES[0].en.slug, O)).toBeNull();
  });

  test("uçlar: rehber, 404, site haritası, yalnız başlık", async () => {
    const get = (q: string) => GET(new Request(`${O}/api/page?${q}`));
    expect((await get(`guide=${GUIDES[0].tr.slug}&lang=tr`)).status).toBe(200);
    expect((await get("guide=yok&lang=tr")).status).toBe(404);
    expect((await get("sitemap=1")).headers.get("content-type")).toContain("xml");
    const h = await HEAD(new Request(`${O}/api/page?guides=1&lang=en`));
    expect([h.status, await h.text()]).toEqual([200, ""]);
  });

  test("site haritasındaki her adres vercel.json'da karşılanır", () => {
    const v = JSON.parse(readFileSync(fileURLToPath(new URL("../vercel.json", import.meta.url)), "utf8"));
    const rules = (v.rewrites as { source: string }[]).filter((r) => !r.source.includes("(?!")).map((r) => new RegExp(`^${r.source.replace(/:\w+/g, "[^/]+")}$`));
    for (const m of sitemapXml(O).matchAll(/<loc>https:\/\/cubby\.test(.*?)<\/loc>/g)) expect(rules.some((r) => r.test(m[1])), m[1]).toBe(true);
  });
});
