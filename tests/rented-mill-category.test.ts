import { describe, expect, it } from "vitest";
import { cleanCategory, DEFAULT_EXPENSE_CATEGORIES, parseExpenseCategories, uniqueCategories } from "@/lib/rented-mill-types";

const single = "মাসিক মিল ভা\u09dcা";
const split = "মাসিক মিল ভা\u09a1\u09bcা";

describe("rented mill expense heads", () => {
  it("treats both spellings of ড় as one head", () => {
    expect(single).not.toBe(split);
    expect(cleanCategory(` ${single} `)).toBe(split);
    expect(uniqueCategories([single, split, DEFAULT_EXPENSE_CATEGORIES[0]])).toEqual([split]);
    expect(parseExpenseCategories(JSON.stringify([single, split]))).toEqual([split]);
  });
  it("keeps the default heads in the stored form", () => {
    for (const c of DEFAULT_EXPENSE_CATEGORIES) expect(c).toBe(cleanCategory(c));
  });
});
