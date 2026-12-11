import { afterEach, describe, expect, test } from "bun:test";
import {
  compareVersions,
  fetchSignature,
  installerAssets,
  latestBody,
  latestInstallerRelease,
  parseVersion,
  pickRelease,
  setupUiAssets,
  setupUiBody,
  updateBody,
  type GhRelease,
} from "./update.js";

const rel = (tag: string, prerelease = false, extra: Partial<GhRelease> = {}): GhRelease => ({
  tag_name: tag,
  body: `notlar ${tag}`,
  draft: false,
  prerelease,
  published_at: "2026-10-17T12:00:00Z",
  assets: [
    { name: `Cubby_${tag.slice(1)}_x64-setup.exe`, browser_download_url: `https://github.com/x/${tag}.exe` },
    { name: `Cubby_${tag.slice(1)}_x64-setup.exe.sig`, browser_download_url: `https://github.com/x/${tag}.exe.sig` },
  ],
  ...extra,
});

describe("sürüm karşılaştırma", () => {
  test("semver sırası", () => {
    expect(parseVersion("v0.2.0-beta.1")).toEqual({ core: [0, 2, 0], pre: ["beta", 1] });
    expect(parseVersion("1.2")).toBeNull();
    expect(compareVersions("0.2.0", "0.1.9")).toBeGreaterThan(0);
    expect(compareVersions("0.2.0-beta.1", "0.2.0")).toBeLessThan(0);
    expect(compareVersions("0.2.0-beta.2", "0.2.0-beta.10")).toBeLessThan(0);
    expect(compareVersions("0.2.0-beta.1", "0.2.0-alpha.3")).toBeGreaterThan(0);
    expect(compareVersions("v1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
  });
});

describe("kanal seçimi", () => {
  const list = [rel("v0.2.0"), rel("v0.3.0-beta.1", true), rel("v0.1.0"), rel("v0.4.0", false, { draft: true })];

  test("kararlıda pre-release ve taslak sayılmaz", () => {
    expect(pickRelease(list, "stable")?.tag_name).toBe("v0.2.0");
  });

  test("beta en yenisini alır", () => {
    expect(pickRelease(list, "beta")?.tag_name).toBe("v0.3.0-beta.1");
    // Beta'dan sonra kararlı çıkınca beta kullanıcısı da kararlıya geçer.
    expect(pickRelease([...list, rel("v0.3.0")], "beta")?.tag_name).toBe("v0.3.0");
  });

  test("kurulum dosyası ya da imzası eksik sürüm atlanır", () => {
    const broken = rel("v0.5.0", false, { assets: [rel("v0.5.0").assets[0]] });
    expect(installerAssets(broken)).toBeNull();
    expect(pickRelease([broken, rel("v0.2.0")], "stable")?.tag_name).toBe("v0.2.0");
    expect(pickRelease([], "stable")).toBeNull();
  });

  test("Tauri yanıtı", () => {
    const body = updateBody(rel("v0.2.0"), "  imza\n");
    expect(body).toEqual({
      version: "0.2.0",
      notes: "notlar v0.2.0",
      pub_date: "2026-10-17T12:00:00Z",
      url: "https://github.com/x/v0.2.0.exe",
      signature: "imza",
    });
  });
});

describe("indiricinin son sürümü (/api/latest)", () => {
  test("önce kararlı, yoksa en yeni deneme", () => {
    expect(latestInstallerRelease([rel("v0.3.0-beta.1", true), rel("v0.2.0")])?.tag_name).toBe("v0.2.0");
    expect(latestInstallerRelease([rel("v0.2.0-beta.6", true), rel("v0.2.0-beta.7", true)])?.tag_name).toBe("v0.2.0-beta.7");
    expect(latestInstallerRelease([rel("v0.4.0", false, { draft: true })])).toBeNull();
  });

  test(".sig'i olmayan sürüm atlanır; hiçbirinde yoksa sürüm yok", () => {
    const noSig = (tag: string, pre = false) => rel(tag, pre, { assets: [rel(tag).assets[0]] });
    expect(latestInstallerRelease([noSig("v0.3.0"), rel("v0.2.0-beta.1", true)])?.tag_name).toBe("v0.2.0-beta.1");
    expect(latestInstallerRelease([noSig("v0.3.0"), noSig("v0.3.1-beta.1", true)])).toBeNull();
  });

  test("yanıt alanları", () => {
    const r = rel("v0.2.0", false, {
      assets: [
        { name: "Cubby_0.2.0_x64-setup.exe", browser_download_url: "https://github.com/x/v0.2.0.exe", size: 6_400_000 },
        { name: "Cubby_0.2.0_x64-setup.exe.sig", browser_download_url: "https://github.com/x/v0.2.0.exe.sig" },
      ],
    });
    expect(latestBody(r, " imza\n")).toEqual({ version: "0.2.0", url: "https://github.com/x/v0.2.0.exe", signature: "imza", size: 6_400_000 });
    // Boyut bilinmiyorsa 0.
    expect(latestBody(rel("v0.2.0"), "imza").size).toBe(0);
  });

  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("imza .sig dosyasından okunur", async () => {
    let asked = "";
    globalThis.fetch = (async (url: string) => {
      asked = url;
      return new Response("imza\n");
    }) as never;
    expect(await fetchSignature(rel("v0.2.0"))).toBe("imza");
    expect(asked).toBe("https://github.com/x/v0.2.0.exe.sig");
  });

  test(".sig inmezse ya da ağ hatasında null", async () => {
    globalThis.fetch = (async () => new Response("yok", { status: 404 })) as never;
    expect(await fetchSignature(rel("v0.2.0"))).toBeNull();
    globalThis.fetch = (async () => {
      throw new Error("ağ yok");
    }) as never;
    expect(await fetchSignature(rel("v0.2.0"))).toBeNull();
    // Sürümde .sig hiç yoksa istek bile atılmaz.
    expect(await fetchSignature(rel("v0.2.0", false, { assets: [rel("v0.2.0").assets[0]] }))).toBeNull();
  });
});

describe("arayüzlü kurulum (/api/setup-ui)", () => {
  const ui = (assets: GhRelease["assets"]) => rel("installer", false, { assets });
  const exe = { id: 4242, name: "CubbySetupUI.exe", browser_download_url: "https://github.com/firatmio/cubby/releases/download/installer/CubbySetupUI.exe", size: 1_800_000 };
  const sig = { name: "CubbySetupUI.exe.sig", browser_download_url: "https://github.com/firatmio/cubby/releases/download/installer/CubbySetupUI.exe.sig" };
  const stub = { name: "CubbySetup.exe", browser_download_url: "https://github.com/firatmio/cubby/releases/download/installer/CubbySetup.exe" };

  test("yalnız tam adlı program ve imzası seçilir", () => {
    expect(setupUiAssets(ui([stub, exe, sig]))).toEqual({ exe, sig });
    expect(setupUiAssets(ui([stub, exe]))).toBeNull();
    expect(setupUiAssets(ui([stub, sig]))).toBeNull();
    expect(setupUiAssets(ui([{ ...exe, name: "cubbysetupui.exe.zip" }, sig]))).toBeNull();
  });

  test("yanıt: sürüm ekin kimliği, indiricinin kabul ettiği karakterlerle", () => {
    const body = setupUiBody(exe, " imza\n");
    expect(body).toEqual({ version: "ui-4242", url: exe.browser_download_url, signature: "imza", size: 1_800_000 });
    expect(body.version).toMatch(/^[A-Za-z0-9.-]{1,40}$/);
    expect(body.url.startsWith("https://github.com/firatmio/cubby/releases/download/")).toBe(true);
  });
});
