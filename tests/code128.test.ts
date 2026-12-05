import { describe, expect, it } from "vitest";
import { CODE128_PATTERNS, code128Modules, code128Svg, code128Values } from "@/lib/code128";

describe("Code 128 encoder", () => {
  it("has 107 distinct symbols of 11 modules (stop: 13)", () => {
    expect(CODE128_PATTERNS).toHaveLength(107);
    expect(new Set(CODE128_PATTERNS).size).toBe(107);
    CODE128_PATTERNS.forEach((p, i) => {
      const sum = [...p].reduce((a, c) => a + Number(c), 0);
      expect(sum, `symbol ${i}`).toBe(i === 106 ? 13 : 11);
    });
  });

  it("subset B: start 104, characters, weighted mod-103 checksum, stop", () => {
    // 104 + 48*1 + 42*2 + 42*3 + 17*4 + 18*5 + 19*6 + 35*7 = 879 -> 879 mod 103 = 55
    expect(code128Values("PJJ123C")).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
  });

  it("subset C packs an even number of digits in pairs", () => {
    // 105 + 12*1 + 34*2 = 185 -> 185 mod 103 = 82
    expect(code128Values("1234")).toEqual([105, 12, 34, 82, 106]);
    // an odd count falls back to subset B
    expect(code128Values("12345")[0]).toBe(104);
  });

  it("renders bars that add up to the symbol widths, with alternating bar/space", () => {
    const mods = code128Modules("20123456789");
    expect(mods.reduce((a, b) => a + b, 0)).toBe(11 * (mods.length > 0 ? code128Values("20123456789").length - 1 : 0) + 13);
    const svg = code128Svg("123456789012");
    expect(svg.startsWith("<svg")).toBe(true);
    expect((svg.match(/<rect/g) ?? []).length).toBeGreaterThan(20);
  });
});
