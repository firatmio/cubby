import { afterEach, describe, expect, test } from "bun:test";
import { applyCatalog, catalogJson, parseCatalog, parseItem } from "./catalog.js";
import { COSMETICS, cosmeticById } from "./cosmetics-data.js";
import { EVENTS } from "./credits-data.js";

const cape = { id: "cape.test", slot: "cape", name: { tr: "Deneme", en: "Test" }, price: 10, art: "/capes/test.png" };

afterEach(() => applyCatalog(null));

describe("katalog", () => {
  test("gömülü katalog kendi doğrulamasından eksiksiz geçer", () => {
    const json = JSON.parse(JSON.stringify(catalogJson()));
    const cat = parseCatalog(json)!;
    expect(cat.items).toEqual(json.items);
    expect(cat.events).toEqual(json.events);
    expect(cat.items.length).toBe(COSMETICS.length);
  });

  test("bozuk kalemler atlanır, gerisi kalır", () => {
    const cat = parseCatalog({
      v: 1,
      items: [
        cape,
        { ...cape, id: "cape.x", art: "/capes/../x.png" },
        { ...cape, id: "cape.y", art: "https://evil.example/y.png" },
        { id: "frame.bad", slot: "frame", name: cape.name, price: 1, metal: ["#fff", "#000000", "#000000"], edge: "#000000" },
        { id: "frame.inj", slot: "frame", name: cape.name, price: 1, metal: ["#ffffff", "#000000", '#000"/><script>'], edge: "#000000" },
        { ...cape, id: "pet.dog", slot: "pet" },
        { ...cape, id: "cape.neg", price: -5 },
        { ...cape, id: "cape.html", name: { tr: "<b>x</b>", en: "x" } },
      ],
      events: [{ id: "e1", name: cape.name, from: "2027-02-01", to: "2027-01-01" }],
    })!;
    expect(cat.items.map((c) => c.id)).toEqual(["cape.test"]);
    expect(cat.events).toEqual([]);
  });

  test("bilinmeyen alanlar atılır", () => {
    expect(parseItem({ ...cape, extra: "<script>" })).toEqual(cape as never);
  });

  test("çerçeve biçimi yalnız bilinenlerden olur", () => {
    const f = { id: "frame.x", slot: "frame", name: { tr: "X", en: "X" }, price: 0, metal: ["#111111", "#222222", "#333333"], edge: "#000000" };
    expect(parseItem({ ...f, style: "laurel" })).toMatchObject({ style: "laurel" });
    expect(parseItem({ ...f, style: "<script>" })).toBeNull();
  });

  test("tanınmayan sürüm yok sayılır", () => {
    expect(parseCatalog({ v: 2, items: [cape] })).toBeNull();
    expect(parseCatalog("x")).toBeNull();
  });

  test("uygulanınca yeni eşya görünür, aynı kimlikte uzak olan geçer, sıfırlanınca geri döner", () => {
    const n = COSMETICS.length;
    const stone = cosmeticById("frame.stone")!;
    applyCatalog({
      items: [cape as never, { ...stone, price: 999 }],
      events: [{ id: "spring", name: cape.name, from: "2027-03-01", to: "2027-03-10" }],
    });
    expect(cosmeticById("cape.test")?.name.en).toBe("Test");
    expect(cosmeticById("frame.stone")?.price).toBe(999);
    expect(COSMETICS.length).toBe(n + 1);
    expect(EVENTS.some((e) => e.id === "spring")).toBe(true);
    applyCatalog(null);
    expect(cosmeticById("cape.test")).toBeUndefined();
    expect(cosmeticById("frame.stone")?.price).toBe(stone.price);
  });
});
