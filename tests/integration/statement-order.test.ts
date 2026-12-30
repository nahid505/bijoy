import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createBusiness } from "@/server/services/bootstrap";
import { systemAccounts, type Ctx } from "@/server/services/accounting";
import { saveCashVoucher, saveJournalVoucher, saveTradeVoucher } from "@/server/services/voucher";
import { saveProduct } from "@/server/services/master";
import { productSchema } from "@/lib/validation";
import { saveParty } from "@/server/services/master";
import { statement } from "@/server/services/ledger";
import { ledgerReport } from "@/server/reports/definitions";
import type { AppContext } from "@/server/auth";

const run = process.env.TEST_DATABASE_URL || process.env.TEST_MYSQL_URL ? describe : describe.skip;

run("Party Statement & History Newest-First Ordering Tests", () => {
  let businessId: string;
  let customerAccountId: string;
  let customerId: string;
  let cashAccountId: string;
  let salesAccountId: string;
  let ctx: Ctx;
  let appCtx: AppContext;

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { name: "StatementUser", email: `statement${Date.now()}@test.local`, passwordHash: "x" },
    });
    const business = await prisma.$transaction((tx) =>
      createBusiness(tx, { name: "বিজয় লেনদেন রাইস ট্রেডার্স", ownerUserId: user.id, businessType: "WHOLESALE" }),
    );
    businessId = business.id;
    ctx = { businessId, userId: user.id };

    const acc = await prisma.$transaction((tx) => systemAccounts(tx, businessId));
    cashAccountId = acc.CASH;
    salesAccountId = acc.SALES;

    // Create a customer with 1,000 opening balance
    const party = await saveParty(
      ctx,
      "CUSTOMER",
      {
        name: "মেসার্স জামান ট্রেডার্স",
        mobile: null,
        email: null,
        address: "নওগাঁ",
        notes: null,
        creditLimit: 0,
        creditDays: 0,
        openingBalance: 1000, // 1000 Dr
      },
    );
    customerId = party.id;
    customerAccountId = party.accountId;

    appCtx = {
      business,
      user,
      permissions: ["reports:view", "reports.ledger:view", "reports.ledger:print", "reports.ledger:export"],
      features: [],
      partyScope: { customers: null, suppliers: null },
      employeeId: null,
      warehouseId: null,
    } as unknown as AppContext;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("calculates running balance chronologically and displays newest-first with opening balance at the bottom", async () => {
    // 1. Post Sale 1 on Day 1 (10 Nov) for 5,000 -> Running Balance: 1,000 + 5,000 = 6,000
    await saveJournalVoucher(ctx, {
      date: new Date("2026-11-10T00:00:00.000Z"),
      reference: "INV-1",
      narration: "চাল বিক্রি",
      lines: [
        { accountId: customerAccountId, debit: 5000, credit: 0, narration: null },
        { accountId: salesAccountId, debit: 0, credit: 5000, narration: null },
      ],
    });

    // 2. Post Payment Receipt on Day 2 (15 Nov) for 3,000 -> Running Balance: 6,000 - 3,000 = 3,000
    await saveCashVoucher(ctx, "RECEIPT", {
      date: new Date("2026-11-15T00:00:00.000Z"),
      reference: "REC-1",
      narration: "নগদ আদায়",
      cashAccountId,
      lines: [{ accountId: customerAccountId, amount: 3000, narration: null }],
    });

    // 3. Post Sale 2 on Day 3 (20 Nov) for 2,000 -> Running Balance: 3,000 + 2,000 = 5,000
    await saveJournalVoucher(ctx, {
      date: new Date("2026-11-20T00:00:00.000Z"),
      reference: "INV-2",
      narration: "চাল বিক্রি ২",
      lines: [
        { accountId: customerAccountId, debit: 2000, credit: 0, narration: null },
        { accountId: salesAccountId, debit: 0, credit: 2000, narration: null },
      ],
    });

    // 4. Also post another entry on Day 3 (20 Nov) entered later: Receipt 1,000 -> Running Balance: 5,000 - 1,000 = 4,000
    await saveCashVoucher(ctx, "RECEIPT", {
      date: new Date("2026-11-20T00:00:00.000Z"),
      reference: "REC-2",
      narration: "নগদ আদায় ২",
      cashAccountId,
      lines: [{ accountId: customerAccountId, amount: 1000, narration: null }],
    });

    // Test raw statement with date range: verify underlying chronological calculations
    const range = { gte: new Date("2026-11-01T00:00:00.000Z"), lt: new Date("2026-12-01T00:00:00.000Z") };
    const st = await statement(businessId, [customerAccountId], range);
    expect(st.opening).toBe(1000);
    expect(st.closing).toBe(4000);
    expect(st.lines.length).toBe(4);

    // Verify chronological balances in st.lines:
    expect(st.lines[0].debit).toBe(5000);
    expect(st.lines[0].balance).toBe(6000); // 1000 + 5000

    expect(st.lines[1].credit).toBe(3000);
    expect(st.lines[1].balance).toBe(3000); // 6000 - 3000

    expect(st.lines[2].debit).toBe(2000);
    expect(st.lines[2].balance).toBe(5000); // 3000 + 2000

    expect(st.lines[3].credit).toBe(1000);
    expect(st.lines[3].balance).toBe(4000); // 5000 - 1000

    // Test ledgerReport display rows:
    const rep = await ledgerReport(appCtx, { accountId: customerAccountId, from: "2026-11-01", to: "2026-11-30" }, [customerAccountId], "কাস্টমার লেজার");
    expect(rep.rows.length).toBe(6); // 4 transaction rows + 1 opening row + 1 total row

    // Row 0: Newest transaction (20 Nov receipt for 1,000) with running balance at that point (4,000)
    expect(rep.rows[0].cells.credit).toBe(1000);
    expect(rep.rows[0].cells.balance).toBe(4000);

    // Row 1: Sale on 20 Nov (2,000) with running balance at that point (5,000)
    expect(rep.rows[1].cells.debit).toBe(2000);
    expect(rep.rows[1].cells.balance).toBe(5000);

    // Row 2: Receipt on 15 Nov (3,000) with running balance at that point (3,000)
    expect(rep.rows[2].cells.credit).toBe(3000);
    expect(rep.rows[2].cells.balance).toBe(3000);

    // Row 3: Sale on 10 Nov (5,000) with running balance at that point (6,000)
    expect(rep.rows[3].cells.debit).toBe(5000);
    expect(rep.rows[3].cells.balance).toBe(6000);

    // Row 4: Opening Balance row at the bottom!
    expect(rep.rows[4].kind).toBe("group");
    expect(rep.rows[4].cells.voucher).toBe("প্রারম্ভিক ব্যালেন্স");
    expect(rep.rows[4].cells.balance).toBe(1000);

    // Row 5: Total closing row
    expect(rep.rows[5].kind).toBe("total");
    expect(rep.rows[5].cells.voucher).toBe("মোট / সমাপনী ব্যালেন্স");
    expect(rep.rows[5].cells.balance).toBe(4000);

    // If order === "asc" is explicitly requested, opening balance is at the top
    const ascRep = await ledgerReport(appCtx, { accountId: customerAccountId, from: "2026-11-01", to: "2026-11-30", order: "asc" }, [customerAccountId], "কাস্টমার লেজার");
    expect(ascRep.rows[0].kind).toBe("group");
    expect(ascRep.rows[0].cells.voucher).toBe("প্রারম্ভিক ব্যালেন্স");
    expect(ascRep.rows[0].cells.balance).toBe(1000);
    expect(ascRep.rows[1].cells.debit).toBe(5000); // 10 Nov sale first in ASC

    // the transaction type filter keeps only that type; totals are of the rows shown, balances stay real
    const only = await ledgerReport(appCtx, { accountId: customerAccountId, from: "2026-11-01", to: "2026-11-30", txn: "RECEIVE" }, [customerAccountId], "কাস্টমার লেজার");
    expect(only.rows.map((r) => r.cells.credit)).toEqual([1000, 3000, 4000]);
    expect(only.rows.at(-1)!.cells.debit).toBe(0);
    expect(only.rows.at(-1)!.cells.balance).toBe(4000);
    const none = await ledgerReport(appCtx, { accountId: customerAccountId, from: "2026-11-01", to: "2026-11-30", txn: "PURCHASE" }, [customerAccountId], "কাস্টমার লেজার");
    expect(none.rows).toHaveLength(1);

    // Test Payments Tab query order: newest payment first, with createdAt tie-breaker
    const payments = await prisma.journalEntry.findMany({
      where: { businessId, book: "GENERAL", accountId: customerAccountId, credit: { gt: 0 }, voucher: { type: { not: "OPENING" } } },
      orderBy: [{ date: "desc" }, { voucher: { createdAt: "desc" } }, { id: "desc" }],
      include: { voucher: true },
    });
    expect(payments.length).toBe(2);
    // REC-2 (20 Nov) must be first, REC-1 (15 Nov) must be second
    expect(payments[0].voucher.reference).toBe("REC-2");
    expect(Number(payments[0].credit)).toBe(1000);
    expect(payments[1].voucher.reference).toBe("REC-1");
    expect(Number(payments[1].credit)).toBe(3000);
  });

  it("lists a zero-rate purchase in the supplier's statement without moving the balance", async () => {
    const supplier = await saveParty(ctx, "SUPPLIER", { name: "জিরো সরবরাহকারী", mobile: null, email: null, address: null, notes: null, creditLimit: 0, creditDays: 0, openingBalance: 0 });
    const unit = await prisma.unit.findFirstOrThrow({ where: { businessId } });
    const product = await saveProduct(ctx, productSchema.parse({ name: "নমুনা ধান", unitId: unit.id, purchasePrice: 0, salePrice: 0, openingStock: 0, openingRate: 0, reorderLevel: 0 }));
    const buy = (rate: number) => saveTradeVoucher(ctx, "PURCHASE", { date: new Date("2026-11-25T00:00:00.000Z"), reference: null, narration: null, partyAccountId: supplier.accountId, warehouseId: null, returnOfId: null, dueDate: null, discount: 0, vatPercent: 0, payments: [], items: [{ productId: typeof product === "string" ? product : (product as { id: string }).id, unitId: null, quantity: 5, freeQuantity: 0, rate, discount: 0, batchNo: null, expiryDate: null, mfgDate: null }] } as never);
    const paid = await buy(100);
    const free = await buy(0);
    const query = { accountId: supplier.accountId, from: "2026-11-01", to: "2026-11-30" };
    for (const txn of [undefined, "PURCHASE"]) {
      const rep = await ledgerReport(appCtx, { ...query, txn }, [supplier.accountId], "লেজার");
      const lines = rep.rows.filter((r) => r.kind !== "total" && r.kind !== "group");
      expect(lines.map((r) => r.cells.voucher)).toEqual([free.voucherNo, paid.voucherNo]); // newest first
      expect([lines[0].cells.debit, lines[0].cells.credit, lines[0].cells.balance]).toEqual([0, 0, -500]);
      expect(lines[0].cells.type).toContain("জিরো রেট");
      expect(rep.rows.at(-1)!.cells.balance).toBe(-500);
    }
    const sales = await ledgerReport(appCtx, { ...query, txn: "SALE" }, [supplier.accountId], "লেজার");
    expect(sales.rows).toHaveLength(1);
  });
});
