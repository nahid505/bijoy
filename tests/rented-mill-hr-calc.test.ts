import { describe, expect, it } from "vitest";
import { addDays, parseDayRange, shiftRange } from "@/lib/rented-mill-range";
import { allocateAdvance, computeGross, dailyWage, dayFactor, maxAdvanceDeduction } from "@/lib/rented-mill-hr-calc";

describe("day factor", () => {
  it("counts present 1, half 0.5, absent 0", () => {
    expect(dayFactor("PRESENT", "MONTHLY")).toBe(1);
    expect(dayFactor("HALF", "DAILY")).toBe(0.5);
    expect(dayFactor("ABSENT", "WEEKLY")).toBe(0);
  });
  it("pays a leave day for weekly/monthly staff but not for daily labor", () => {
    expect(dayFactor("LEAVE", "MONTHLY")).toBe(1);
    expect(dayFactor("LEAVE", "WEEKLY")).toBe(1);
    expect(dayFactor("LEAVE", "DAILY")).toBe(0);
  });
});

describe("daily labor wage", () => {
  it("is rate × day share + overtime", () => {
    expect(dailyWage(600, 80, "PRESENT", 2)).toBe(760);
    expect(dailyWage(600, 80, "HALF", 0)).toBe(300);
    expect(dailyWage(600, 80, "ABSENT", 0)).toBe(0);
  });
  it("sums the frozen day wages", () => {
    const g = computeGross("DAILY", 600, 80, 3, [
      { status: "PRESENT", otHours: 2, dayWage: 760 },
      { status: "HALF", otHours: 0, dayWage: 300 },
    ]);
    expect(g.gross).toBe(1060);
    expect(g.paidDays).toBe(1.5);
    expect(g.otAmount).toBe(160);
  });
});

describe("weekly and monthly salary", () => {
  it("pays the full week for 7 present days", () => {
    const rows = Array.from({ length: 7 }, () => ({ status: "PRESENT" as const, otHours: 0, dayWage: 0 }));
    expect(computeGross("WEEKLY", 3500, 0, 7, rows).gross).toBe(3500);
  });
  it("cuts absent days and adds overtime", () => {
    const rows = [
      ...Array.from({ length: 24 }, () => ({ status: "PRESENT" as const, otHours: 0, dayWage: 0 })),
      { status: "HALF" as const, otHours: 3, dayWage: 0 },
      { status: "ABSENT" as const, otHours: 0, dayWage: 0 },
    ];
    const g = computeGross("MONTHLY", 30000, 100, 30, rows);
    expect(g.paidDays).toBe(24.5);
    expect(g.base).toBe(24500);
    expect(g.otAmount).toBe(300);
    expect(g.gross).toBe(24800);
  });
});

describe("advance recovery", () => {
  it("never takes more than the wage or the open advance", () => {
    expect(maxAdvanceDeduction(1000, 4000)).toBe(1000);
    expect(maxAdvanceDeduction(5000, 1200)).toBe(1200);
    expect(maxAdvanceDeduction(0, 500)).toBe(0);
  });
  it("recovers the oldest advance first", () => {
    const { allocation, unallocated } = allocateAdvance(
      [
        { id: "a", amount: 1000, recovered: 700 },
        { id: "b", amount: 2000, recovered: 0 },
      ],
      800,
    );
    expect(allocation).toEqual([
      { id: "a", amount: 300 },
      { id: "b", amount: 500 },
    ]);
    expect(unallocated).toBe(0);
  });
});

describe("date ranges and prev/next", () => {
  it("shifts one day for a single day", () => {
    expect(shiftRange({ from: "2026-12-09", to: "2026-12-09" }, -1)).toEqual({ from: "2026-12-08", to: "2026-12-08" });
    expect(shiftRange({ from: "2026-12-09", to: "2026-12-09" }, 1)).toEqual({ from: "2026-12-10", to: "2026-12-10" });
  });
  it("shifts a whole window for a range", () => {
    // 01/09 – 12/09 is 12 days
    expect(shiftRange({ from: "2026-09-01", to: "2026-09-12" }, -1)).toEqual({ from: "2026-08-20", to: "2026-08-31" });
    expect(shiftRange({ from: "2026-09-01", to: "2026-09-12" }, 1)).toEqual({ from: "2026-09-13", to: "2026-09-24" });
  });
  it("swaps a reversed range and falls back for a missing end", () => {
    expect(parseDayRange({ from: "2026-09-12", to: "2026-09-01" })).toMatchObject({ from: "2026-09-01", to: "2026-09-12", days: 12 });
    expect(parseDayRange({ from: "2026-09-05" })).toMatchObject({ from: "2026-09-05", to: "2026-09-05", isSingle: true });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
