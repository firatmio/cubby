import { describe, expect, test } from "bun:test";
import { SIDEBAR_STYLES, styleFrom } from "./sidebarStore";

describe("kenar çubuğu", () => {
  test("bozuk ya da eksik kayıt Raf'a döner", () => {
    for (const v of [null, undefined, "", "full", "Raf"]) expect(styleFrom(v)).toBe("shelf");
    for (const s of SIDEBAR_STYLES) expect(styleFrom(s)).toBe(s);
  });
});
