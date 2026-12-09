import "server-only";
// হিসাব সমাপনী (period closing) — super admin only.
//   1. closingPreview   what would be removed / kept, the closing balances and stock
//   2. closingArchive   the same period as tables → Excel workbook + book-style print
//   3. runClosing       one DB transaction: carry the closing balances / stock forward as opening entries, then
//                       remove the period's transactions (vouchers, journal, stock movements, transfers, POS records)
// Master data (parties, products, godowns, users, settings) is never touched.
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma, num } from "@/lib/db";
import { round2, round3, round4 } from "@/lib/calc";
import { UserError } from "@/lib/errors";
import { addDays, formatDate, toDateInput } from "@/lib/format";
import { withTenantContext } from "@/lib/tenant-isolation";
import type { BookKey } from "@/lib/book";
import type { EntryLine } from "@/lib/accounting";
import { nextVoucherNo, systemAccounts, writeEntries, type Tx } from "./accounting";
import { godownName } from "../reports/godown";

export const isDay = (v: string | null | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const dateOnly = (day: string) => new Date(`${day}T00:00:00.000Z`);
/** [start, end) of a Bangladesh calendar day (POS bills, shifts and cash entries carry real timestamps). */
const bdEnd = (day: string) => new Date(new Date(`${day}T00:00:00+06:00`).getTime() + 86_400_000);

export const CONFIRM_PHRASE = (cutoff: string) => `CLOSE ${cutoff}`;

// ───────────────────────────── scope ─────────────────────────────

interface Scope {
  cutoff: string;
  day: Date;
  nextDay: string;
  posEnd: Date;
  /** vouchers that cannot be removed (a payroll run, advance or bank record still points at them) */
  retained: string[];
  voucherWhere: Prisma.VoucherWhereInput;
  movementWhere: Prisma.StockMovementWhereInput;
}

async function scopeOf(businessId: string, cutoff: string): Promise<Scope> {
  if (!isDay(cutoff)) throw new UserError("ক্লোজিং তারিখ সঠিক নয়");
  const day = dateOnly(cutoff);
  const inPeriod = { businessId, date: { lte: day } };
  const [runs, advances, batches, transfers] = await Promise.all([
    prisma.payrollRun.findMany({ where: { voucher: { is: inPeriod } }, select: { voucherId: true } }),
    prisma.employeeAdvance.findMany({ where: { voucher: { is: inPeriod } }, select: { voucherId: true } }),
    prisma.bankDisbursementBatch.findMany({ where: { voucher: { is: inPeriod } }, select: { voucherId: true } }),
    prisma.bankTransferLog.findMany({ where: { voucher: { is: inPeriod } }, select: { voucherId: true } }),
  ]);
  const retained = [...new Set([...runs, ...advances, ...batches, ...transfers].map((r) => r.voucherId).filter((x): x is string => !!x))];
  const voucherWhere: Prisma.VoucherWhereInput = { ...inPeriod, ...(retained.length ? { id: { notIn: retained } } : {}) };
  return {
    cutoff,
    day,
    nextDay: addDays(cutoff, 1),
    posEnd: bdEnd(cutoff),
    retained,
    voucherWhere,
    movementWhere: { businessId, OR: [{ voucher: { is: voucherWhere } }, { transfer: { is: { businessId, date: { lte: day } } } }] },
  };
}

async function openShiftCount(businessId: string, posEnd: Date) {
  return prisma.posShift.count({ where: { businessId, status: "OPEN", openedAt: { lt: posEnd } } });
}

// ───────────────────────────── preview ─────────────────────────────

export interface ClosingCounts {
  vouchers: number;
  journalEntries: number;
  stockMovements: number;
  stockTransfers: number;
  retainedVouchers: number;
  posSales: number;
  posReturns: number;
  posPurchases: number;
  posProductions: number;
  posShifts: number;
  posCashEntries: number;
  posStockMovements: number;
}

export interface ClosingPreview {
  businessId: string;
  businessName: string;
  currency: string;
  cutoff: string;
  periodFrom: string;
  counts: ClosingCounts;
  /** cash / bank ledgers: closing balance (+ debit / − credit) */
  cashBank: { id: string; name: string; kind: string; balance: number }[];
  parties: { customers: { count: number; receivable: number }; suppliers: { count: number; payable: number } };
  godownStock: { warehouse: string; products: number; value: number }[];
  pos: { cashBox: number; stockProducts: number; stockValue: number; supplierDue: number; openShifts: number };
  blockers: string[];
  digest: string;
}

/** Fingerprint of everything that will be removed — taken at export time, re-checked before the data is deleted. */
async function fingerprint(businessId: string, s: Scope, counts: ClosingCounts) {
  const [j, m, pc] = await Promise.all([
    prisma.journalEntry.aggregate({ where: { businessId, voucher: { is: s.voucherWhere } }, _sum: { debit: true, credit: true } }),
    prisma.stockMovement.aggregate({ where: s.movementWhere, _sum: { quantityIn: true, quantityOut: true, value: true } }),
    prisma.posCashEntry.aggregate({ where: { businessId, createdAt: { lt: s.posEnd } }, _sum: { amount: true } }),
  ]);
  const raw = JSON.stringify([s.cutoff, counts, num(j._sum.debit), num(j._sum.credit), num(m._sum.quantityIn), num(m._sum.quantityOut), num(m._sum.value), num(pc._sum.amount)]);
  return createHash("sha256").update(raw).digest("hex");
}

async function countsOf(businessId: string, s: Scope): Promise<ClosingCounts> {
  const pos = { businessId, createdAt: { lt: s.posEnd } };
  const [vouchers, journalEntries, stockMovements, stockTransfers, posSales, posReturns, posPurchases, posProductions, posShifts, posCashEntries, posStockMovements] = await Promise.all([
    prisma.voucher.count({ where: s.voucherWhere }),
    prisma.journalEntry.count({ where: { businessId, voucher: { is: s.voucherWhere } } }),
    prisma.stockMovement.count({ where: s.movementWhere }),
    prisma.stockTransfer.count({ where: { businessId, date: { lte: s.day } } }),
    prisma.posSale.count({ where: pos }),
    prisma.posReturn.count({ where: pos }),
    prisma.posPurchase.count({ where: { businessId, date: { lte: s.day } } }),
    prisma.posProduction.count({ where: { businessId, date: { lte: s.day } } }),
    prisma.posShift.count({ where: { businessId, status: "CLOSED", openedAt: { lt: s.posEnd } } }),
    prisma.posCashEntry.count({ where: pos }),
    prisma.posStockMovement.count({ where: pos }),
  ]);
  return { vouchers, journalEntries, stockMovements, stockTransfers, retainedVouchers: s.retained.length, posSales, posReturns, posPurchases, posProductions, posShifts, posCashEntries, posStockMovements };
}

/** closing balance (+ debit / − credit) of every ledger as of the cutoff, all books together, rejected vouchers excluded */
async function balancesAt(businessId: string, cutoff: string) {
  const rows = await prisma.journalEntry.groupBy({
    by: ["accountId"],
    where: { businessId, date: { lte: dateOnly(cutoff) }, voucher: { verificationStatus: { not: "REJECTED" } } },
    _sum: { debit: true, credit: true },
  });
  return new Map(rows.map((r) => [r.accountId, round2(num(r._sum.debit) - num(r._sum.credit))]));
}

async function stockAt(businessId: string, cutoff: string) {
  const where = { businessId, date: { lte: dateOnly(cutoff) } };
  const [all, ins, outs] = await Promise.all([
    prisma.stockMovement.groupBy({ by: ["productId", "warehouseId"], where, _sum: { quantityIn: true, quantityOut: true } }),
    prisma.stockMovement.groupBy({ by: ["productId", "warehouseId"], where: { ...where, quantityIn: { gt: 0 } }, _sum: { value: true } }),
    prisma.stockMovement.groupBy({ by: ["productId", "warehouseId"], where: { ...where, quantityOut: { gt: 0 } }, _sum: { value: true } }),
  ]);
  const vin = new Map(ins.map((r) => [`${r.productId}|${r.warehouseId}`, num(r._sum.value)]));
  const vout = new Map(outs.map((r) => [`${r.productId}|${r.warehouseId}`, num(r._sum.value)]));
  return all
    .map((r) => {
      const k = `${r.productId}|${r.warehouseId}`;
      return { productId: r.productId, warehouseId: r.warehouseId, qty: round3(num(r._sum.quantityIn) - num(r._sum.quantityOut)), value: round2((vin.get(k) ?? 0) - (vout.get(k) ?? 0)) };
    })
    .filter((r) => Math.abs(r.qty) > 0.0005);
}

export async function closingPreview(businessId: string, cutoff: string): Promise<ClosingPreview> {
  return withTenantContext(businessId, async () => {
    const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
    const s = await scopeOf(businessId, cutoff);
    const [counts, bal, accounts, stock, warehouses, posCash, posStock, supplierDue, openShifts] = await Promise.all([
      countsOf(businessId, s),
      balancesAt(businessId, cutoff),
      prisma.account.findMany({ where: { businessId }, select: { id: true, name: true, kind: true } }),
      stockAt(businessId, cutoff),
      prisma.warehouse.findMany({ where: { businessId }, select: { id: true, name: true } }),
      prisma.posCashEntry.aggregate({ where: { businessId, createdAt: { lt: s.posEnd } }, _sum: { amount: true } }),
      prisma.posProduct.findMany({ where: { businessId, stock: { gt: 0 } }, select: { stock: true, costPrice: true } }),
      posSupplierDueAt(businessId, s),
      openShiftCount(businessId, s.posEnd),
    ]);
    const kindOf = new Map(accounts.map((a) => [a.id, a.kind]));
    const wname = new Map(warehouses.map((w) => [w.id, w.name]));
    let receivable = 0, payable = 0, customers = 0, suppliers = 0;
    for (const a of accounts) {
      const b = bal.get(a.id) ?? 0;
      if (b === 0) continue;
      if (a.kind === "CUSTOMER") { customers++; receivable += b; }
      if (a.kind === "SUPPLIER") { suppliers++; payable += -b; }
    }
    const byGodown = new Map<string, { products: number; value: number }>();
    for (const r of stock) {
      const g = byGodown.get(r.warehouseId) ?? { products: 0, value: 0 };
      g.products++; g.value = round2(g.value + r.value);
      byGodown.set(r.warehouseId, g);
    }
    const blockers: string[] = [];
    if (openShifts > 0) blockers.push(`${openShifts}টি POS শিফট এখনও খোলা — আগে শিফট বন্ধ করুন`);
    if (business.lockDate && s.day.getTime() <= business.lockDate.getTime()) blockers.push(`${formatDate(business.lockDate)} পর্যন্ত আগেই ক্লোজ/লক করা আছে — এর পরের তারিখ দিন`);
    if (s.day.getTime() < business.booksStartDate.getTime()) blockers.push("ক্লোজিং তারিখ হিসাব শুরুর তারিখের আগে");
    if (counts.vouchers === 0 && counts.posSales === 0 && counts.stockTransfers === 0 && counts.posPurchases === 0) blockers.push("এই তারিখ পর্যন্ত মোছার মতো কোনো লেনদেন নেই");
    return {
      businessId,
      businessName: business.name,
      currency: business.currencySymbol,
      cutoff,
      periodFrom: toDateInput(business.booksStartDate),
      counts,
      cashBank: accounts.filter((a) => a.kind === "CASH" || a.kind === "BANK").map((a) => ({ id: a.id, name: a.name, kind: a.kind, balance: bal.get(a.id) ?? 0 })).filter((a) => a.balance !== 0),
      parties: { customers: { count: customers, receivable: round2(receivable) }, suppliers: { count: suppliers, payable: round2(payable) } },
      godownStock: [...byGodown].map(([id, g]) => ({ warehouse: godownName(wname.get(id)), ...g })).sort((a, b) => b.value - a.value),
      pos: {
        cashBox: round2(num(posCash._sum.amount)),
        stockProducts: posStock.length,
        stockValue: round2(posStock.reduce((t, p) => t + num(p.stock) * num(p.costPrice), 0)),
        supplierDue: supplierDue.total,
        openShifts,
      },
      blockers,
      digest: await fingerprint(businessId, s, counts),
    };
    void kindOf;
  });
}

/** What the POS owes its suppliers at the cutoff, and the change a closing makes to each supplier's openingDue. */
async function posSupplierDueAt(businessId: string, s: Scope) {
  const [suppliers, purchases, pays] = await Promise.all([
    prisma.posSupplier.findMany({ where: { businessId }, select: { id: true, openingDue: true } }),
    prisma.posPurchase.groupBy({ by: ["supplierId"], where: { businessId, date: { lte: s.day }, supplierId: { not: null } }, _sum: { due: true } }),
    prisma.posCashEntry.groupBy({ by: ["refId"], where: { businessId, type: "SUPPLIER_PAYMENT", createdAt: { lt: s.posEnd } }, _sum: { amount: true } }),
  ]);
  const due = new Map(purchases.map((p) => [p.supplierId as string, num(p._sum.due)]));
  const paid = new Map(pays.map((p) => [p.refId as string, -num(p._sum.amount)]));
  const delta = new Map<string, number>();
  let total = 0;
  for (const sup of suppliers) {
    const d = round2((due.get(sup.id) ?? 0) - (paid.get(sup.id) ?? 0));
    delta.set(sup.id, d);
    total += num(sup.openingDue) + d;
  }
  return { total: round2(total), delta, opening: new Map(suppliers.map((x) => [x.id, num(x.openingDue)])) };
}

// ───────────────────────────── archive (Excel + book print) ─────────────────────────────

export type TableCell = string | number | Date | null;
export interface ArchiveTable {
  key: string;
  title: string;
  columns: { key: string; label: string; format?: "money" | "qty" | "date" | "text" | "int" }[];
  rows: Record<string, TableCell>[];
  /** bold closing row(s) */
  totals?: Record<string, TableCell>;
}
export interface ArchiveChapter { no: number; title: string; tables: ArchiveTable[] }
export interface Archive {
  business: { name: string; address: string | null; mobile: string | null; currency: string };
  from: string;
  to: string;
  summary: { label: string; value: number | string; money?: boolean }[];
  chapters: ArchiveChapter[];
  /** raw sheets only for the Excel file (every voucher line, every stock movement …) */
  extraSheets: ArchiveTable[];
  preview: ClosingPreview;
}

const VTYPE: Record<string, string> = {
  OPENING: "প্রারম্ভিক", RECEIPT: "প্রাপ্তি", PAYMENT: "পরিশোধ", JOURNAL: "জার্নাল", SALES: "বিক্রয়", PURCHASE: "ক্রয়", SALES_RETURN: "বিক্রয় ফেরত",
  PURCHASE_RETURN: "ক্রয় ফেরত", STOCK_JOURNAL: "স্টক জার্নাল", PRODUCTION: "উৎপাদন", DEPOT_DELIVERY: "ডিপো ডেলিভারি",
};
const NATURE_BN: Record<string, string> = { ASSET: "সম্পদ", LIABILITY: "দায়", EQUITY: "মূলধন", INCOME: "আয়", EXPENSE: "ব্যয়" };

export async function closingArchive(businessId: string, cutoff: string): Promise<Archive> {
  return withTenantContext(businessId, async () => {
    const preview = await closingPreview(businessId, cutoff);
    const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
    const day = dateOnly(cutoff);
    const upTo = { businessId, date: { lte: day }, voucher: { verificationStatus: { not: "REJECTED" as const } } };
    const [accounts, bal, entries, vouchers, warehouses, products, stock] = await Promise.all([
      prisma.account.findMany({ where: { businessId }, include: { group: { select: { name: true, sortOrder: true } } }, orderBy: [{ group: { sortOrder: "asc" } }, { name: "asc" }] }),
      balancesAt(businessId, cutoff),
      prisma.journalEntry.findMany({
        where: { ...upTo, account: { kind: { in: ["CASH", "BANK"] } } },
        orderBy: [{ date: "asc" }, { voucher: { createdAt: "asc" } }, { lineNo: "asc" }],
        select: { date: true, debit: true, credit: true, narration: true, account: { select: { id: true, name: true } }, voucher: { select: { voucherNo: true, type: true, narration: true, partyAccount: { select: { name: true } } } } },
      }),
      prisma.voucher.findMany({
        where: { businessId, date: { lte: day }, type: { in: ["SALES", "PURCHASE", "SALES_RETURN", "PURCHASE_RETURN"] }, verificationStatus: { not: "REJECTED" } },
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        select: { date: true, voucherNo: true, type: true, subtotal: true, discount: true, vatAmount: true, amount: true, paidAmount: true, partyAccount: { select: { name: true } }, warehouse: { select: { name: true } }, items: { select: { warehouse: { select: { name: true } } } } },
      }),
      prisma.warehouse.findMany({ where: { businessId }, select: { id: true, name: true } }),
      prisma.product.findMany({ where: { businessId }, select: { id: true, name: true, avgCost: true, unit: { select: { name: true } } } }),
      stockAt(businessId, cutoff),
    ]);
    const money = (n: number) => round2(n);

    // ── cash & bank ledger
    const cashTables: ArchiveTable[] = [];
    const cashAccounts = accounts.filter((a) => a.kind === "CASH" || a.kind === "BANK");
    for (const a of cashAccounts) {
      const lines = entries.filter((e) => e.account.id === a.id);
      if (lines.length === 0) continue;
      let run = 0, dr = 0, cr = 0;
      const rows = lines.map((e) => {
        const d = num(e.debit), c = num(e.credit);
        run = round2(run + d - c); dr += d; cr += c;
        return { date: e.date, voucherNo: e.voucher.voucherNo, type: VTYPE[e.voucher.type] ?? e.voucher.type, particulars: [e.voucher.partyAccount?.name, e.narration ?? e.voucher.narration].filter(Boolean).join(" — "), debit: d || null, credit: c || null, balance: run };
      });
      cashTables.push({
        key: `cash-${a.id}`,
        title: `${a.kind === "BANK" ? "ব্যাংক" : "ক্যাশ"}: ${a.name}`,
        columns: [{ key: "date", label: "তারিখ", format: "date" }, { key: "voucherNo", label: "ভাউচার নং" }, { key: "type", label: "ধরন" }, { key: "particulars", label: "বিবরণ" }, { key: "debit", label: "জমা (ডেবিট)", format: "money" }, { key: "credit", label: "খরচ (ক্রেডিট)", format: "money" }, { key: "balance", label: "জের", format: "money" }],
        rows,
        totals: { date: null, voucherNo: "", type: "", particulars: "সর্বমোট ও ক্লোজিং জের", debit: money(dr), credit: money(cr), balance: money(dr - cr) },
      });
    }

    // ── purchase & sales register
    const regRows = (types: string[]) => {
      let t = { subtotal: 0, discount: 0, vat: 0, total: 0, paid: 0 };
      const rows = vouchers.filter((v) => types.includes(v.type)).map((v) => {
        const gs = [...new Set((v.items.length ? v.items.map((i) => i.warehouse?.name ?? v.warehouse?.name) : [v.warehouse?.name]).map((n) => godownName(n)))].join(", ");
        const sign = v.type.endsWith("RETURN") ? -1 : 1;
        t = { subtotal: t.subtotal + sign * num(v.subtotal), discount: t.discount + sign * num(v.discount), vat: t.vat + sign * num(v.vatAmount), total: t.total + sign * num(v.amount), paid: t.paid + sign * num(v.paidAmount) };
        return { date: v.date, voucherNo: v.voucherNo, type: VTYPE[v.type], party: v.partyAccount?.name ?? "নগদ", godown: gs, subtotal: sign * num(v.subtotal), discount: sign * num(v.discount) || null, vat: sign * num(v.vatAmount) || null, total: sign * num(v.amount), paid: sign * num(v.paidAmount) || null, due: round2(sign * (num(v.amount) - num(v.paidAmount))) || null };
      });
      return { rows, t };
    };
    const regCols = (party: string): ArchiveTable["columns"] => [{ key: "date", label: "তারিখ", format: "date" }, { key: "voucherNo", label: "ভাউচার নং" }, { key: "type", label: "ধরন" }, { key: "party", label: party }, { key: "godown", label: "গোডাউন" }, { key: "subtotal", label: "উপমোট", format: "money" }, { key: "discount", label: "ছাড়", format: "money" }, { key: "vat", label: "ভ্যাট", format: "money" }, { key: "total", label: "মোট", format: "money" }, { key: "paid", label: "পরিশোধ/আদায়", format: "money" }, { key: "due", label: "বাকি", format: "money" }];
    const sales = regRows(["SALES", "SALES_RETURN"]);
    const purch = regRows(["PURCHASE", "PURCHASE_RETURN"]);
    const regTotal = (r: ReturnType<typeof regRows>) => ({ date: null, voucherNo: "", type: "", party: "মোট (ফেরত বাদে নিট)", godown: "", subtotal: money(r.t.subtotal), discount: money(r.t.discount), vat: money(r.t.vat), total: money(r.t.total), paid: money(r.t.paid), due: money(r.t.total - r.t.paid) });

    // ── parties
    const partyRows = (kind: "CUSTOMER" | "SUPPLIER") => {
      const rows = accounts.filter((a) => a.kind === kind).map((a) => ({ name: a.name, balance: bal.get(a.id) ?? 0 })).filter((r) => r.balance !== 0).map((r) => ({ name: r.name, dr: r.balance > 0 ? r.balance : null, cr: r.balance < 0 ? -r.balance : null }));
      return { rows, dr: rows.reduce((s, r) => s + (r.dr ?? 0), 0), cr: rows.reduce((s, r) => s + (r.cr ?? 0), 0) };
    };
    const partyCols: ArchiveTable["columns"] = [{ key: "name", label: "নাম" }, { key: "dr", label: "পাবো (ডেবিট জের)", format: "money" }, { key: "cr", label: "দেবো (ক্রেডিট জের)", format: "money" }];
    const cust = partyRows("CUSTOMER");
    const supp = partyRows("SUPPLIER");

    // ── stock
    const pname = new Map(products.map((p) => [p.id, p]));
    const wname = new Map(warehouses.map((w) => [w.id, w.name]));
    const stockTables: ArchiveTable[] = [];
    for (const w of [...warehouses].sort((a, b) => a.name.localeCompare(b.name))) {
      const rows = stock.filter((r) => r.warehouseId === w.id).map((r) => ({ product: pname.get(r.productId)?.name ?? "—", unit: pname.get(r.productId)?.unit.name ?? "", qty: r.qty, rate: r.qty > 0 ? round2(r.value / r.qty) : null, value: r.value })).sort((a, b) => a.product.localeCompare(b.product));
      if (!rows.length) continue;
      stockTables.push({
        key: `stock-${w.id}`,
        title: `গোডাউন: ${godownName(wname.get(w.id))}`,
        columns: [{ key: "product", label: "পণ্য" }, { key: "unit", label: "একক" }, { key: "qty", label: "মজুদ", format: "qty" }, { key: "rate", label: "গড় দর", format: "money" }, { key: "value", label: "মূল্য", format: "money" }],
        rows,
        totals: { product: "গোডাউন মোট", unit: "", qty: null, rate: null, value: money(rows.reduce((s, r) => s + r.value, 0)) },
      });
    }
    const posProducts = await prisma.posProduct.findMany({ where: { businessId, stock: { not: 0 } }, orderBy: { name: "asc" } });
    if (posProducts.length) {
      stockTables.push({
        key: "stock-pos",
        title: "সুপারশপ POS মজুদ",
        columns: [{ key: "product", label: "পণ্য" }, { key: "unit", label: "একক" }, { key: "qty", label: "মজুদ", format: "qty" }, { key: "rate", label: "খরচ দর", format: "money" }, { key: "value", label: "মূল্য", format: "money" }],
        rows: posProducts.map((p) => ({ product: p.name, unit: p.unit, qty: num(p.stock), rate: num(p.costPrice), value: round2(num(p.stock) * num(p.costPrice)) })),
        totals: { product: "POS মোট", unit: "", qty: null, rate: null, value: money(posProducts.reduce((s, p) => s + num(p.stock) * num(p.costPrice), 0)) },
      });
    }

    // ── trial balance (closing)
    const tb = accounts.map((a) => ({ a, b: bal.get(a.id) ?? 0 })).filter((x) => x.b !== 0);
    const tbRows = tb.map(({ a, b }) => ({ group: a.group.name, name: a.name, nature: NATURE_BN[a.nature] ?? a.nature, dr: b > 0 ? b : null, cr: b < 0 ? -b : null }));
    const tbDr = tbRows.reduce((s, r) => s + (r.dr ?? 0), 0);
    const tbCr = tbRows.reduce((s, r) => s + (r.cr ?? 0), 0);

    // ── summary figures
    const sum = (rows: { total: number | null }[]) => rows.reduce((s, r) => s + (r.total ?? 0), 0);
    const income = tb.filter((x) => x.a.nature === "INCOME").reduce((s, x) => s - x.b, 0);
    const expense = tb.filter((x) => x.a.nature === "EXPENSE").reduce((s, x) => s + x.b, 0);
    const cashTotal = preview.cashBank.reduce((s, a) => s + a.balance, 0);
    const summary: Archive["summary"] = [
      { label: "মোট ক্রয় (নিট)", value: money(sum(purch.rows as { total: number | null }[])), money: true },
      { label: "মোট বিক্রয় (নিট)", value: money(sum(sales.rows as { total: number | null }[])), money: true },
      { label: "মোট আয়", value: money(income), money: true },
      { label: "মোট ব্যয়", value: money(expense), money: true },
      { label: income - expense >= 0 ? "নিট লাভ" : "নিট ক্ষতি", value: money(Math.abs(income - expense)), money: true },
      { label: "ক্লোজিং ক্যাশ ও ব্যাংক", value: money(cashTotal), money: true },
      { label: "পাওনা (কাস্টমার)", value: money(preview.parties.customers.receivable), money: true },
      { label: "দেনা (সরবরাহকারী)", value: money(preview.parties.suppliers.payable), money: true },
      { label: "গোডাউন মজুদ মূল্য", value: money(stock.reduce((s, r) => s + r.value, 0)), money: true },
      { label: "POS ক্যাশ বাক্স", value: preview.pos.cashBox, money: true },
    ];

    // ── POS records
    const posEnd = bdEnd(cutoff);
    const [pSales, pPurch, pProd, pCash, pShifts] = await Promise.all([
      prisma.posSale.findMany({ where: { businessId, createdAt: { lt: posEnd } }, orderBy: { createdAt: "asc" }, select: { billNo: true, createdAt: true, soldByName: true, customerName: true, total: true, paidTotal: true, dueAmount: true } }),
      prisma.posPurchase.findMany({ where: { businessId, date: { lte: day } }, orderBy: { date: "asc" }, select: { purchaseNo: true, date: true, supplier: { select: { name: true } }, total: true, paid: true, due: true } }),
      prisma.posProduction.findMany({ where: { businessId, date: { lte: day } }, orderBy: { date: "asc" }, select: { productionNo: true, date: true, productName: true, quantity: true, totalCost: true } }),
      prisma.posCashEntry.findMany({ where: { businessId, createdAt: { lt: posEnd } }, orderBy: { createdAt: "asc" }, select: { createdAt: true, type: true, head: true, narration: true, amount: true } }),
      prisma.posShift.findMany({ where: { businessId, openedAt: { lt: posEnd } }, orderBy: { openedAt: "asc" }, select: { shiftNo: true, openedAt: true, openedByName: true, openingCash: true, expectedCash: true, countedCash: true, status: true } }),
    ]);
    const posTables: ArchiveTable[] = [
      { key: "pos-sales", title: "POS বিক্রয়", columns: [{ key: "bill", label: "বিল নং" }, { key: "date", label: "তারিখ", format: "date" }, { key: "by", label: "বিক্রেতা" }, { key: "customer", label: "কাস্টমার" }, { key: "total", label: "মোট", format: "money" }, { key: "paid", label: "আদায়", format: "money" }, { key: "due", label: "বাকি", format: "money" }], rows: pSales.map((s) => ({ bill: s.billNo, date: s.createdAt, by: s.soldByName, customer: s.customerName ?? "—", total: num(s.total), paid: num(s.paidTotal), due: num(s.dueAmount) || null })) },
      { key: "pos-purchases", title: "POS ক্রয়", columns: [{ key: "no", label: "ক্রয় নং" }, { key: "date", label: "তারিখ", format: "date" }, { key: "supplier", label: "সরবরাহকারী" }, { key: "total", label: "মোট", format: "money" }, { key: "paid", label: "পরিশোধ", format: "money" }, { key: "due", label: "বাকি", format: "money" }], rows: pPurch.map((p) => ({ no: p.purchaseNo, date: p.date, supplier: p.supplier?.name ?? "—", total: num(p.total), paid: num(p.paid), due: num(p.due) || null })) },
      { key: "pos-production", title: "POS উৎপাদন", columns: [{ key: "no", label: "নং" }, { key: "date", label: "তারিখ", format: "date" }, { key: "product", label: "পণ্য" }, { key: "qty", label: "পরিমাণ", format: "qty" }, { key: "cost", label: "মোট খরচ", format: "money" }], rows: pProd.map((p) => ({ no: p.productionNo, date: p.date, product: p.productName, qty: num(p.quantity), cost: num(p.totalCost) })) },
      { key: "pos-cash", title: "POS ক্যাশ বাক্স", columns: [{ key: "date", label: "তারিখ", format: "date" }, { key: "type", label: "ধরন" }, { key: "head", label: "খাত" }, { key: "note", label: "বিবরণ" }, { key: "amount", label: "টাকা (+জমা / −খরচ)", format: "money" }], rows: pCash.map((c) => ({ date: c.createdAt, type: c.type, head: c.head ?? "", note: c.narration ?? "", amount: num(c.amount) })), totals: { date: null, type: "", head: "", note: "ক্লোজিং ক্যাশ", amount: preview.pos.cashBox } },
      { key: "pos-shifts", title: "POS শিফট", columns: [{ key: "no", label: "শিফট নং" }, { key: "date", label: "খোলা", format: "date" }, { key: "by", label: "খুলেছেন" }, { key: "open", label: "প্রারম্ভিক ক্যাশ", format: "money" }, { key: "expected", label: "প্রত্যাশিত", format: "money" }, { key: "counted", label: "গণনা", format: "money" }], rows: pShifts.map((s) => ({ no: s.shiftNo, date: s.openedAt, by: s.openedByName, open: num(s.openingCash), expected: s.expectedCash === null ? null : num(s.expectedCash), counted: s.countedCash === null ? null : num(s.countedCash) })) },
    ].filter((t) => t.rows.length > 0) as ArchiveTable[];

    // ── Excel-only raw sheets
    const allEntries = await prisma.journalEntry.findMany({
      where: { businessId, voucher: { is: (await scopeOf(businessId, cutoff)).voucherWhere } },
      orderBy: [{ date: "asc" }, { voucher: { createdAt: "asc" } }, { lineNo: "asc" }],
      select: { date: true, debit: true, credit: true, narration: true, book: true, account: { select: { name: true } }, voucher: { select: { voucherNo: true, type: true, reference: true, narration: true } } },
    });
    const moves = await prisma.stockMovement.findMany({
      where: (await scopeOf(businessId, cutoff)).movementWhere,
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      select: { date: true, type: true, quantityIn: true, quantityOut: true, unitCost: true, value: true, batchNo: true, productId: true, warehouseId: true, voucher: { select: { voucherNo: true } } },
    });
    const extraSheets: ArchiveTable[] = [
      { key: "all-entries", title: "সব ভাউচার ও জার্নাল", columns: [{ key: "date", label: "তারিখ", format: "date" }, { key: "voucherNo", label: "ভাউচার নং" }, { key: "type", label: "ধরন" }, { key: "book", label: "বই" }, { key: "account", label: "হিসাব" }, { key: "reference", label: "রেফারেন্স" }, { key: "narration", label: "বিবরণ" }, { key: "debit", label: "ডেবিট", format: "money" }, { key: "credit", label: "ক্রেডিট", format: "money" }], rows: allEntries.map((e) => ({ date: e.date, voucherNo: e.voucher.voucherNo, type: VTYPE[e.voucher.type] ?? e.voucher.type, book: e.book === "DEPOT" ? "ডিপো" : "সাধারণ", account: e.account.name, reference: e.voucher.reference ?? "", narration: e.narration ?? e.voucher.narration ?? "", debit: num(e.debit) || null, credit: num(e.credit) || null })) },
      { key: "all-moves", title: "স্টক মুভমেন্ট", columns: [{ key: "date", label: "তারিখ", format: "date" }, { key: "voucherNo", label: "ভাউচার" }, { key: "type", label: "ধরন" }, { key: "product", label: "পণ্য" }, { key: "godown", label: "গোডাউন" }, { key: "batch", label: "ব্যাচ" }, { key: "in", label: "আসা", format: "qty" }, { key: "out", label: "যাওয়া", format: "qty" }, { key: "cost", label: "খরচ দর", format: "money" }, { key: "value", label: "মূল্য", format: "money" }], rows: moves.map((m) => ({ date: m.date, voucherNo: m.voucher?.voucherNo ?? "ট্রান্সফার", type: m.type, product: pname.get(m.productId)?.name ?? "—", godown: godownName(wname.get(m.warehouseId)), batch: m.batchNo ?? "", in: num(m.quantityIn) || null, out: num(m.quantityOut) || null, cost: num(m.unitCost), value: num(m.value) })) },
    ];

    return {
      business: { name: business.name, address: business.address, mobile: business.mobile, currency: business.currencySymbol },
      from: preview.periodFrom,
      to: cutoff,
      summary,
      chapters: [
        { no: 1, title: "ক্যাশ ও ব্যাংক লেনদেনের বিবরণী (Cash & Bank Ledger)", tables: cashTables },
        { no: 2, title: "ক্রয় ও বিক্রয় বিবরণী (Purchase & Sales Register)", tables: [
          { key: "sales", title: "বিক্রয় বিবরণী", columns: regCols("কাস্টমার"), rows: sales.rows, totals: regTotal(sales) },
          { key: "purchases", title: "ক্রয় বিবরণী", columns: regCols("সরবরাহকারী"), rows: purch.rows, totals: regTotal(purch) },
          ...posTables,
        ] },
        { no: 3, title: "পার্টি / কাস্টমার / সাপ্লায়ার খতিয়ান ও চূড়ান্ত জের", tables: [
          { key: "customers", title: "কাস্টমার — চূড়ান্ত পাওনা জের", columns: partyCols, rows: cust.rows, totals: { name: "মোট", dr: money(cust.dr), cr: money(cust.cr) } },
          { key: "suppliers", title: "সরবরাহকারী — চূড়ান্ত দেনা জের", columns: partyCols, rows: supp.rows, totals: { name: "মোট", dr: money(supp.dr), cr: money(supp.cr) } },
        ] },
        { no: 4, title: "গোডাউনভিত্তিক ও POS অবশিষ্ট মজুদ পণ্যের তালিকা (Closing Stock)", tables: stockTables },
        { no: 5, title: "হিসাব সমাপনী জের (Closing Trial Balance)", tables: [
          { key: "trial", title: "ক্লোজিং ট্রায়াল ব্যালেন্স", columns: [{ key: "group", label: "গ্রুপ" }, { key: "name", label: "হিসাব" }, { key: "nature", label: "ধরন" }, { key: "dr", label: "ডেবিট", format: "money" }, { key: "cr", label: "ক্রেডিট", format: "money" }], rows: tbRows, totals: { group: "", name: "সর্বমোট", nature: "", dr: money(tbDr), cr: money(tbCr) } },
        ] },
      ],
      extraSheets,
      preview,
    };
  });
}

// ───────────────────────────── the closing itself ─────────────────────────────

export interface ClosingSummary {
  cutoff: string;
  removed: ClosingCounts;
  carried: { journalLines: number; stockLines: number; posStockLines: number; posCash: number };
}

type Moves = { key: string; book: BookKey; productId: string; warehouseId: string; batchId: string | null; batchNo: string | null; expiryDate: Date | null; qtyIn: number; qtyOut: number; valIn: number; valOut: number };

export async function runClosing(ctx: { businessId: string; userId: string }, closingId: string): Promise<ClosingSummary> {
  const { businessId } = ctx;
  return withTenantContext(businessId, async () => {
    const rec = await prisma.periodClosing.findFirst({ where: { id: closingId, businessId } });
    if (!rec) throw new UserError("ক্লোজিং রেকর্ড পাওয়া যায়নি");
    if (rec.status !== "DRAFT") throw new UserError("এই ক্লোজিং ইতিমধ্যে সম্পন্ন");
    if (!rec.excelAt) throw new UserError("আগে Excel ফাইল ডাউনলোড করুন");
    if (!rec.printAt) throw new UserError("আগে বই-স্টাইল প্রিন্ট / PDF সংরক্ষণ নিশ্চিত করুন");
    const cutoff = toDateInput(rec.cutoffDate);
    const preview = await closingPreview(businessId, cutoff);
    if (preview.blockers.length) throw new UserError(preview.blockers[0]);
    if (preview.digest !== rec.digest) throw new UserError("Excel ফাইল তৈরির পর ডেটা বদলেছে — আবার Excel ডাউনলোড ও প্রিন্ট নিশ্চিত করুন");
    const s = await scopeOf(businessId, cutoff);

    // ── what to carry forward (computed before anything is removed)
    const nets = await prisma.journalEntry.groupBy({
      by: ["accountId", "book"],
      where: { businessId, voucher: { is: { ...s.voucherWhere, verificationStatus: { not: "REJECTED" } } } },
      _sum: { debit: true, credit: true },
    });
    const natureOf = new Map((await prisma.account.findMany({ where: { businessId }, select: { id: true, nature: true } })).map((a) => [a.id, a.nature]));

    const stockMap = new Map<string, Moves>();
    let cursor: string | undefined;
    for (;;) {
      const rows = await prisma.stockMovement.findMany({
        where: s.movementWhere,
        orderBy: { id: "asc" },
        take: 5000,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        select: { id: true, productId: true, warehouseId: true, batchId: true, batchNo: true, expiryDate: true, quantityIn: true, quantityOut: true, value: true, voucher: { select: { book: true } } },
      });
      if (rows.length === 0) break;
      cursor = rows[rows.length - 1].id;
      for (const r of rows) {
        const book: BookKey = r.voucher?.book === "DEPOT" ? "DEPOT" : "GENERAL";
        const key = `${book}|${r.productId}|${r.warehouseId}|${r.batchId ?? ""}`;
        const m = stockMap.get(key) ?? { key, book, productId: r.productId, warehouseId: r.warehouseId, batchId: r.batchId, batchNo: r.batchNo, expiryDate: r.expiryDate, qtyIn: 0, qtyOut: 0, valIn: 0, valOut: 0 };
        m.qtyIn += num(r.quantityIn); m.qtyOut += num(r.quantityOut);
        if (num(r.quantityIn) > 0) m.valIn += num(r.value);
        if (num(r.quantityOut) > 0) m.valOut += num(r.value);
        stockMap.set(key, m);
      }
    }
    const avg = new Map((await prisma.product.findMany({ where: { businessId }, select: { id: true, avgCost: true } })).map((p) => [p.id, num(p.avgCost)]));

    const pos = {
      cash: round2(num((await prisma.posCashEntry.aggregate({ where: { businessId, createdAt: { lt: s.posEnd } }, _sum: { amount: true } }))._sum.amount)),
      stock: (await prisma.posStockMovement.groupBy({ by: ["productId", "batchId"], where: { businessId, createdAt: { lt: s.posEnd } }, _sum: { quantity: true } })).filter((r) => Math.abs(num(r._sum.quantity)) > 0.0005),
      suppliers: await posSupplierDueAt(businessId, s),
    };

    const nextDate = dateOnly(s.nextDay);
    const nextTs = new Date(`${s.nextDay}T00:00:00+06:00`);
    const carried = { journalLines: 0, stockLines: 0, posStockLines: 0, posCash: pos.cash };

    await prisma.$transaction(
      async (tx: Tx) => {
        const acc = await systemAccounts(tx, businessId);
        const voucherByBook = new Map<BookKey, { id: string; date: Date; businessId: string; book: BookKey }>();
        const closingVoucher = async (book: BookKey) => {
          let v = voucherByBook.get(book);
          if (!v) {
            const created = await tx.voucher.create({
              data: {
                businessId, type: "OPENING", book,
                voucherNo: await nextVoucherNo(tx, businessId, "OPENING", undefined, book),
                date: nextDate, narration: `হিসাব সমাপনী জের — ${formatDate(s.day)} পর্যন্ত`, amount: 0,
                sourceKey: `closing:${closingId}:${book}`, createdById: ctx.userId,
              },
            });
            v = { id: created.id, date: created.date, businessId, book };
            voucherByBook.set(book, v);
          }
          return v;
        };

        // 1. closing balances → one OPENING voucher per book (profit / loss folded into owner's equity)
        for (const book of ["GENERAL", "DEPOT"] as BookKey[]) {
          const net = new Map<string, number>();
          let pl = 0;
          for (const r of nets.filter((x) => x.book === book)) {
            const d = num(r._sum.debit) - num(r._sum.credit);
            const n = natureOf.get(r.accountId);
            if (n === "INCOME" || n === "EXPENSE") pl += d;
            else net.set(r.accountId, (net.get(r.accountId) ?? 0) + d);
          }
          net.set(acc.OPENING_EQUITY, (net.get(acc.OPENING_EQUITY) ?? 0) + pl);
          const lines: EntryLine[] = [];
          let drTotal = 0, crTotal = 0;
          for (const [accountId, d] of net) {
            const v = round2(d);
            if (v === 0) continue;
            lines.push({ accountId, debit: v > 0 ? v : 0, credit: v < 0 ? -v : 0, narration: "সমাপনী জের" });
            drTotal += v > 0 ? v : 0; crTotal += v < 0 ? -v : 0;
          }
          // cents lost to rounding go to the equity line so the voucher balances exactly
          const diff = round2(drTotal - crTotal);
          if (diff !== 0) {
            const e = lines.find((l) => l.accountId === acc.OPENING_EQUITY);
            if (e) { const cur = e.debit - e.credit - diff; e.debit = cur > 0 ? round2(cur) : 0; e.credit = cur < 0 ? round2(-cur) : 0; }
            else lines.push({ accountId: acc.OPENING_EQUITY, debit: diff < 0 ? -diff : 0, credit: diff > 0 ? diff : 0, narration: "সমাপনী জের" });
          }
          const live = lines.filter((l) => l.debit !== 0 || l.credit !== 0);
          if (live.length === 0) continue;
          const v = await closingVoucher(book);
          await writeEntries(tx, v, live);
          await tx.voucher.update({ where: { id: v.id }, data: { amount: round2(live.reduce((t, l) => t + l.debit, 0)) } });
          carried.journalLines += live.length;
        }

        // 2. closing stock → OPENING movements (negative stock stays negative, as an adjustment out)
        const movements: Prisma.StockMovementCreateManyInput[] = [];
        for (const m of stockMap.values()) {
          const qty = round3(m.qtyIn - m.qtyOut);
          if (Math.abs(qty) <= 0.0005) continue;
          const value = m.valIn - m.valOut;
          const cost = qty > 0 && value > 0 ? round4(value / qty) : (avg.get(m.productId) ?? 0);
          const v = await closingVoucher(m.book);
          movements.push({
            businessId, productId: m.productId, warehouseId: m.warehouseId, voucherId: v.id, batchId: m.batchId, batchNo: m.batchNo, expiryDate: m.expiryDate,
            type: qty > 0 ? "OPENING" : "ADJUSTMENT_OUT", date: nextDate,
            quantityIn: qty > 0 ? qty : 0, quantityOut: qty < 0 ? -qty : 0, unitCost: cost, value: round2(Math.abs(qty) * cost),
          });
        }
        for (let i = 0; i < movements.length; i += 500) await tx.stockMovement.createMany({ data: movements.slice(i, i + 500) });
        carried.stockLines = movements.length;

        // 3. remove the period's main-book transactions (journal lines, items, payments, movements go with their voucher)
        await tx.stockTransfer.deleteMany({ where: { businessId, date: { lte: s.day } } });
        await tx.voucher.deleteMany({ where: s.voucherWhere });

        // 4. POS: carry the cash box, stock and supplier dues, then remove the records
        if (pos.cash !== 0) {
          await tx.posCashEntry.create({ data: { businessId, type: "ADJUST", amount: pos.cash, head: "সমাপনী জের", narration: `হিসাব সমাপনী — ${formatDate(s.day)} পর্যন্ত ক্যাশ বাক্সের জের`, createdById: ctx.userId, createdAt: nextTs } });
        }
        if (pos.stock.length) {
          await tx.posStockMovement.createMany({
            data: pos.stock.map((r) => ({ businessId, productId: r.productId, batchId: r.batchId, type: "ADJUST" as const, quantity: round3(num(r._sum.quantity)), note: `হিসাব সমাপনী জের — ${formatDate(s.day)} পর্যন্ত`, createdById: ctx.userId, createdAt: nextTs })),
          });
          carried.posStockLines = pos.stock.length;
        }
        for (const [supplierId, d] of pos.suppliers.delta) {
          if (d !== 0) await tx.posSupplier.update({ where: { id: supplierId }, data: { openingDue: round2((pos.suppliers.opening.get(supplierId) ?? 0) + d) } });
        }
        const posOld = { businessId, createdAt: { lt: s.posEnd } };
        await tx.posReturn.deleteMany({ where: posOld });
        await tx.posReturn.updateMany({ where: { businessId, sale: { is: { businessId, createdAt: { lt: s.posEnd } } } }, data: { saleId: null } }); // later returns keep the bill number only
        await tx.posSale.deleteMany({ where: posOld });
        await tx.posPurchase.deleteMany({ where: { businessId, date: { lte: s.day } } });
        await tx.posProduction.deleteMany({ where: { businessId, date: { lte: s.day } } });
        await tx.posCashEntry.deleteMany({ where: { ...posOld, NOT: { createdAt: nextTs } } });
        await tx.posStockMovement.deleteMany({ where: { ...posOld, NOT: { createdAt: nextTs } } });
        await tx.posShift.deleteMany({ where: { businessId, status: "CLOSED", openedAt: { lt: s.posEnd }, sales: { none: {} }, returns: { none: {} } } });

        // 5. the books now start the next day; old dates are locked; products' / ledgers' own "opening" fields are zero
        await tx.business.update({ where: { id: businessId }, data: { lockDate: s.day, booksStartDate: nextDate } });
        await tx.product.updateMany({ where: { businessId }, data: { openingStock: 0, openingRate: 0 } });

        const summary: ClosingSummary = { cutoff, removed: preview.counts, carried };
        await tx.periodClosing.update({ where: { id: closingId }, data: { status: "COMPLETED", completedAt: new Date(), summary: JSON.stringify(summary) } });
      },
      { timeout: 600_000, maxWait: 30_000 },
    );
    return { cutoff, removed: preview.counts, carried };
  });
}

/** Value of the stock held at the end of `day` (all godowns), for the profit closing statement. */
export async function stockValueAt(businessId: string, day: string): Promise<number> {
  return round2((await stockAt(businessId, day)).reduce((s, r) => s + r.value, 0));
}
