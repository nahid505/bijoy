// Period closing: dues, cash and stock must be identical before and after; old transactions must be gone.
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createBusiness } from "@/server/services/bootstrap";
import { systemAccounts, type Ctx } from "@/server/services/accounting";
import { saveParty, saveProduct } from "@/server/services/master";
import { saveCashVoucher, saveTradeVoucher } from "@/server/services/voucher";
import { balancesBefore } from "@/server/services/ledger";
import { closingArchive, closingPreview, runClosing } from "@/server/services/closing";
import { closingWorkbook } from "@/server/services/closing-export";
import { trialBalance } from "@/server/services/report";

const run = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

run("period closing", () => {
  it("carries balances and stock forward, removes the period", async () => {
    const user = await prisma.user.create({ data: { name: "T", email: `c${Date.now()}@test.local`, passwordHash: "x" } });
    const b = await prisma.$transaction((tx) => createBusiness(tx, { name: "সমাপনী টেস্ট", ownerUserId: user.id }));
    await prisma.business.update({ where: { id: b.id }, data: { booksStartDate: D("2026-01-01") } });
    const ctx: Ctx = { businessId: b.id, userId: user.id };
    const acc = await prisma.$transaction((tx) => systemAccounts(tx, b.id));
    const unit = (await prisma.unit.findFirstOrThrow({ where: { businessId: b.id } })).id;
    const wh = (await prisma.warehouse.findFirstOrThrow({ where: { businessId: b.id } })).id;
    const party = (name: string) => ({ name, mobile: null, email: null, address: null, notes: null, openingBalance: 0, creditLimit: 0, creditDays: 0 });
    const cust = await saveParty(ctx, "CUSTOMER", party("কাস্টমার"));
    const sup = await saveParty(ctx, "SUPPLIER", party("সাপ্লায়ার"));
    const prodId = await saveProduct(ctx, { name: "চাল", code: "C1", barcode: null, categoryId: null, brandId: null, unitId: unit, purchasePrice: 50, salePrice: 60, wholesalePrice: 58, minStock: 0, openingStock: 0, openingRate: 0, trackBatch: false });
    const trade = (type: "SALES" | "PURCHASE", date: string, party: string, qty: number, rate: number, paid = 0) =>
      saveTradeVoucher(ctx, type, { date: D(date), reference: null, narration: null, partyAccountId: party, warehouseId: wh, returnOfId: null, dueDate: null, discount: 0, vatPercent: 0, payments: paid ? [{ accountId: acc.CASH, amount: paid, reference: null }] : [], items: [{ productId: prodId, quantity: qty, rate, unitId: null, discount: 0, batchNo: null, expiryDate: null, mfgDate: null }] }, undefined);
    await trade("PURCHASE", "2026-01-10", sup.accountId, 100, 50, 1000);
    await trade("SALES", "2026-02-10", cust.accountId, 40, 60, 500);
    await trade("SALES", "2026-09-10", cust.accountId, 10, 60); // after the cutoff — must survive
    await prisma.posCashEntry.create({ data: { businessId: b.id, type: "ADJUST", amount: 750, createdById: user.id, createdAt: new Date("2026-03-01T10:00:00+06:00") } });
    void saveCashVoucher;

    const ids = [cust.accountId, sup.accountId, acc.CASH];
    const before = await balancesBefore(b.id, undefined, ids, "ALL");
    const stockBefore = Number((await prisma.product.findUniqueOrThrow({ where: { id: prodId } })).stock);

    const cutoff = "2026-06-30";
    const preview = await closingPreview(b.id, cutoff);
    expect(preview.blockers).toEqual([]);
    expect(preview.counts.vouchers).toBeGreaterThanOrEqual(2);
    const archive = await closingArchive(b.id, cutoff);
    expect(archive.chapters).toHaveLength(5);
    expect((await closingWorkbook(archive)).length).toBeGreaterThan(1000);

    const rec = await prisma.periodClosing.create({ data: { businessId: b.id, cutoffDate: D(cutoff), digest: preview.digest, createdById: user.id } });
    await expect(runClosing(ctx, rec.id)).rejects.toThrow(); // no Excel yet
    await prisma.periodClosing.update({ where: { id: rec.id }, data: { excelAt: new Date(), printAt: new Date() } });
    const out = await runClosing(ctx, rec.id);
    expect(out.removed.vouchers).toBeGreaterThanOrEqual(2);

    const after = await balancesBefore(b.id, undefined, ids, "ALL");
    for (const id of ids) expect(after.get(id) ?? 0).toBeCloseTo(before.get(id) ?? 0, 2);
    expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: prodId } })).stock)).toBeCloseTo(stockBefore, 3);
    const moved = await prisma.stockMovement.aggregate({ where: { businessId: b.id, productId: prodId }, _sum: { quantityIn: true, quantityOut: true } });
    expect(Number(moved._sum.quantityIn) - Number(moved._sum.quantityOut)).toBeCloseTo(stockBefore, 3);
    expect((await prisma.posCashEntry.aggregate({ where: { businessId: b.id }, _sum: { amount: true } }))._sum.amount?.toNumber()).toBe(750);
    const left = await prisma.voucher.findMany({ where: { businessId: b.id }, select: { type: true, date: true } });
    expect(left.filter((v) => v.type !== "OPENING" && v.date <= D(cutoff))).toEqual([]);
    const biz = await prisma.business.findUniqueOrThrow({ where: { id: b.id } });
    expect(biz.lockDate?.toISOString().slice(0, 10)).toBe(cutoff);
    expect(biz.booksStartDate.toISOString().slice(0, 10)).toBe("2026-07-01");
    const tb = await trialBalance(b.id, {}, "GENERAL");
    expect(Math.abs(tb.rows.reduce((s, r) => s + r.closing, 0))).toBeLessThan(0.01);
    await expect(runClosing(ctx, rec.id)).rejects.toThrow(); // already completed
  });
});
