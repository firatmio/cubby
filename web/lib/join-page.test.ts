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

  test("köprü sahnesi nonce ile gelir; eski sahne yedek olarak durur", () => {
    const h = joinPage("tr", "https://cubby.test", "n0nce");
    for (const f of ["motor", "kopru"]) expect(h).toContain(`<script nonce="n0nce" src="/site/${f}.js" defer>`);
    expect(h).toContain('<canvas id="kopru">');
    expect(h.indexOf('classList.add("k3")')).toBeLessThan(h.indexOf("<body>"));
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
