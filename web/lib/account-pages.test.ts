import { describe, expect, test } from "bun:test";
import { accountPage, privateProfilePage, profilePage, signupPage } from "./account-pages.js";

const now = 1_800_000_000;
const acc = { id: "u1", handle: "firat", displayName: "Fırat", avatar: "preset:0", avatarVersion: 0, profilePublic: true, createdAt: now, hasLogin: true, profileCover: null, equipped: {} };
const viewer = { ...acc, id: "u2", handle: "ali", displayName: "Ali" };

describe("profil ve hesap sayfaları", () => {
  test("kayıt: bu girişle silinmiş hesap varsa önce geri getirme sunulur", () => {
    const base = { lang: "tr" as const, origin: "https://x", who: "Google (Fırat)", name: "Fırat", handle: "firat", avatar: "preset:0", withPassword: false };
    const html = signupPage({ ...base, restorable: { handle: "fi<rat", deletedAt: Math.floor(Date.now() / 1000) - 3 * 86400 } });
    expect(html).toContain("Silinmiş bir hesabın var");
    expect(html).toContain("@fi&lt;rat");
    expect(html).toContain("3 gün önce");
    expect(html).toContain('action="/api/account?op=signup.restore"');
    expect(html.indexOf("signup.restore")).toBeLessThan(html.indexOf("op=signup\""));
    expect(signupPage(base)).not.toContain("signup.restore");
  });
  test("profil: istatistik, ortak arkadaşlar, paylaş, Cubby kartı", () => {
    const html = profilePage({
      lang: "tr", origin: "https://x", me: viewer, account: acc, own: false, worlds: [], relation: "none",
      friendCount: 12, mutual: [{ id: "p", handle: "ece", name: "<Ece>", avatar: "/heads/preset-1.png" }], mutualCount: 3,
    });
    expect(html).toContain("<span><b>12</b> arkadaş</span>");
    expect(html).toContain("Ortak arkadaşlarınız");
    expect(html).toContain("&lt;Ece&gt;");
    expect(html).toContain("ve 2 kişi daha");
    expect(html).toContain('data-share="https://x/u/firat"');
    expect(html).toContain("Cubby nedir?");
    expect(html).toMatch(/<script nonce="[^"]+">/);
  });

  test("kendi profilinde ortak arkadaş ve indir kartı yok", () => {
    const html = profilePage({ lang: "en", origin: "https://x", me: acc, account: acc, own: true, worlds: [], relation: "self", friendCount: 1 });
    expect(html).not.toContain("mutual friends");
    expect(html).not.toContain("What's Cubby?");
    expect(html).toContain('href="/account"');
  });

  test("gizli profil: dünya yok, kilit kartı, istek düğmesi, noindex", () => {
    const html = privateProfilePage({ lang: "tr", origin: "https://x", me: viewer, account: { ...acc, profilePublic: false }, relation: "none" });
    expect(html).toContain("Bu profil gizli");
    expect(html).toContain("friend.request");
    expect(html).toContain('content="noindex"');
    expect(html).not.toContain("/join/");
  });

  test("Hesabım: bölümler, istek rozeti, önizleme", () => {
    const html = accountPage({
      lang: "tr", origin: "https://cubby.example", me: acc, now,
      friends: { friends: [], incoming: [{ id: "p", handle: "mert", name: "Mert", avatar: "/heads/preset-6.png", at: now }], outgoing: [], invites: [] },
      devices: [], logins: [{ id: 1, kind: "email", label: "a@b.c", createdAt: now, shared: false }], providers: ["google"], emailOn: true,
    });
    for (const id of ["s-profile", "s-friends", "s-devices", "s-logins", "s-delete"]) expect(html).toContain(`id="${id}"`);
    expect(html).toContain('<span class="n">1</span>');
    expect(html).toContain("cubby.example/u/firat");
    expect(html).toContain("/auth/google/add");
    expect(html).toContain('class="sw" type="checkbox" name="public" value="1" checked');
  });
});
