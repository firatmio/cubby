import { describe, expect, test } from "bun:test";
import { joinPage } from "./join-page.js";
import { sitePage } from "./site.js";

describe("joinPage", () => {
  test("kod formu, maden sahnesi ve betik", () => {
    const h = joinPage("tr", "https://cubby.test", "n0nce");
    expect(h).toContain('<form class="jform" action="/join" method="get"');
    expect(h).toContain('class="scene mine"');
    expect(h).toContain('<script nonce="n0nce">function initJoin(root,T)');
    expect(h).toContain('id="jtext"');
    expect(h).toContain("Kodun mu var?");
  });

  test("İngilizce", () => {
    const h = joinPage("en", "https://cubby.test", "n");
    expect(h).toContain("Got a code?");
    expect(h).toContain("No Cubby yet?");
  });

  test("üst çubuktaki Katıl bu sayfaya gider; ana sayfadaki bölüm yerinde", () => {
    const home = sitePage("tr", "https://cubby.test", null, "n");
    expect(home).toContain('<a href="/join" data-s="join"');
    expect(home).toContain('<section class="join features" id="join">');
    expect(home).toContain('<form class="jform" action="/join" method="get"');
  });
});
