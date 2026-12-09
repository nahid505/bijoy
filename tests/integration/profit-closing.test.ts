// Profit closing + owner settlement: history untouched, shares add up, vouchers balanced, lock + re-open.
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createBusiness } from "@/server/services/bootstrap";
import { systemAccounts, type Ctx } from "@/server/services/accounting";
import { saveParty, saveProduct } from "@/server/services/master";
import { saveTradeVoucher } from "@/server/services/voucher";
import { balanceSheet } from "@/server/services/report";
import { closePeriod, getClosing, listPartners, profitPreview, reopenPeriod, savePartners } from "@/server/services/profit-closing";

const run = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

run("profit closing", () => {
  it("shares the profit, locks the period and can be re-opened", async () => {
    const user = await prisma.user.create({ data: { name: "T", email: `p${Date.now()}@test.local`, passwordHash: "x" } });
    const b = await prisma.$transaction((tx) => createBusiness(tx, { name: "লাভ-ক্ষতি টেস্ট", ownerUserId: user.id }));
    await prisma.business.update({ where: { id: b.id }, data: { booksStartDate: D("2026-01-01") } });
    const ctx: Ctx = { businessId: b.id, userId: user.id };
    const acc = await prisma.$transaction((tx) => systemAccounts(tx, b.id));
    const unit = (await prisma.unit.findFirstOrThrow({ where: { businessId: b.id } })).id;
    const wh = (await prisma.warehouse.findFirstOrThrow({ where: { businessId: b.id } })).id;
    const party = (name: string) => ({ name, mobile: null, email: null, address: null, notes: null, openingBalance: 0, creditLimit: 0, creditDays: 0 });
    const cust = await saveParty(ctx, "CUSTOMER", party("কাস্টমার"));
    const sup = await saveParty(ctx, "SUPPLIER", party("সাপ্লায়ার"));
    const prodId = await saveProduct(ctx, { name: "চাল", code: "C1", barcode: null, categoryId: null, brandId: null, unitId: unit, purchasePrice: 50, salePrice: 60, wholesalePrice: 58, minStock: 0, openingStock: 0, openingRate: 0, trackBatch: false });
    const trade = (type: "SALES" | "PURCHASE", date: string, p: string, qty: number, rate: number, paid = 0) =>
      saveTradeVoucher(ctx, type, { date: D(date), reference: null, narration: null, partyAccountId: p, warehouseId: wh, returnOfId: null, dueDate: null, discount: 0, vatPercent: 0, payments: paid ? [{ accountId: acc.CASH, amount: paid, reference: null }] : [], items: [{ productId: prodId, quantity: qty, rate, unitId: null, discount: 0, batchNo: null, expiryDate: null, mfgDate: null }] }, undefined);
    await trade("PURCHASE", "2026-01-10", sup.accountId, 100, 50, 1000);
    await trade("SALES", "2026-02-10", cust.accountId, 40, 60, 500); // revenue 2400, cost 2000 → profit 400

    await expect(savePartners(ctx, [{ name: "ক", sharePercent: 50 }])).rejects.toThrow(); // must total 100
    const [owner] = await listPartners(b.id);
    await savePartners(ctx, [{ id: owner.id, name: "প্রথম মালিক", sharePercent: 60 }, { name: "দ্বিতীয় পার্টনার", sharePercent: 40 }]);

    const pre = await profitPreview(b.id, "2026-01-01", "2026-03-31");
    expect(pre.blockers).toEqual([]);
    expect(pre.netProfit).toBe(400);
    expect(pre.totalSales).toBe(2400);
    expect(pre.closingStock).toBe(3000);
    expect(pre.shares.map((s) => s.amount)).toEqual([240, 160]);

    const vouchersBefore = await prisma.voucher.count({ where: { businessId: b.id } });
    await expect(closePeriod(ctx, { from: "2026-01-01", to: "2026-03-31", shares: [{ partnerId: pre.shares[0].partnerId, mode: "PAYOUT" }, { partnerId: pre.shares[1].partnerId, mode: "CAPITAL" }] })).rejects.toThrow(); // no pay account
    const cash0 = (await prisma.journalEntry.aggregate({ where: { businessId: b.id, accountId: acc.CASH }, _sum: { debit: true, credit: true } }));
    const { id } = await closePeriod(ctx, { from: "2026-01-01", to: "2026-03-31", note: "ত্রৈমাসিক", shares: [{ partnerId: pre.shares[0].partnerId, mode: "PAYOUT", payAccountId: acc.CASH }, { partnerId: pre.shares[1].partnerId, mode: "CAPITAL" }] });

    expect(await prisma.voucher.count({ where: { businessId: b.id } })).toBe(vouchersBefore + 2); // history kept + 2 settlement vouchers
    const cash1 = (await prisma.journalEntry.aggregate({ where: { businessId: b.id, accountId: acc.CASH }, _sum: { debit: true, credit: true } }));
    expect(Number(cash1._sum.credit) - Number(cash0._sum.credit)).toBe(240); // paid out to the first owner
    const bs = await balanceSheet(b.id, D("2026-04-01"), "ALL");
    expect(bs.difference).toBe(0);
    const biz = await prisma.business.findUniqueOrThrow({ where: { id: b.id } });
    expect(biz.lockDate?.toISOString().slice(0, 10)).toBe("2026-03-31");
    await expect(trade("SALES", "2026-03-15", cust.accountId, 1, 60)).rejects.toThrow(); // locked
    await expect(closePeriod(ctx, { from: "2026-02-01", to: "2026-04-30", shares: [] })).rejects.toThrow(); // overlaps

    const slip = await getClosing(b.id, id);
    expect(slip?.closing.shares).toHaveLength(2);
    expect(Number(slip?.closing.netProfit)).toBe(400);

    await reopenPeriod(ctx, id, "সংশোধন");
    expect(await prisma.voucher.count({ where: { businessId: b.id } })).toBe(vouchersBefore);
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).lockDate).toBeNull();
    await trade("SALES", "2026-03-15", cust.accountId, 1, 60); // editable again
  });
});
