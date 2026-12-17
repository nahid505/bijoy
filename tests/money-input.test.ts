import { describe, expect, it } from "vitest";
import { caretAfter, groupMoney, rawMoney } from "@/lib/money-input";

describe("live comma money input", () => {
  it("groups the South-Asian way and keeps decimals as typed", () => {
    expect(["", "5", "1000", "100000", "12345678", "100000.", "100000.50", "-2500"].map(groupMoney)).toEqual(["", "5", "1,000", "1,00,000", "1,23,45,678", "1,00,000.", "1,00,000.50", "-2,500"]);
  });
  it("gives back a plain number", () => {
    expect(rawMoney("1,00,000.50")).toBe("100000.50");
    expect(rawMoney("৳ ১,০০,০০০")).toBe("100000");
    expect(rawMoney("1.2.3abc")).toBe("1.23");
  });
  it("keeps the cursor after the same digit", () => {
    expect(caretAfter("1,00,000", 1)).toBe(1);
    expect(caretAfter("1,00,000", 3)).toBe(4);
    expect(caretAfter("1,00,000", 6)).toBe(8);
  });
});
