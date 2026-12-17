import { describe, expect, test } from "bun:test";
import { handleCandidates, handleLooksValid } from "./useHandleCheck";

describe("handleCandidates", () => {
  test("alınmış adın yerine geçerli ve farklı adaylar", () => {
    const list = handleCandidates("firatmio", "Fırat Mio");
    expect(list.length).toBeGreaterThanOrEqual(4);
    expect(list).not.toContain("firatmio");
    expect(new Set(list).size).toBe(list.length);
    for (const h of list) expect(handleLooksValid(h)).toBe(true);
    expect(list).toContain("firatmio_mc");
  });

  test("uzun adlar 20 karakteri aşmaz", () => {
    for (const h of handleCandidates("abcdefghijklmnopqrst")) expect(h.length).toBeLessThanOrEqual(20);
  });
});
