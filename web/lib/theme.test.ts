import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { notFoundPage } from "./html.js";
import { privacyPage } from "./privacy.js";
import { sitePage } from "./site.js";
import { termsPage } from "./terms.js";
import { APP_TOKENS, documentHtml, langHref, siteFooter, siteHeader } from "./theme.js";

describe("tema", () => {
  test("site token'ları uygulamanınkiyle aynı", () => {
    const css = readFileSync(fileURLToPath(new URL("../../src/styles/tokens.css", import.meta.url)), "utf8");
    for (const [name, value] of Object.entries(APP_TOKENS)) {
      const m = new RegExp(`${name}:\\s*([^;]+);`).exec(css);
      expect(m, name).not.toBeNull();
      expect(m![1].trim().toLowerCase(), name).toBe(String(value).toLowerCase());
    }
  });

  test("dil bağlantısı yalnız aynı sitede kalır", () => {
    expect(langHref("/terms", "en")).toBe("/terms?lang=en");
    expect(langHref("/join/K7M2QX?lang=tr", "en")).toBe("/join/K7M2QX?lang=en");
    expect(langHref("//evil.example/x", "tr")).toBe("/?lang=tr");
    expect(langHref("https://evil.example", "tr")).toBe("/?lang=tr");
  });

  test("üst çubuk: oturuma göre giriş ya da kullanıcı", () => {
    // Dil üst çubukta da var: aynı sayfanın öbür dildeki adresi.
    expect(siteHeader({ lang: "tr", path: "/download" })).toContain('class="swap" href="/download?lang=en"');
    expect(siteHeader({ lang: "en", path: "/guide/x", alt: { tr: "/rehber/y", en: "/guide/x" } })).toContain('class="swap" href="/rehber/y?lang=tr"');
    expect(siteHeader({ lang: "tr", path: "/" })).toContain('href="/login"');
    expect(siteHeader({ lang: "tr", path: "/", user: "session" })).toContain('href="/account"');
    const me = siteHeader({ lang: "en", path: "/", user: { handle: "firat", avatar: "/heads/preset-0.png" } });
    expect(me).toContain("@firat");
    expect(siteHeader({ lang: "tr", path: "/", user: { handle: '<x"', avatar: "/a.png" } })).not.toContain('<x"');
  });

  test("alt bilgide yasal sayfalar ve iletişim var", () => {
    const f = siteFooter("tr", "/");
    for (const href of ["/privacy", "/terms", "/contributors", "https://discord.gg/ghRw8YHwfH", "mailto:firattunaarslan@gmail.com", "/LICENSE"]) expect(f).toContain(href);
    expect(siteFooter("en", "/").toLowerCase()).toContain("terms of service");
  });

  test("belge: nonce'lu betik ve font önyüklemesi", () => {
    const html = documentHtml(
      { lang: "tr", path: "/", head: { title: "T", desc: "D", url: "https://x/", image: "https://x/i.png" }, script: { nonce: "abc", code: "1" } },
      "<main></main>",
    );
    expect(html).toContain('<script nonce="abc">');
    // Dokunma: tarayıcının parlaması kapalı, yerine kendi kırıntılarımız.
    expect(html).toContain("-webkit-tap-highlight-color:transparent");
    expect(html).toContain("kirinti");
    expect(html).toContain("/fonts/inter-latin-wght-normal.woff2");
    expect(html).toContain('<html lang="tr"');
  });

  test("tüm sayfalar ortak üst çubuk ve alt bilgiyle", () => {
    const pages = [
      sitePage("tr", "https://x", null, "n"),
      sitePage("en", "https://x", null, "n"),
      privacyPage("tr", "https://x"),
      termsPage("en", "https://x"),
      notFoundPage("tr", "https://x"),
    ];
    for (const p of pages) {
      expect(p).toContain('class="bar');
      expect(p).toContain('class="foot"');
      expect(p).toContain("/terms");
    }
  });

  test("ana sayfa iki dilde, bölümleriyle", () => {
    const tr = sitePage("tr", "https://x", { version: "1.2.3", url: "u", size: 6_400_000, prerelease: false }, "n");
    for (const id of ["how", "features", "join", "faq", "download"]) expect(tr).toContain(`id="${id}"`);
    expect(tr).toContain("Davet kodum var");
    expect(sitePage("en", "https://x", null, "n")).toContain("I have a code");
    // Betik metni JSON içinde; "</script>" ile kaçamaz.
    expect(tr.match(/<\/script>/g)!.length).toBe(6);
    expect(tr).toContain('src="/site/cine.js"');
    // Sahne düzeni ilk yazıdan önce kurulur (yazılar açılışta üst üste görünmesin).
    expect(tr.indexOf('c.add("cine-on")')).toBeGreaterThan(tr.indexOf('id="cine"'));
    expect(tr.indexOf('c.add("cine-on")')).toBeLessThan(tr.indexOf('class="c-cap'));
  });
});
