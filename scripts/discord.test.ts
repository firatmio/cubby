import { describe, expect, test } from "bun:test";
import { joinNotes, notesIn } from "../web/lib/notes.js";
import { announcement } from "./discord";

const en = "The sidebar has three looks. Cubby is lighter now.";
const tr = "Kenar çubuğunun üç görünümü var. Cubby artık daha hafif.";
const both = joinNotes(en, tr);

describe("iki dilli notlar", () => {
  test("her dil yalnız kendi yarısını alır", () => {
    expect(notesIn("en", both)).toBe(en);
    expect(notesIn("tr", both)).toBe(tr);
  });
  test("GitHub'ın satır sonları bozmaz", () => {
    expect(notesIn("tr", both.replace(/\n/g, "\r\n"))).toBe(tr);
    expect(notesIn("en", both.replace(/\n/g, "\r\n"))).toBe(en);
  });
  test("tek dilde yazılmış eski sürüm iki dilde de görünür", () => {
    expect(notesIn("en", tr)).toBe(tr);
    expect(notesIn("tr", tr)).toBe(tr);
  });
  test("yarılardan biri boşsa başlık artmaz", () => {
    expect(joinNotes(en, "")).toBe(en);
    expect(notesIn("tr", joinNotes("", tr))).toBe(tr);
  });
});

describe("Discord duyurusu", () => {
  const card = (lang: "en" | "tr") => JSON.stringify(announcement("0.3.0", both, "x.jpg", lang));
  test("İngilizce kanalda Türkçe, Türkçe kanalda İngilizce yok", () => {
    expect(card("en")).toContain("### What's new\\n- The sidebar has three looks.\\n- Cubby is lighter now.");
    expect(card("en")).not.toMatch(/[ıİğĞşŞçÇ]|Yenilikler|kendiliğinden/);
    expect(card("tr")).toContain("### Yenilikler\\n- Kenar çubuğunun üç görünümü var.");
    expect(card("tr")).not.toMatch(/What's new|Download|sidebar/);
  });
  test("düğmeler o dilin sayfasını açar", () => {
    expect(card("en")).toContain('"https://cubby.quacomes.com/download"');
    expect(card("tr")).toContain('"https://cubby.quacomes.com/tr/download"');
  });
});
