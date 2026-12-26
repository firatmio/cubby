import { describe, expect, test } from "bun:test";
import { accountPage, appLoginPage, codePage, loginPage, messageCard, privateProfilePage, profilePage, signupPage } from "./account-pages.js";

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
  test("giriş sayfalarında 3B kapı; diğer kartlarda yok, hepsinde tek nonce", () => {
    const b = { lang: "tr" as const, origin: "https://x" };
    const giris = loginPage({ ...b, providers: ["discord"], emailOn: true });
    for (const h of [giris, codePage({ ...b, email: "a@b.c", intent: "login" }), appLoginPage({ ...b, code: "K7M2QX", nonce: "abcdefghijklmnopqrst" })]) {
      expect(h).toContain('src="/site/kapi.js" defer');
      expect(new Set([...h.matchAll(/<script nonce="([^"]+)"/g)].map((m) => m[1])).size).toBe(1);
    }
    expect(giris).toContain("class=\"scene"); // sahne açılmazsa eski görünüm
    expect(messageCard(b, "x", "y")).not.toContain("kapi.js");
  });

  test("dil değişince aynı sayfada kalınır", () => {
    const b = { lang: "tr" as const, origin: "https://x" };
    const login = { ...b, providers: ["discord" as const], emailOn: true };
    const swap = (h: string) => /class="swap" href="([^"]+)"/.exec(h)?.[1];
    expect(swap(loginPage(login))).toBe("/login?lang=en");
    expect(swap(loginPage({ ...login, again: true }))).toBe("/login/again?lang=en");
    expect(swap(codePage({ ...b, email: "a@b.c", intent: "login" }))).toBe("/login?lang=en");
    expect(swap(profilePage({ ...b, account: acc, own: false, worlds: [], relation: null }))).toBe("/u/firat?lang=en");
  });

  test("profil kartında kapalı dünya yalnız durumunu söyler", () => {
    const preview = { world: "Ada", host: "A", tech: "Fabric", cover: null, status: { state: "closed" as const }, shared: null, mods: 0 } as never;
    const h = profilePage({ lang: "tr", origin: "https://x", account: acc, own: false, worlds: [{ code: "K7M2QX", preview }], relation: null });
    expect(h).toContain('<span class="badge closed">Şu an kapalı</span>');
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

  test("3B ada: yalnız sayfada görünen bilgiler; gizli profilde dünya, arkadaş ve kupa sayısı yok", () => {
    const veri = (h: string) => JSON.parse(h.match(/id="adata">(.*?)<\/script>/)![1]!);
    const base = { lang: "tr" as const, origin: "https://x", me: viewer, relation: "none" as const };
    const acik = profilePage({ ...base, account: { ...acc, displayName: "</script><b>" }, own: false, worlds: [], mutual: [{ id: "p", handle: "ece", name: "Ece", avatar: "/heads/preset-1.png" }] });
    expect(acik).not.toContain("</script><b>");
    expect(veri(acik)).toMatchObject({ ad: "</script><b>", gizli: false, ortak: [{ ad: "Ece" }], ben: "/heads/preset-0.png" });
    expect(acik.match(/<script nonce="([^"]+)"/g)!.every((n, _, l) => n === l[0])).toBe(true);
    expect(veri(privateProfilePage({ ...base, account: { ...acc, profilePublic: false } }))).toEqual({ ad_: "firat", ad: "Fırat", yuz: "/heads/preset-0.png", renk: null, gizli: true, boy: 0, ben: null, ortak: [], dunyalar: [] });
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
    expect(html).toContain('class="swap" href="/account?lang=en"');
  });
});
