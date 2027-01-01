import { describe, expect, it } from "vitest";
import { dhakaRangeFilter, parseOpenRange } from "@/lib/rented-mill-range";

describe("rented mill expense date filter", () => {
  it("keeps the first and last minute of a Bangladesh day", () => {
    const { gte, lt } = dhakaRangeFilter({ from: "2027-01-01", to: "2027-01-01" });
    expect(new Date("2027-01-01T00:00:00+06:00") >= gte!).toBe(true);
    expect(new Date("2027-01-01T23:59:59+06:00") < lt!).toBe(true);
    expect(new Date("2027-01-02T00:00:00+06:00") < lt!).toBe(false);
  });
  it("allows an open end and swaps a reversed pair", () => {
    expect(parseOpenRange({ from: "2027-01-05", to: "2027-01-01" })).toEqual({ from: "2027-01-01", to: "2027-01-05" });
    expect(parseOpenRange({ from: "x" })).toEqual({ from: "", to: "" });
    expect(dhakaRangeFilter({ from: "2027-01-01", to: "" }).lt).toBeUndefined();
  });
});
