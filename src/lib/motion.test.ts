import { describe, expect, test } from "bun:test";
import { buildRules, cssRules, springCurve } from "./motion";
import { bounceFrom, type Bounce } from "./perf";

const BOUNCES: Bounce[] = ["calm", "balanced", "lively"];
const bounceOf = (t: unknown) => (t as { bounce?: number }).bounce;

describe("hareket kuralları", () => {
  test("yaylanma yalnız tam seviyede var ve ayarla artar", () => {
    const [calm, balanced, lively] = BOUNCES.map((b) => bounceOf(buildRules("full", b).base)!);
    expect(calm).toBeGreaterThan(0);
    expect(balanced).toBeGreaterThan(calm);
    expect(lively).toBeGreaterThan(balanced);
    for (const b of BOUNCES) {
      const r = buildRules("simple", b);
      expect(r.springy).toBe(false);
      for (const t of [r.base, r.knob, r.turn, r.lead, r.trail(100), r.fold, r.window.animate.transition]) expect(bounceOf(t)).toBe(0);
    }
  });

  test("sadede kayan işaretin iki kenarı birlikte gider", () => {
    const r = buildRules("simple", "lively");
    expect(r.lead).toEqual(r.trail(300));
  });

  test("kayan işaret uzun yolda da birkaç pikselden fazla taşmaz", () => {
    for (const distance of [40, 200, 600]) {
      const { bounce } = buildRules("full", "lively").trail(distance) as { bounce: number };
      const over = Math.max(...springCurve(0.3, bounce, 200).points) - 1;
      expect(over * distance).toBeLessThan(6);
    }
  });

  test("kapalıda hiçbir şey yer ya da boy değiştirmez", () => {
    const r = buildRules("off", "lively");
    for (const p of [r.window, r.menu(), r.menu(true), r.tip, r.toast, r.backdrop, r.seat(3)])
      for (const part of [p.initial, p.animate, p.exit]) {
        expect(part).not.toHaveProperty("y");
        expect(part).not.toHaveProperty("scale");
      }
    expect(r.item.hidden).toEqual({ opacity: 0 });
    expect(cssRules("off", "lively")).toMatchObject({ "--spring-t": "0ms", "--press-small": "1", "--press-drop": "0px" });
  });

  test("menü ve ipucu kısa kalır", () => {
    const seconds = (t: unknown) => (t as { visualDuration: number }).visualDuration;
    const r = buildRules("full", "lively");
    expect(seconds(r.menu().animate.transition)).toBeLessThanOrEqual(0.21);
    expect(seconds(r.tip.animate.transition)).toBeLessThanOrEqual(0.21);
  });

  test("CSS eğrisi 0'da başlar 1'de biter; yaylanma yoksa taşmaz", () => {
    for (const b of [0, 0.2, 0.42, 0.6]) {
      const { points } = springCurve(0.26, b);
      expect(points[0]).toBe(0);
      expect(points.at(-1)).toBe(1);
      expect(Math.abs(points.at(-2)! - 1)).toBeLessThan(0.03);
      if (b === 0) expect(Math.max(...points)).toBeLessThanOrEqual(1);
      else expect(Math.max(...points)).toBeGreaterThan(1);
    }
  });

  test("bozuk ya da eksik kayıt dengeliye döner", () => {
    for (const v of [null, undefined, "", "bouncy"]) expect(bounceFrom(v)).toBe("balanced");
    expect(bounceFrom("lively")).toBe("lively");
  });
});
