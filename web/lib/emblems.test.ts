import { describe, expect, test } from "bun:test";
import { privateProfilePage, profilePage } from "./account-pages.js";
import { GRID, MOTIFS, SHAPES, SPECIALS, TIERS, TROPHIES, type TrophyDef } from "./emblems-data.js";
import { cabinetHtml, emblemItem, emblemSheetHtml, ownedKeys, shelfHtml, specialArt, tierOf, trophyArt, type EmblemState } from "./emblems.js";

const miner = TROPHIES.find((t) => t.id === "miner")!;
const state: EmblemState = { progress: { miner: 640, explorer: 12, dragon: 0 }, specials: ["first"], shelf: ["first", "miner", "dragon", "yok"] };

describe("amblemler", () => {
  test("tanımlar tutarlı: her kupanın beş artan eşiği, bilinen şekil ve motif", () => {
    const ids = new Set<string>();
    for (const t of [...TROPHIES, ...SPECIALS]) {
      expect(ids.has(t.id), t.id).toBe(false);
      ids.add(t.id);
      expect(SHAPES[t.shape], t.id).toBeFunction();
      expect(MOTIFS[t.motif], t.id).toBeDefined();
      expect(t.name.tr && t.name.en, t.id).toBeTruthy();
    }
    for (const t of TROPHIES) {
      expect(t.steps).toHaveLength(TIERS.length);
      for (let i = 1; i < t.steps.length; i++) expect(t.steps[i]).toBeGreaterThan(t.steps[i - 1]);
    }
    for (const m of Object.values(MOTIFS) as { px: string[] }[]) expect(new Set(m.px.map((r) => r.length)).size).toBe(1);
  });

  test("piksel çizim: her şekil ızgaraya sığar, motif zemine sığar, SVG küçük kalır", () => {
    for (const [name, shape] of Object.entries(SHAPES)) {
      let n = 0;
      for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) if (shape(x + 0.5, y + 0.5)) n++;
      // Kenar (3 piksel) ve motif (en çok 17 piksel) için yeterli alan.
      expect(n, name).toBeGreaterThan(450);
      for (let x = 0; x < GRID.w; x++) expect(shape(x + 0.5, 0.5) || shape(x + 0.5, GRID.h - 0.5), name).toBe(false);
    }
    for (const [name, m] of Object.entries(MOTIFS)) {
      expect(m.px.length, name).toBeLessThanOrEqual(18);
      expect(m.px[0].length, name).toBeLessThanOrEqual(19);
    }
    for (const t of TROPHIES)
      for (let k = 0; k < TIERS.length; k++) {
        const svg = trophyArt(t, k);
        expect(svg).toContain('viewBox="0 0 120 144"');
        expect(svg.length, `${t.id}-${k}`).toBeLessThan(16_000);
      }
    for (const s of SPECIALS) expect(specialArt(s).length, s.id).toBeLessThan(16_000);
  });

  test("derece hesabı", () => {
    expect(tierOf(miner, 0)).toBe(-1);
    expect(tierOf(miner, 1)).toBe(0);
    expect(tierOf(miner, 640)).toBe(3);
    expect(tierOf(miner, 99999)).toBe(4);
  });

  test("elle çizilmiş görsel yalnız o dereceyi değiştirir", () => {
    const t: TrophyDef = { ...miner, art: [undefined, undefined, "/emblems/miner-3.svg"] };
    expect(trophyArt(t, 2)).toContain('src="/emblems/miner-3.svg"');
    expect(trophyArt(t, 1)).toContain("<svg");
    expect(trophyArt(miner, 4)).toContain("glow");
  });

  test("vitrin: sahip olunmayan ve bilinmeyen atlanır, sıra korunur", () => {
    const html = shelfHtml("tr", state);
    expect(html.indexOf("İlk 100")).toBeLessThan(html.indexOf("Madenci"));
    expect(html).toContain("Elmas · IV");
    expect(html).not.toContain("Ejderha");
    expect(emblemItem("tr", state, "dragon")).toBeNull();
    expect(emblemItem("en", state, "tester")).toBeNull();
    expect(ownedKeys(state)).toEqual(["first", "miner", "explorer"]);
    expect(shelfHtml("tr", { progress: {}, specials: [], shelf: [] })).toBe("");
  });

  test("kupa dolabı: açılan derece sayısı, sonraki derece, İngilizce", () => {
    const tr = cabinetHtml("tr", state);
    expect(tr).toContain(`6 / ${TROPHIES.length * 5} derece açıldı`);
    expect(tr).toContain("Netherite için 640 / 1.000");
    const en = cabinetHtml("en", state);
    expect(en).toContain("Trophy cabinet");
    expect(en).toContain("640 / 1,000 to Netherite");
    expect(cabinetHtml("tr", { progress: {}, specials: [], shelf: [] })).toBe("");
  });

  test("her SVG kendi kimlikleriyle (aynı sayfada çakışmaz)", () => {
    const sheet = emblemSheetHtml("tr");
    const ids = [...sheet.matchAll(/<clipPath id="(em\d+)c"/g)].map((m) => m[1]);
    expect(ids.length).toBe(TROPHIES.length * TIERS.length + SPECIALS.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("profil: veri yoksa vitrin ve dolap yok, varsa görünür", () => {
    const acc = { id: "u", handle: "firat", displayName: "Fırat", avatar: "preset:0", avatarVersion: 0, profilePublic: true, createdAt: 1_800_000_000, hasLogin: true, profileCover: null, equipped: {} };
    const base = { lang: "tr" as const, origin: "https://x", account: acc, own: false, worlds: [], relation: null };
    expect(profilePage(base)).not.toContain('class="shelf"');
    const withE = profilePage({ ...base, emblems: state });
    expect(withE).toContain('class="shelf"');
    expect(withE).toContain('id="trophies"');
    const priv = privateProfilePage({ lang: "tr", origin: "https://x", account: acc, relation: null, emblems: state });
    expect(priv).toContain('class="shelf"');
    expect(priv).not.toContain('id="trophies"');
  });
});
