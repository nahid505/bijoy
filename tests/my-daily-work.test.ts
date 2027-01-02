import { describe, expect, it } from "vitest";
import { summarize, workKind, workModule } from "@/lib/my-daily-work";

describe("আমার সারাদিনের কাজ", () => {
  it("names the kind of work", () => {
    expect(workKind("CREATE")).toBe("create");
    expect(workKind("DELETE")).toBe("delete");
    expect(workKind("UPDATE")).toBe("edit");
    expect(workKind("UPDATE", "UNLOCK")).toBe("edit");
    expect(workKind("UPDATE", "APPROVE")).toBe("approve");
    expect(workKind("UPDATE", "BULK_VERIFY")).toBe("approve");
  });

  it("puts each entry in its module", () => {
    expect(workModule("Voucher", "SALES")).toBe("sales");
    expect(workModule("Voucher", "PURCHASE_RETURN")).toBe("purchase");
    expect(workModule("Voucher", "PAYMENT")).toBe("cash");
    expect(workModule("Voucher", "PAYMENT", true)).toBe("expense");
    expect(workModule("RentedMill:EXPENSE")).toBe("expense");
    expect(workModule("RentedMill:PADDY_RECEIPT")).toBe("paddy");
    expect(workModule("RentedMill:DRYER_MILLING")).toBe("mill");
    expect(workModule("Product")).toBe("other");
  });

  it("counts and totals new entries only", () => {
    const s = summarize([
      { kind: "create", module: "sales", amount: 100 },
      { kind: "edit", module: "sales", amount: 100 },
      { kind: "create", module: "expense", amount: 40.5 },
      { kind: "create", module: "paddy", amount: null },
      { kind: "delete", module: "cash", amount: 900 },
    ]);
    expect(s).toEqual({ total: 5, sales: 1, purchases: 0, cash: 0, expensePaddy: 2, amount: 140.5 });
  });
});
