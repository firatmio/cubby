import { describe, expect, test } from "bun:test";
import { downloadPage } from "./download-page.js";

const rel = { version: "1.2.3", url: "https://example.test/a.exe", size: 6_400_000, prerelease: false };

describe("downloadPage", () => {
  test("düğme kurulum dosyasının adresine gider, sürüm ve boyut görünür", () => {
    const h = downloadPage("tr", "https://cubby.test", rel);
    expect(h).toContain('href="/download/windows"');
    expect(h).toContain("Sürüm 1.2.3");
    // Boyut tam kurulumun; ana düğme indiriciyi indirir, boyut altındaki bağlantıda.
    expect(h).toContain('<a class="full deskv" data-indir href="/download/windows/full">Tam kurulum dosyası <small>· 6.1 MB</small></a>');
    expect(h).toContain("Ek bilgi › Yine de çalıştır");
    expect(h).toContain("Cubby&#39;yi indir");
  });

  test("İngilizce", () => {
    const h = downloadPage("en", "https://cubby.test", rel);
    expect(h).toContain("Download for Windows");
    expect(h).toContain('href="/download/windows/full">Full installer');
    expect(h).toContain("Hi! I made Cubby.");
  });

  test("sürüm bilinmiyorsa da düğme çalışır", () => {
    const h = downloadPage("tr", "https://cubby.test", null);
    expect(h).toContain('href="/download/windows"');
    expect(h).toContain(`<ul class="facts"><li>Windows 10 / 11</li>`);
    expect(h).toContain('href="/download/windows/full">Tam kurulum dosyası</a>');
  });

  test("sahne ve betik yalnız nonce ile gelir; indirme düğmeleri betiksiz de çalışır", () => {
    const h = downloadPage("tr", "https://cubby.test", rel, null, "n0nce");
    expect(h).toContain('<script nonce="n0nce" src="/site/insa.js" defer>');
    expect(h).toContain("İnmediyse tekrar dene");
    expect(h.match(/data-indir href="\/download\/windows/g)!.length).toBe(2);
    expect(downloadPage("tr", "https://cubby.test", rel)).not.toContain("<script nonce");
  });

  test("telefonda indirme yerine bağlantı bilgisayara gönderilir", () => {
    const h = downloadPage("tr", "https://cubby.test", rel, null, "n0nce");
    expect(h).toContain("Bilgisayarıma gönder");
    expect(h).toContain('data-url="https://cubby.test/download"');
    const mail = new URL(h.match(/data-posta href="([^"]+)"/)![1]!.replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
    expect(mail.pathname).toBe(""); // alıcıyı kişi kendisi yazar
    expect(mail.searchParams.get("body")).toEndWith("https://cubby.test/download");
    expect(downloadPage("en", "https://cubby.test", rel, null, "n0nce")).toContain("Send to my computer");
    // Betik yoksa sınıf eklenemez; gönderme düğmeleri de çizilmez.
    expect(downloadPage("tr", "https://cubby.test", rel)).not.toContain("data-paylas");
  });

  test("kafalarda geliştirici selamları var", () => {
    const h = downloadPage("tr", "https://cubby.test", rel);
    for (const n of ["Notch", "jeb_", "Dinnerbone", "Grumm", "C418", "firatmio"]) expect(h).toContain(`<span class="tag">${n}</span>`);
  });
});
