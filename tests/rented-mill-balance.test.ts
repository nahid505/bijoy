import { describe, expect, it } from "vitest";
import { splitBalance } from "@/lib/rented-mill-balance";

describe("rented mill party balance", () => {
  it("splits into due or advance", () => {
    expect(splitBalance(500)).toEqual({ net: 500, due: 500, advance: 0 });
    expect(splitBalance(-300)).toEqual({ net: -300, due: 0, advance: 300 });
    expect(splitBalance(0)).toEqual({ net: 0, due: 0, advance: 0 });
    expect(splitBalance(0.1 + 0.2 - 0.3)).toEqual({ net: 0, due: 0, advance: 0 });
  });
});
