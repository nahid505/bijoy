// সুপারশপ POS — its own books. Products, suppliers, purchases, production, stock, bills, returns, shifts and the CASH BOX
// live in Pos* tables; nothing here writes a Voucher, a StockMovement or a main Product, except transferPosCash(),
// the single link to the general books: one JOURNAL between a main cash / bank ledger and "সুপারশপ POS ক্যাশ".
//   cash box balance = Σ PosCashEntry.amount   (+ sales cash, − refunds, − purchase / supplier payments, − expenses, ± transfers)
//   stock            = PosProduct.stock (cached Σ PosStockMovement) with PosBatch lots (first-expiry-first-out)
//   cost             = moving weighted average (PosProduct.costPrice), set by purchases and production
import { randomUUID } from "node:crypto";
import type { PosCashType, PosMoveType, PosPayMethod, PosProductKind, Prisma } from "@prisma/client";
import { prisma, num } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { round2 } from "@/lib/calc";
import { toDateInput } from "@/lib/format";
import { assertAccounts, assertNotLocked, nextVoucherNo, writeEntries, type Ctx, type Tx } from "./accounting";

const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 };
export const POS_CASH_KEY = "GENERAL_POS_CASH";
export const POS_CASH_NAME = "সুপারশপ POS ক্যাশ";
const POS_TRANSFER_SOURCE = "pos-cash:";

export type PosCtx = Ctx & { userName: string };

// ── dates ───────────────────────────────────────────────────────────────────────────────────
/** Date-only values (purchase / production / expiry dates, voucher dates) are stored as UTC midnight. */
export const dateOnly = (day: string) => new Date(`${day}T00:00:00.000Z`);
export const isDay = (v: string | null | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
export const todayDateOnly = () => dateOnly(toDateInput());
/** [start, end) of a Bangladesh calendar day, for real timestamps (bills, shifts, cash entries). */
export function bdDayRange(day: string) {
  const gte = new Date(`${day}T00:00:00+06:00`);
  return { gte, lt: new Date(gte.getTime() + 86_400_000) };
}
/** Bangladesh calendar day ("YYYY-MM-DD") of a timestamp. */
export const bdDay = (d: Date) => toDateInput(d);
/** [first day, first day of the next month) as Bangladesh timestamps, for "YYYY-MM". */
export function bdMonthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { gte: new Date(`${month}-01T00:00:00+06:00`), lt: new Date(`${next}-01T00:00:00+06:00`) };
}
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const round4 = (n: number) => Math.round(n * 10000) / 10000;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, "").replace(/\.$/, ""));

// ── numbering (atomic, gap-free per business) ─────────────────────────────────────────────────
type SeqKey = "POS:SALE" | "POS:RETURN" | "POS:SHIFT" | "POS:PURCHASE" | "POS:PRODUCTION";
async function nextNo(tx: Tx, businessId: string, key: SeqKey, prefix: string) {
  const c = await tx.counter.upsert({
    where: { businessId_key: { businessId, key } },
    create: { businessId, key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${prefix}-${String(c.value).padStart(6, "0")}`;
}

// ── cash box ────────────────────────────────────────────────────────────────────────────────
export async function cashBalance(db: Pick<Tx, "posCashEntry">, businessId: string, before?: Date) {
  const s = await db.posCashEntry.aggregate({ where: { businessId, ...(before ? { createdAt: { lt: before } } : {}) }, _sum: { amount: true } });
  return round2(num(s._sum.amount));
}

async function postCash(tx: Tx, ctx: PosCtx, type: PosCashType, amount: number, extra: { head?: string | null; narration?: string | null; refType?: string; refId?: string; voucherId?: string } = {}) {
  return tx.posCashEntry.create({
    data: { businessId: ctx.businessId, type, amount: round2(amount), head: extra.head ?? null, narration: extra.narration ?? null, refType: extra.refType, refId: extra.refId, voucherId: extra.voucherId, createdById: ctx.userId },
  });
}

async function assertCashBox(tx: Tx, businessId: string, need: number) {
  const have = await cashBalance(tx, businessId);
  if (have + 0.005 < need) throw new UserError(`POS ক্যাশে যথেষ্ট টাকা নেই (আছে ${fmt(have)}, দরকার ${fmt(need)}) — আগে মূল ক্যাশ থেকে টাকা নিন`);
}

// ── stock ───────────────────────────────────────────────────────────────────────────────────
async function moveStock(tx: Tx, ctx: PosCtx, productId: string, delta: number, type: PosMoveType, extra: { batchId?: string | null; refType?: string; refId?: string; note?: string } = {}) {
  await tx.posProduct.update({ where: { id: productId }, data: { stock: { increment: delta } } });
  await tx.posStockMovement.create({
    data: { businessId: ctx.businessId, productId, batchId: extra.batchId ?? null, type, quantity: delta, refType: extra.refType, refId: extra.refId, note: extra.note, createdById: ctx.userId },
  });
}

/** Weighted-average cost after `qty` more units arrive at `unitCost`. */
function newAverage(stock: number, cost: number, qty: number, unitCost: number) {
  const base = Math.max(stock, 0);
  return round4(base + qty > 0 ? (base * cost + qty * unitCost) / (base + qty) : unitCost);
}

type Lot = Prisma.PromiseReturnType<Tx["posBatch"]["findMany"]>[number];
/** Takes `qty` from the product's lots, earliest expiry first; expired lots only when allowed. Throws when short. */
async function takeFromLots(tx: Tx, businessId: string, p: { id: string; name: string }, qty: number, allowExpired: boolean) {
  const today = todayDateOnly();
  const lots: Lot[] = await tx.posBatch.findMany({
    where: { businessId, productId: p.id, quantity: { gt: 0 }, ...(allowExpired ? {} : { OR: [{ expiryDate: null }, { expiryDate: { gte: today } }] }) },
  });
  // a lot without an expiry date goes after the dated ones (NULL ordering differs between PostgreSQL and MySQL)
  lots.sort((a, b) => (a.expiryDate && b.expiryDate ? a.expiryDate.getTime() - b.expiryDate.getTime() : a.expiryDate ? -1 : b.expiryDate ? 1 : a.createdAt.getTime() - b.createdAt.getTime()));
  let need = qty;
  const parts: { lot: Lot; take: number }[] = [];
  for (const lot of lots) {
    if (need <= 0.0005) break;
    const take = Math.min(need, num(lot.quantity));
    parts.push({ lot, take });
    need = round3(need - take);
  }
  if (need > 0.0005) throw new UserError(`${p.name}: মেয়াদ থাকা ব্যাচে যথেষ্ট স্টক নেই (পাওয়া যায় ${fmt(qty - need)})`);
  for (const { lot, take } of parts) await tx.posBatch.update({ where: { id: lot.id }, data: { quantity: { decrement: take } } });
  return parts;
}

async function addToLot(tx: Tx, businessId: string, productId: string, batchNo: string, qty: number, expiry: Date | null, cost: number | null) {
  return tx.posBatch.upsert({
    where: { businessId_productId_batchNo: { businessId, productId, batchNo } },
    create: { businessId, productId, batchNo, expiryDate: expiry, quantity: qty, costPrice: cost },
    update: { quantity: { increment: qty }, ...(expiry ? { expiryDate: expiry } : {}), ...(cost != null ? { costPrice: cost } : {}) },
  });
}

// ── products ────────────────────────────────────────────────────────────────────────────────
export interface PosProductInput {
  name: string;
  code?: string | null;
  barcode?: string | null;
  category?: string | null;
  kind: PosProductKind;
  unit: string;
  packSize: number;
  costPrice: number;
  salePrice: number;
  wholesalePrice: number;
  minStock: number;
  trackBatch: boolean;
  isActive: boolean;
  /** only when creating */
  openingStock?: number;
}

export async function savePosProduct(ctx: PosCtx, id: string | null, input: PosProductInput) {
  const name = input.name.trim();
  if (!name) throw new UserError("পণ্যের নাম দিন", { name: ["নাম দিন"] });
  if (input.packSize <= 0) throw new UserError("প্যাক সাইজ ১ বা তার বেশি হতে হবে", { packSize: ["প্যাক সাইজ দিন"] });
  const code = input.code?.trim() || null;
  const barcode = input.barcode?.trim() || null;
  return prisma.$transaction(async (tx) => {
    for (const [field, value] of [["code", code], ["barcode", barcode]] as const) {
      if (!value) continue;
      const clash = await tx.posProduct.findFirst({ where: { businessId: ctx.businessId, [field]: value, ...(id ? { NOT: { id } } : {}) }, select: { name: true } });
      if (clash) throw new UserError(`এই ${field === "code" ? "কোড" : "বারকোড"} আগে থেকেই "${clash.name}" পণ্যে আছে`, { [field]: ["আগে থেকেই আছে"] });
    }
    const data = {
      name, code, barcode, category: input.category?.trim() || null, kind: input.kind, unit: input.unit.trim() || "পিস", packSize: input.packSize,
      salePrice: round2(input.salePrice), wholesalePrice: round2(input.wholesalePrice), minStock: input.minStock, trackBatch: input.trackBatch, isActive: input.isActive,
    };
    if (id) {
      const own = await tx.posProduct.findFirst({ where: { id, businessId: ctx.businessId }, select: { id: true } });
      if (!own) throw new UserError("পণ্য পাওয়া যায়নি");
      return tx.posProduct.update({ where: { id }, data });
    }
    const p = await tx.posProduct.create({ data: { businessId: ctx.businessId, ...data, costPrice: round4(input.costPrice) } });
    if (input.openingStock && input.openingStock > 0) {
      if (input.trackBatch) throw new UserError("ব্যাচ ট্র্যাকিংয়ের পণ্যের প্রারম্ভিক স্টক ক্রয় এন্ট্রি দিয়ে তুলুন (ব্যাচ ও মেয়াদ লাগে)");
      await moveStock(tx, ctx, p.id, input.openingStock, "ADJUST", { note: "প্রারম্ভিক স্টক" });
    }
    return p;
  }, TX_OPTIONS);
}

/** Correction (damage, count difference): signed quantity, never below zero. */
export async function adjustPosStock(ctx: PosCtx, input: { productId: string; delta: number; batchId?: string | null; note: string }) {
  if (!input.delta) throw new UserError("সমন্বয়ের পরিমাণ দিন");
  if (!input.note.trim()) throw new UserError("সমন্বয়ের কারণ লিখুন");
  return prisma.$transaction(async (tx) => {
    const p = await tx.posProduct.findFirst({ where: { id: input.productId, businessId: ctx.businessId } });
    if (!p) throw new UserError("পণ্য পাওয়া যায়নি");
    if (num(p.stock) + input.delta < -0.0005) throw new UserError("সমন্বয়ের পর POS স্টক ঋণাত্মক হবে");
    if (input.batchId) {
      const b = await tx.posBatch.findFirst({ where: { id: input.batchId, businessId: ctx.businessId, productId: p.id } });
      if (!b) throw new UserError("ব্যাচ পাওয়া যায়নি");
      if (num(b.quantity) + input.delta < -0.0005) throw new UserError("সমন্বয়ের পর ব্যাচের স্টক ঋণাত্মক হবে");
      await tx.posBatch.update({ where: { id: b.id }, data: { quantity: { increment: input.delta } } });
    }
    await moveStock(tx, ctx, p.id, input.delta, "ADJUST", { batchId: input.batchId ?? null, note: input.note.trim() });
  }, TX_OPTIONS);
}

// ── suppliers, purchases ────────────────────────────────────────────────────────────────────
export async function savePosSupplier(ctx: PosCtx, id: string | null, input: { name: string; phone?: string; address?: string; openingDue: number; isActive: boolean }) {
  const name = input.name.trim();
  if (!name) throw new UserError("সরবরাহকারীর নাম দিন", { name: ["নাম দিন"] });
  const data = { name, phone: input.phone?.trim() || null, address: input.address?.trim() || null, openingDue: round2(input.openingDue), isActive: input.isActive };
  if (!id) return prisma.posSupplier.create({ data: { businessId: ctx.businessId, ...data } });
  const own = await prisma.posSupplier.findFirst({ where: { id, businessId: ctx.businessId }, select: { id: true } });
  if (!own) throw new UserError("সরবরাহকারী পাওয়া যায়নি");
  return prisma.posSupplier.update({ where: { id }, data });
}

/** What the shop owes each supplier: opening due + Σ purchase due − Σ later payments. */
export async function supplierDues(businessId: string, supplierId?: string) {
  const [suppliers, purchases, pays] = await Promise.all([
    prisma.posSupplier.findMany({ where: { businessId, ...(supplierId ? { id: supplierId } : {}) }, orderBy: { name: "asc" } }),
    prisma.posPurchase.groupBy({ by: ["supplierId"], where: { businessId, supplierId: supplierId ?? { not: null } }, _sum: { total: true, due: true } }),
    prisma.posCashEntry.groupBy({ by: ["refId"], where: { businessId, type: "SUPPLIER_PAYMENT", ...(supplierId ? { refId: supplierId } : {}) }, _sum: { amount: true } }),
  ]);
  const bought = new Map(purchases.map((p) => [p.supplierId, { total: num(p._sum.total), due: num(p._sum.due) }]));
  const paid = new Map(pays.map((p) => [p.refId, -num(p._sum.amount)]));
  return suppliers.map((s) => {
    const b = bought.get(s.id) ?? { total: 0, due: 0 };
    return { supplier: s, purchased: round2(b.total), due: round2(num(s.openingDue) + b.due - (paid.get(s.id) ?? 0)), paidLater: round2(paid.get(s.id) ?? 0) };
  });
}

export interface PurchaseInput {
  day: string;
  supplierId?: string | null;
  invoiceNo?: string;
  lines: { productId: string; quantity: number; pack: boolean; unitCost: number; batchNo?: string; expiryDay?: string }[];
  discount: number;
  /** paid now, in cash from the POS cash box */
  paid: number;
  note?: string;
}

export async function createPosPurchase(ctx: PosCtx, input: PurchaseInput) {
  if (!input.lines.length) throw new UserError("কমপক্ষে একটি পণ্য যোগ করুন");
  if (!isDay(input.day)) throw new UserError("তারিখ সঠিক নয়");
  return prisma.$transaction(async (tx) => {
    if (input.supplierId) {
      const s = await tx.posSupplier.findFirst({ where: { id: input.supplierId, businessId: ctx.businessId }, select: { id: true } });
      if (!s) throw new UserError("সরবরাহকারী পাওয়া যায়নি");
    }
    const products = await tx.posProduct.findMany({ where: { businessId: ctx.businessId, id: { in: [...new Set(input.lines.map((l) => l.productId))] } } });
    const pm = new Map(products.map((p) => [p.id, p]));
    const rows = input.lines.map((l) => {
      const p = pm.get(l.productId);
      if (!p) throw new UserError("একটি পণ্য পাওয়া যায়নি");
      if (p.kind === "PRODUCED") throw new UserError(`${p.name} নিজেরা তৈরি পণ্য — এটি উৎপাদন এন্ট্রিতে বাড়ে, ক্রয়ে নয়`);
      const f = l.pack ? Math.max(num(p.packSize), 1) : 1;
      const qty = round3(l.quantity * f);
      if (!(qty > 0)) throw new UserError(`${p.name}: পরিমাণ শূন্যের বেশি হতে হবে`);
      if (!(l.unitCost >= 0)) throw new UserError(`${p.name}: দর সঠিক নয়`);
      const lineTotal = round2(l.quantity * l.unitCost);
      const expiry = l.expiryDay ? (isDay(l.expiryDay) ? dateOnly(l.expiryDay) : null) : null;
      if (l.expiryDay && !expiry) throw new UserError(`${p.name}: মেয়াদের তারিখ সঠিক নয়`);
      if (p.trackBatch && (!l.batchNo?.trim() || !expiry)) throw new UserError(`${p.name}: ব্যাচ নম্বর ও মেয়াদোত্তীর্ণের তারিখ দিন`);
      return { p, qty, lineTotal, batchNo: l.batchNo?.trim() || null, expiry };
    });
    const subtotal = round2(rows.reduce((s, r) => s + r.lineTotal, 0));
    const discount = round2(input.discount);
    if (discount < 0 || discount > subtotal + 0.005) throw new UserError("ছাড় মোট মূল্যের বেশি হতে পারে না");
    const total = round2(subtotal - discount);
    const paid = round2(input.paid);
    if (paid < 0 || paid > total + 0.005) throw new UserError("পরিশোধ মোট বিলের বেশি হতে পারে না");
    const due = round2(total - paid);
    if (due > 0.005 && !input.supplierId) throw new UserError("বাকি ক্রয়ের জন্য সরবরাহকারী নির্বাচন করুন");
    if (paid > 0) await assertCashBox(tx, ctx.businessId, paid);

    const purchase = await tx.posPurchase.create({
      data: {
        businessId: ctx.businessId, purchaseNo: await nextNo(tx, ctx.businessId, "POS:PURCHASE", "PU"), date: dateOnly(input.day), supplierId: input.supplierId || null,
        invoiceNo: input.invoiceNo?.trim() || null, subtotal, discount, total, paid, due, note: input.note?.trim() || null, createdById: ctx.userId,
        items: { create: rows.map((r) => ({ productId: r.p.id, productName: r.p.name, quantity: r.qty, unitCost: round4(r.lineTotal / r.qty), lineTotal: r.lineTotal, batchNo: r.batchNo, expiryDate: r.expiry })) },
      },
    });
    // net cost per unit (the discount is spread over the lines in proportion to their value)
    for (const r of rows) {
      const net = subtotal > 0 ? r.lineTotal - (discount * r.lineTotal) / subtotal : r.lineTotal;
      const unitNet = round4(net / r.qty);
      const cur = await tx.posProduct.findUniqueOrThrow({ where: { id: r.p.id }, select: { stock: true, costPrice: true } });
      await tx.posProduct.update({ where: { id: r.p.id }, data: { costPrice: newAverage(num(cur.stock), num(cur.costPrice), r.qty, unitNet) } });
      let batchId: string | null = null;
      if (r.batchNo) batchId = (await addToLot(tx, ctx.businessId, r.p.id, r.batchNo, r.qty, r.expiry, unitNet)).id;
      await moveStock(tx, ctx, r.p.id, r.qty, "PURCHASE", { batchId, refType: "PosPurchase", refId: purchase.id });
    }
    if (paid > 0) await postCash(tx, ctx, "PURCHASE_PAYMENT", -paid, { head: "ক্রয়", narration: purchase.purchaseNo, refType: "PosPurchase", refId: purchase.id });
    return purchase;
  }, TX_OPTIONS);
}

export async function payPosSupplier(ctx: PosCtx, input: { supplierId: string; amount: number; note?: string }) {
  if (!(input.amount > 0)) throw new UserError("পরিমাণ শূন্যের বেশি হতে হবে");
  return prisma.$transaction(async (tx) => {
    const sup = await tx.posSupplier.findFirst({ where: { id: input.supplierId, businessId: ctx.businessId } });
    if (!sup) throw new UserError("সরবরাহকারী পাওয়া যায়নি");
    const [d] = await supplierDues(ctx.businessId, sup.id);
    if (input.amount > d.due + 0.005) throw new UserError(`${sup.name}-এর বাকি ${fmt(d.due)} টাকা — এর বেশি পরিশোধ করা যায় না`);
    await assertCashBox(tx, ctx.businessId, input.amount);
    return postCash(tx, ctx, "SUPPLIER_PAYMENT", -input.amount, { head: sup.name, narration: input.note?.trim() || "সরবরাহকারীকে পরিশোধ", refType: "PosSupplier", refId: sup.id });
  }, TX_OPTIONS);
}

// ── production (sweets, curd …) ─────────────────────────────────────────────────────────────
export interface ProductionInput {
  day: string;
  productId: string;
  quantity: number;
  inputs: { productId: string; quantity: number }[];
  otherCost: number;
  batchNo?: string;
  expiryDay?: string;
  note?: string;
  saveRecipe?: boolean;
}

export async function createPosProduction(ctx: PosCtx, input: ProductionInput) {
  if (!isDay(input.day)) throw new UserError("তারিখ সঠিক নয়");
  if (!(input.quantity > 0)) throw new UserError("উৎপাদনের পরিমাণ দিন");
  if (!input.inputs.length) throw new UserError("কমপক্ষে একটি কাঁচামাল দিন");
  if (input.inputs.some((i) => i.productId === input.productId)) throw new UserError("উৎপাদিত পণ্য নিজেই কাঁচামাল হতে পারে না");
  return prisma.$transaction(async (tx) => {
    const out = await tx.posProduct.findFirst({ where: { id: input.productId, businessId: ctx.businessId } });
    if (!out) throw new UserError("উৎপাদিত পণ্য পাওয়া যায়নি");
    if (out.kind === "RAW") throw new UserError(`${out.name} কাঁচামাল হিসেবে চিহ্নিত — উৎপাদিত পণ্য নির্বাচন করুন`);
    const expiry = input.expiryDay ? (isDay(input.expiryDay) ? dateOnly(input.expiryDay) : null) : null;
    if (input.expiryDay && !expiry) throw new UserError("মেয়াদের তারিখ সঠিক নয়");
    const batchNo = input.batchNo?.trim() || null;
    if (out.trackBatch && (!batchNo || !expiry)) throw new UserError(`${out.name}: ব্যাচ নম্বর ও মেয়াদোত্তীর্ণের তারিখ দিন`);

    const ins = await tx.posProduct.findMany({ where: { businessId: ctx.businessId, id: { in: input.inputs.map((i) => i.productId) } } });
    const im = new Map(ins.map((p) => [p.id, p]));
    const lines = input.inputs.map((i) => {
      const p = im.get(i.productId);
      if (!p) throw new UserError("একটি কাঁচামাল পাওয়া যায়নি");
      if (!(i.quantity > 0)) throw new UserError(`${p.name}: পরিমাণ দিন`);
      if (num(p.stock) + 0.0005 < i.quantity) throw new UserError(`${p.name}: স্টকে আছে ${fmt(num(p.stock))}, লাগবে ${fmt(i.quantity)}`);
      return { p, qty: round3(i.quantity), cost: num(p.costPrice), lineCost: round2(i.quantity * num(p.costPrice)) };
    });
    const materialCost = round2(lines.reduce((s, l) => s + l.lineCost, 0));
    const otherCost = round2(Math.max(0, input.otherCost || 0));
    const totalCost = round2(materialCost + otherCost);
    const unitCost = round4(totalCost / input.quantity);

    const prod = await tx.posProduction.create({
      data: {
        businessId: ctx.businessId, productionNo: await nextNo(tx, ctx.businessId, "POS:PRODUCTION", "PR"), date: dateOnly(input.day), productId: out.id, productName: out.name,
        quantity: input.quantity, materialCost, otherCost, totalCost, unitCost, batchNo, expiryDate: expiry, note: input.note?.trim() || null, createdById: ctx.userId,
        inputs: { create: lines.map((l) => ({ productId: l.p.id, productName: l.p.name, quantity: l.qty, unitCost: l.cost, lineCost: l.lineCost })) },
      },
    });
    for (const l of lines) {
      if (l.p.trackBatch) {
        for (const { lot, take } of await takeFromLots(tx, ctx.businessId, l.p, l.qty, false)) {
          await tx.posStockMovement.create({ data: { businessId: ctx.businessId, productId: l.p.id, batchId: lot.id, type: "PRODUCTION_OUT", quantity: -take, refType: "PosProduction", refId: prod.id, createdById: ctx.userId } });
        }
        await tx.posProduct.update({ where: { id: l.p.id }, data: { stock: { decrement: l.qty } } });
      } else {
        await moveStock(tx, ctx, l.p.id, -l.qty, "PRODUCTION_OUT", { refType: "PosProduction", refId: prod.id });
      }
    }
    const cur = await tx.posProduct.findUniqueOrThrow({ where: { id: out.id }, select: { stock: true, costPrice: true } });
    await tx.posProduct.update({ where: { id: out.id }, data: { costPrice: newAverage(num(cur.stock), num(cur.costPrice), input.quantity, unitCost) } });
    const batchId = batchNo ? (await addToLot(tx, ctx.businessId, out.id, batchNo, input.quantity, expiry, unitCost)).id : null;
    await moveStock(tx, ctx, out.id, input.quantity, "PRODUCTION_IN", { batchId, refType: "PosProduction", refId: prod.id });

    if (input.saveRecipe) {
      const r = await tx.posRecipe.upsert({ where: { businessId_productId: { businessId: ctx.businessId, productId: out.id } }, create: { businessId: ctx.businessId, productId: out.id, yieldQty: input.quantity }, update: { yieldQty: input.quantity } });
      await tx.posRecipeLine.deleteMany({ where: { recipeId: r.id } });
      await tx.posRecipeLine.createMany({ data: lines.map((l) => ({ recipeId: r.id, productId: l.p.id, quantity: l.qty })) });
    }
    return prod;
  }, TX_OPTIONS);
}

// ── cash box: expenses and the link to the main cash ────────────────────────────────────────
export async function recordPosExpense(ctx: PosCtx, input: { head: string; amount: number; note?: string }) {
  if (!(input.amount > 0)) throw new UserError("পরিমাণ শূন্যের বেশি হতে হবে");
  if (!input.head.trim()) throw new UserError("খরচের খাত লিখুন");
  return prisma.$transaction(async (tx) => {
    await assertCashBox(tx, ctx.businessId, input.amount);
    return postCash(tx, ctx, "EXPENSE", -input.amount, { head: input.head.trim(), narration: input.note?.trim() || null });
  }, TX_OPTIONS);
}

/** The "সুপারশপ POS ক্যাশ" ledger in the general books (group নগদ) — created on first use. */
async function ensurePosMainAccount(tx: Tx, businessId: string) {
  const found = await tx.account.findFirst({ where: { businessId, systemKey: POS_CASH_KEY }, select: { id: true } });
  if (found) return found.id;
  const group = await tx.accountGroup.findFirst({ where: { businessId, systemKey: "CASH_IN_HAND" }, select: { id: true } });
  if (!group) throw new UserError("মূল হিসাবে 'নগদ' গ্রুপ পাওয়া যায়নি");
  return (await tx.account.create({ data: { businessId, groupId: group.id, nature: "ASSET", kind: "CASH", name: POS_CASH_NAME, code: null, systemKey: POS_CASH_KEY, isSystem: true } })).id;
}

/**
 * The only door between the two sets of books. IN: main cash / bank → POS cash box (Dr সুপারশপ POS ক্যাশ, Cr main).
 * OUT: POS cash box → main cash / bank (Dr main, Cr সুপারশপ POS ক্যাশ). Both are general-book JOURNAL vouchers.
 */
export async function transferPosCash(ctx: PosCtx, input: { direction: "IN" | "OUT"; amount: number; accountId: string; day: string; note?: string }) {
  if (!(input.amount > 0)) throw new UserError("পরিমাণ শূন্যের বেশি হতে হবে");
  if (!isDay(input.day)) throw new UserError("তারিখ সঠিক নয়");
  const date = dateOnly(input.day);
  return prisma.$transaction(async (tx) => {
    await assertNotLocked(tx, ctx.businessId, date);
    await assertAccounts(tx, ctx.businessId, [input.accountId], { kinds: ["CASH", "BANK"], label: "নগদ/ব্যাংক হিসাব" });
    const posAcc = await ensurePosMainAccount(tx, ctx.businessId);
    if (input.accountId === posAcc) throw new UserError("মূল নগদ/ব্যাংক হিসাব নির্বাচন করুন");
    if (input.direction === "IN") {
      const s = await tx.journalEntry.aggregate({ where: { businessId: ctx.businessId, accountId: input.accountId }, _sum: { debit: true, credit: true } });
      const have = round2(num(s._sum.debit) - num(s._sum.credit));
      if (have + 0.005 < input.amount) throw new UserError(`মূল হিসাবে যথেষ্ট টাকা নেই (আছে ${fmt(have)})`);
    } else {
      await assertCashBox(tx, ctx.businessId, input.amount);
    }
    const narration = input.note?.trim() || (input.direction === "IN" ? "সুপারশপ POS-এ ক্যাশ প্রদান" : "সুপারশপ POS থেকে ক্যাশ ফেরত");
    const voucher = await tx.voucher.create({
      data: {
        businessId: ctx.businessId, type: "JOURNAL", book: "GENERAL", date, narration, amount: input.amount, sourceKey: `${POS_TRANSFER_SOURCE}${randomUUID()}`,
        voucherNo: await nextVoucherNo(tx, ctx.businessId, "JOURNAL"), createdById: ctx.userId,
      },
    });
    const [to, from] = input.direction === "IN" ? [posAcc, input.accountId] : [input.accountId, posAcc];
    await writeEntries(tx, voucher, [
      { accountId: to, debit: input.amount, credit: 0, narration },
      { accountId: from, debit: 0, credit: input.amount, narration },
    ]);
    await postCash(tx, ctx, input.direction === "IN" ? "TRANSFER_IN" : "TRANSFER_OUT", input.direction === "IN" ? input.amount : -input.amount, { head: "মূল ক্যাশ", narration, refType: "Voucher", refId: voucher.id, voucherId: voucher.id });
    return voucher;
  }, TX_OPTIONS);
}

// ── shifts ──────────────────────────────────────────────────────────────────────────────────
export async function getOpenShift(businessId: string, userId: string) {
  return prisma.posShift.findFirst({ where: { businessId, openedById: userId, status: "OPEN" }, orderBy: { openedAt: "desc" } });
}

export async function openShift(ctx: PosCtx, openingCash: number, note?: string) {
  if (!(openingCash >= 0)) throw new UserError("শুরুর ক্যাশ ঋণাত্মক হতে পারে না");
  return prisma.$transaction(async (tx) => {
    const open = await tx.posShift.findFirst({ where: { businessId: ctx.businessId, openedById: ctx.userId, status: "OPEN" } });
    if (open) throw new UserError(`আপনার শিফট ${open.shiftNo} আগে থেকেই চালু আছে`);
    return tx.posShift.create({
      data: { businessId: ctx.businessId, shiftNo: await nextNo(tx, ctx.businessId, "POS:SHIFT", "SH"), openedById: ctx.userId, openedByName: ctx.userName, openingCash: round2(openingCash), note: note || null },
    });
  }, TX_OPTIONS);
}

export interface ShiftTotals {
  salesCount: number;
  salesTotal: number;
  discountTotal: number;
  /** applied payments by method (CASH is the part of the bill paid in cash, not the tendered amount) */
  paid: Record<PosPayMethod, number>;
  returnsCount: number;
  returnsTotal: number;
  /** money refunded by method, EXCHANGE = credit issued (no money out) */
  refunds: Record<PosPayMethod, number>;
  expectedCash: number;
}

const zeroMethods = (): Record<PosPayMethod, number> => ({ CASH: 0, BANK: 0, MOBILE: 0, DUE: 0, EXCHANGE: 0 });

export async function shiftTotals(businessId: string, shift: { id: string; openingCash: unknown }): Promise<ShiftTotals> {
  const [sales, pays, rets] = await Promise.all([
    prisma.posSale.aggregate({ where: { businessId, shiftId: shift.id }, _count: true, _sum: { total: true, discount: true, dueAmount: true } }),
    prisma.posPayment.groupBy({ by: ["method"], where: { sale: { businessId, shiftId: shift.id } }, _sum: { amount: true } }),
    prisma.posReturn.groupBy({ by: ["refundMethod"], where: { businessId, shiftId: shift.id }, _count: true, _sum: { totalAmount: true } }),
  ]);
  const paid = zeroMethods();
  for (const p of pays) paid[p.method] = round2(num(p._sum.amount));
  paid.DUE = round2(num(sales._sum.dueAmount));
  const refunds = zeroMethods();
  let returnsCount = 0;
  let returnsTotal = 0;
  for (const r of rets) {
    refunds[r.refundMethod] = round2(num(r._sum.totalAmount));
    returnsCount += r._count;
    returnsTotal += num(r._sum.totalAmount);
  }
  return {
    salesCount: sales._count, salesTotal: round2(num(sales._sum.total)), discountTotal: round2(num(sales._sum.discount)), paid,
    returnsCount, returnsTotal: round2(returnsTotal), refunds, expectedCash: round2(num(shift.openingCash) + paid.CASH - refunds.CASH),
  };
}

export async function closeShift(ctx: Ctx, shiftId: string, countedCash: number, note?: string) {
  if (!(countedCash >= 0)) throw new UserError("গণনা করা ক্যাশ ঋণাত্মক হতে পারে না");
  const shift = await prisma.posShift.findFirst({ where: { id: shiftId, businessId: ctx.businessId } });
  if (!shift) throw new UserError("শিফট পাওয়া যায়নি");
  if (shift.status !== "OPEN") throw new UserError("শিফটটি আগেই বন্ধ করা হয়েছে");
  if (shift.openedById !== ctx.userId) throw new UserError("শিফট শুধু যিনি চালু করেছেন তিনিই বন্ধ করতে পারবেন");
  const t = await shiftTotals(ctx.businessId, shift);
  return prisma.posShift.update({
    where: { id: shift.id },
    data: { status: "CLOSED", closedAt: new Date(), closedById: ctx.userId, countedCash: round2(countedCash), expectedCash: t.expectedCash, note: note || shift.note },
  });
}

// ── sale ────────────────────────────────────────────────────────────────────────────────────
export interface SaleLineInput {
  productId: string;
  /** in the chosen unit (pieces, or packs when pack = true) */
  quantity: number;
  pack: boolean;
  /** line discount, taka */
  discount: number;
}
export interface SalePaymentInput {
  method: "CASH" | "BANK" | "MOBILE" | "EXCHANGE";
  amount: number;
  reference?: string;
}
export interface SaleInput {
  lines: SaleLineInput[];
  priceMode: "retail" | "wholesale";
  discount: number;
  vatPercent: number;
  payments: SalePaymentInput[];
  cashTendered: number;
  customerName?: string;
  customerPhone?: string;
  note?: string;
}

export async function createPosSale(ctx: PosCtx & { allowExpiredSale: boolean }, input: SaleInput) {
  if (!input.lines.length) throw new UserError("কার্টে কোনো পণ্য নেই");
  return prisma.$transaction(async (tx) => {
    const shift = await tx.posShift.findFirst({ where: { businessId: ctx.businessId, openedById: ctx.userId, status: "OPEN" } });
    if (!shift) throw new UserError("আগে শিফট চালু করুন");

    const products = await tx.posProduct.findMany({ where: { businessId: ctx.businessId, id: { in: [...new Set(input.lines.map((l) => l.productId))] }, isActive: true, kind: { not: "RAW" } } });
    const pm = new Map(products.map((p) => [p.id, p]));
    type Item = { productId: string; productName: string; barcode: string | null; unitName: string | null; batchId: string | null; batchNo: string | null; expiryDate: Date | null; quantity: number; packSize: number; unitPrice: number; unitCost: number; discount: number; lineTotal: number };
    const items: Item[] = [];
    const moves: { productId: string; batchId: string | null; quantity: number }[] = [];

    for (const l of input.lines) {
      const p = pm.get(l.productId);
      if (!p) throw new UserError("কার্টের একটি পণ্য পাওয়া যায়নি বা বিক্রয়যোগ্য নয়");
      const packSize = Math.max(num(p.packSize), 1);
      const qty = round3(l.quantity * (l.pack ? packSize : 1));
      if (!(qty > 0)) throw new UserError(`${p.name}: পরিমাণ শূন্যের বেশি হতে হবে`);
      const price = input.priceMode === "wholesale" && num(p.wholesalePrice) > 0 ? num(p.wholesalePrice) : num(p.salePrice);
      const gross = round2(qty * price);
      if (l.discount < 0 || l.discount > gross + 0.005) throw new UserError(`${p.name}: ডিসকাউন্ট লাইন মূল্যের বেশি হতে পারে না`);
      const lineDiscount = round2(Math.min(l.discount, gross));
      const fresh = await tx.posProduct.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } });
      if (num(fresh.stock) + 0.0005 < qty) throw new UserError(`${p.name}: POS স্টকে আছে ${fmt(num(fresh.stock))}, চাহিদা ${fmt(qty)}`);

      const base = { productId: p.id, productName: p.name, barcode: p.barcode, unitName: p.unit, packSize, unitPrice: price, unitCost: num(p.costPrice) };
      if (p.trackBatch) {
        const parts = await takeFromLots(tx, ctx.businessId, p, qty, ctx.allowExpiredSale);
        let left = lineDiscount;
        parts.forEach(({ lot, take }, i) => {
          const share = i === parts.length - 1 ? left : round2((lineDiscount * take) / qty);
          left = round2(left - share);
          items.push({ ...base, batchId: lot.id, batchNo: lot.batchNo, expiryDate: lot.expiryDate, quantity: take, discount: share, lineTotal: round2(round2(take * price) - share) });
          moves.push({ productId: p.id, batchId: lot.id, quantity: -take });
        });
      } else {
        items.push({ ...base, batchId: null, batchNo: null, expiryDate: null, quantity: qty, discount: lineDiscount, lineTotal: round2(gross - lineDiscount) });
        moves.push({ productId: p.id, batchId: null, quantity: -qty });
      }
      // keep the running stock honest if the same product is on two lines
      await tx.posProduct.update({ where: { id: p.id }, data: { stock: { decrement: qty } } });
    }

    const subtotal = round2(items.reduce((s, i) => s + i.lineTotal, 0));
    const discount = round2(input.discount);
    if (discount < 0 || discount > subtotal + 0.005) throw new UserError("বিল ডিসকাউন্ট মোট মূল্যের বেশি হতে পারে না");
    const vatPercent = Math.max(0, input.vatPercent || 0);
    const vatAmount = round2(((subtotal - discount) * vatPercent) / 100);
    const total = round2(subtotal - discount + vatAmount);

    // payments: what each method covers (not what was handed over); the rest is due
    const pays = input.payments.filter((p) => p.amount > 0);
    const paidTotal = round2(pays.reduce((s, p) => s + p.amount, 0));
    if (paidTotal > total + 0.005) throw new UserError("পেমেন্টের যোগফল বিলের মোটের বেশি");
    const due = round2(Math.max(0, total - paidTotal));
    if (due > 0.005 && !input.customerName?.trim()) throw new UserError("বাকি বিক্রয়ের জন্য কাস্টমারের নাম দিন", { customerName: ["নাম দিন"] });
    const cashApplied = round2(pays.filter((p) => p.method === "CASH").reduce((s, p) => s + p.amount, 0));
    const tendered = cashApplied > 0 ? round2(Math.max(input.cashTendered || 0, cashApplied)) : 0;
    const change = round2(tendered - cashApplied);

    for (const p of pays.filter((x) => x.method === "EXCHANGE")) {
      const r = await tx.posReturn.findFirst({ where: { businessId: ctx.businessId, returnNo: (p.reference ?? "").trim(), kind: "EXCHANGE" } });
      if (!r) throw new UserError("এক্সচেঞ্জ ক্রেডিটের রিটার্ন নম্বর সঠিক নয়");
      if (num(r.totalAmount) - num(r.creditUsed) + 0.005 < p.amount) throw new UserError(`${r.returnNo}: ক্রেডিট অবশিষ্ট ${fmt(num(r.totalAmount) - num(r.creditUsed))} টাকা`);
      await tx.posReturn.update({ where: { id: r.id }, data: { creditUsed: { increment: p.amount } } });
    }

    const sale = await tx.posSale.create({
      data: {
        businessId: ctx.businessId, billNo: await nextNo(tx, ctx.businessId, "POS:SALE", "POS"), shiftId: shift.id, soldById: ctx.userId, soldByName: ctx.userName,
        customerName: input.customerName?.trim() || null, customerPhone: input.customerPhone?.trim() || null, priceMode: input.priceMode,
        subtotal, discount, vatPercent, vatAmount, total, paidTotal, dueAmount: due, cashTendered: tendered, changeReturned: change, note: input.note?.trim() || null,
        items: { create: items },
        payments: { create: pays.map((p) => ({ method: p.method, amount: round2(p.amount), reference: p.reference?.trim() || null })) },
      },
    });
    for (const m of moves) if (m.batchId) await tx.posStockMovement.create({ data: { businessId: ctx.businessId, productId: m.productId, batchId: m.batchId, type: "SALE", quantity: m.quantity, refType: "PosSale", refId: sale.id, createdById: ctx.userId } });
    const noBatch = new Map<string, number>();
    for (const m of moves) if (!m.batchId) noBatch.set(m.productId, (noBatch.get(m.productId) ?? 0) + m.quantity);
    for (const [productId, q] of noBatch) await tx.posStockMovement.create({ data: { businessId: ctx.businessId, productId, type: "SALE", quantity: q, refType: "PosSale", refId: sale.id, createdById: ctx.userId } });
    if (cashApplied > 0) await postCash(tx, ctx, "SALE_CASH", cashApplied, { head: "বিক্রয়", narration: sale.billNo, refType: "PosSale", refId: sale.id });
    return sale;
  }, TX_OPTIONS);
}

// ── return / exchange ───────────────────────────────────────────────────────────────────────
export interface ReturnInput {
  saleId: string;
  kind: "RETURN" | "EXCHANGE";
  refundMethod: "CASH" | "BANK" | "MOBILE";
  lines: { saleItemId: string; quantity: number }[];
  reason?: string;
}

export async function createPosReturn(ctx: PosCtx, input: ReturnInput) {
  const lines = input.lines.filter((l) => l.quantity > 0);
  if (!lines.length) throw new UserError("ফেরতের জন্য অন্তত একটি পণ্যের পরিমাণ দিন");
  return prisma.$transaction(async (tx) => {
    const shift = await tx.posShift.findFirst({ where: { businessId: ctx.businessId, openedById: ctx.userId, status: "OPEN" } });
    if (!shift) throw new UserError("রিটার্ন নিতে আগে শিফট চালু করুন");
    const sale = await tx.posSale.findFirst({ where: { id: input.saleId, businessId: ctx.businessId }, include: { items: true } });
    if (!sale) throw new UserError("POS বিল পাওয়া যায়নি");
    const byId = new Map(sale.items.map((i) => [i.id, i]));
    const ratio = num(sale.subtotal) > 0 ? num(sale.total) / num(sale.subtotal) : 1; // bill discount and VAT spread over the lines

    let amount = 0;
    const retItems: { saleItemId: string; productId: string; productName: string; batchId: string | null; quantity: number; unitPrice: number; lineTotal: number }[] = [];
    for (const l of lines) {
      const it = byId.get(l.saleItemId);
      if (!it) throw new UserError("বিলে এই আইটেম নেই");
      const left = round3(num(it.quantity) - num(it.returnedQty));
      if (l.quantity > left + 0.0005) throw new UserError(`${it.productName}: ফেরতযোগ্য সর্বোচ্চ ${fmt(left)}`);
      const unitNet = num(it.lineTotal) / num(it.quantity);
      const lineTotal = round2(unitNet * l.quantity * ratio);
      amount += lineTotal;
      retItems.push({ saleItemId: it.id, productId: it.productId, productName: it.productName, batchId: it.batchId, quantity: l.quantity, unitPrice: round2(unitNet * ratio), lineTotal });
    }
    amount = round2(amount);

    let refund = amount;
    if (input.kind === "RETURN") {
      // never refund more than the customer actually paid on this bill (the due part is not money)
      const prev = await tx.posReturn.aggregate({ where: { businessId: ctx.businessId, saleId: sale.id, kind: "RETURN" }, _sum: { totalAmount: true } });
      refund = round2(Math.min(amount, Math.max(0, num(sale.paidTotal) - num(prev._sum.totalAmount))));
    }
    const method: PosPayMethod = input.kind === "EXCHANGE" ? "EXCHANGE" : input.refundMethod;
    const ret = await tx.posReturn.create({
      data: {
        businessId: ctx.businessId, returnNo: await nextNo(tx, ctx.businessId, "POS:RETURN", "RT"), kind: input.kind, saleId: sale.id, saleBillNo: sale.billNo, shiftId: shift.id,
        createdById: ctx.userId, createdByName: ctx.userName, refundMethod: method, totalAmount: refund, reason: input.reason?.trim() || null, items: { create: retItems },
      },
    });
    for (const r of retItems) {
      await tx.posSaleItem.update({ where: { id: r.saleItemId }, data: { returnedQty: { increment: r.quantity } } });
      if (r.batchId) await tx.posBatch.update({ where: { id: r.batchId }, data: { quantity: { increment: r.quantity } } });
      await moveStock(tx, ctx, r.productId, r.quantity, "RETURN", { batchId: r.batchId, refType: "PosReturn", refId: ret.id });
    }
    if (method === "CASH" && refund > 0) await postCash(tx, ctx, "REFUND_CASH", -refund, { head: "রিটার্ন", narration: ret.returnNo, refType: "PosReturn", refId: ret.id });
    return { ret, computed: amount };
  }, TX_OPTIONS);
}

// ── reports ─────────────────────────────────────────────────────────────────────────────────
export interface PosPeriodReport {
  sales: { count: number; gross: number; discount: number; vat: number; total: number; due: number };
  paid: { cash: number; bank: number; mobile: number; exchange: number };
  returns: { count: number; total: number; cash: number };
  purchases: { count: number; total: number; paid: number; due: number };
  production: { count: number; cost: number; rows: { name: string; quantity: number; cost: number }[] };
  expenses: number;
  supplierPayments: number;
  transferIn: number;
  transferOut: number;
  cogs: number;
  netSales: number;
  grossProfit: number;
  cash: { opening: number; closing: number };
  topProducts: { name: string; quantity: number; amount: number }[];
  bySalesman: { name: string; count: number; total: number }[];
}

/** Everything the accountant wants for a period (a day or a month): sales, cash, purchases, production, profit. */
export async function periodReport(businessId: string, range: { gte: Date; lt: Date }): Promise<PosPeriodReport> {
  const inR = { gte: range.gte, lt: range.lt };
  // date-only columns (purchase / production date): the Bangladesh calendar days the range covers
  const dateR = { gte: dateOnly(toDateInput(range.gte)), lt: dateOnly(toDateInput(range.lt)) };
  const [sales, pays, rets, purchases, prods, cashRows, items, opening] = await Promise.all([
    prisma.posSale.findMany({ where: { businessId, createdAt: inR }, select: { subtotal: true, discount: true, vatAmount: true, total: true, dueAmount: true, soldByName: true } }),
    prisma.posPayment.groupBy({ by: ["method"], where: { sale: { businessId, createdAt: inR } }, _sum: { amount: true } }),
    prisma.posReturn.findMany({ where: { businessId, createdAt: inR }, select: { totalAmount: true, refundMethod: true, items: { select: { saleItemId: true, quantity: true } } } }),
    prisma.posPurchase.aggregate({ where: { businessId, date: dateR }, _count: true, _sum: { total: true, paid: true, due: true } }),
    prisma.posProduction.findMany({ where: { businessId, date: dateR }, select: { productName: true, quantity: true, totalCost: true } }),
    prisma.posCashEntry.groupBy({ by: ["type"], where: { businessId, createdAt: inR }, _sum: { amount: true } }),
    prisma.posSaleItem.findMany({ where: { sale: { businessId, createdAt: inR } }, select: { productName: true, quantity: true, lineTotal: true, unitCost: true } }),
    cashBalance(prisma, businessId, range.gte),
  ]);
  const byType = new Map(cashRows.map((r) => [r.type, num(r._sum.amount)]));
  const pay = (m: PosPayMethod) => round2(num(pays.find((p) => p.method === m)?._sum.amount));

  // cost of the goods sold = Σ qty × cost at sale, less the cost of what came back
  const retLineIds = rets.flatMap((r) => r.items.map((i) => i.saleItemId)).filter((x): x is string => !!x);
  const retCosts = retLineIds.length ? await prisma.posSaleItem.findMany({ where: { id: { in: retLineIds } }, select: { id: true, unitCost: true } }) : [];
  const costOf = new Map(retCosts.map((s) => [s.id, num(s.unitCost)]));
  const costOfReturns = rets.reduce((s, r) => s + r.items.reduce((t, i) => t + num(i.quantity) * (costOf.get(i.saleItemId ?? "") ?? 0), 0), 0);
  const cogs = round2(items.reduce((s, i) => s + num(i.quantity) * num(i.unitCost), 0) - costOfReturns);
  const gross = round2(sales.reduce((s, x) => s + num(x.subtotal), 0));
  const total = round2(sales.reduce((s, x) => s + num(x.total), 0));
  const retTotal = round2(rets.reduce((s, r) => s + num(r.totalAmount), 0));
  const netSales = round2(total - retTotal);

  const top = new Map<string, { quantity: number; amount: number }>();
  for (const i of items) {
    const t = top.get(i.productName) ?? { quantity: 0, amount: 0 };
    t.quantity += num(i.quantity);
    t.amount += num(i.lineTotal);
    top.set(i.productName, t);
  }
  const man = new Map<string, { count: number; total: number }>();
  for (const s of sales) {
    const t = man.get(s.soldByName) ?? { count: 0, total: 0 };
    t.count++;
    t.total += num(s.total);
    man.set(s.soldByName, t);
  }
  const prodMap = new Map<string, { quantity: number; cost: number }>();
  for (const p of prods) {
    const t = prodMap.get(p.productName) ?? { quantity: 0, cost: 0 };
    t.quantity += num(p.quantity);
    t.cost += num(p.totalCost);
    prodMap.set(p.productName, t);
  }
  const net = [...byType.values()].reduce((s, v) => s + v, 0);
  return {
    sales: { count: sales.length, gross, discount: round2(sales.reduce((s, x) => s + num(x.discount), 0)), vat: round2(sales.reduce((s, x) => s + num(x.vatAmount), 0)), total, due: round2(sales.reduce((s, x) => s + num(x.dueAmount), 0)) },
    paid: { cash: pay("CASH"), bank: pay("BANK"), mobile: pay("MOBILE"), exchange: pay("EXCHANGE") },
    returns: { count: rets.length, total: retTotal, cash: round2(rets.filter((r) => r.refundMethod === "CASH").reduce((s, r) => s + num(r.totalAmount), 0)) },
    purchases: { count: purchases._count, total: round2(num(purchases._sum.total)), paid: round2(num(purchases._sum.paid)), due: round2(num(purchases._sum.due)) },
    production: { count: prods.length, cost: round2(prods.reduce((s, p) => s + num(p.totalCost), 0)), rows: [...prodMap.entries()].map(([name, v]) => ({ name, quantity: round3(v.quantity), cost: round2(v.cost) })) },
    expenses: round2(-(byType.get("EXPENSE") ?? 0)),
    supplierPayments: round2(-(byType.get("SUPPLIER_PAYMENT") ?? 0)),
    transferIn: round2(byType.get("TRANSFER_IN") ?? 0),
    transferOut: round2(-(byType.get("TRANSFER_OUT") ?? 0)),
    cogs,
    netSales,
    grossProfit: round2(netSales - cogs),
    cash: { opening, closing: round2(opening + net) },
    topProducts: [...top.entries()].map(([name, v]) => ({ name, quantity: round3(v.quantity), amount: round2(v.amount) })).sort((a, b) => b.amount - a.amount).slice(0, 10),
    bySalesman: [...man.entries()].map(([name, v]) => ({ name, count: v.count, total: round2(v.total) })).sort((a, b) => b.total - a.total),
  };
}

/** One row per Bangladesh calendar day of a month that had activity, for the monthly report. */
export async function monthDays(businessId: string, month: string) {
  const r = bdMonthRange(month);
  const dr = { gte: dateOnly(`${month}-01`), lt: dateOnly(toDateInput(r.lt)) };
  const [sales, rets, purchases, prods, cash] = await Promise.all([
    prisma.posSale.findMany({ where: { businessId, createdAt: { gte: r.gte, lt: r.lt } }, select: { createdAt: true, total: true } }),
    prisma.posReturn.findMany({ where: { businessId, createdAt: { gte: r.gte, lt: r.lt } }, select: { createdAt: true, totalAmount: true } }),
    prisma.posPurchase.findMany({ where: { businessId, date: dr }, select: { date: true, total: true } }),
    prisma.posProduction.findMany({ where: { businessId, date: dr }, select: { date: true, totalCost: true } }),
    prisma.posCashEntry.findMany({ where: { businessId, createdAt: { gte: r.gte, lt: r.lt } }, select: { createdAt: true, amount: true, type: true } }),
  ]);
  type Row = { day: string; sales: number; bills: number; returns: number; purchases: number; production: number; expenses: number; cashNet: number };
  const rows = new Map<string, Row>();
  const row = (day: string) => {
    if (!rows.has(day)) rows.set(day, { day, sales: 0, bills: 0, returns: 0, purchases: 0, production: 0, expenses: 0, cashNet: 0 });
    return rows.get(day)!;
  };
  for (const s of sales) { const x = row(bdDay(s.createdAt)); x.sales += num(s.total); x.bills++; }
  for (const s of rets) row(bdDay(s.createdAt)).returns += num(s.totalAmount);
  for (const p of purchases) row(p.date.toISOString().slice(0, 10)).purchases += num(p.total);
  for (const p of prods) row(p.date.toISOString().slice(0, 10)).production += num(p.totalCost);
  for (const c of cash) { const x = row(bdDay(c.createdAt)); x.cashNet += num(c.amount); if (c.type === "EXPENSE") x.expenses += -num(c.amount); }
  return [...rows.values()].sort((a, b) => (a.day < b.day ? -1 : 1)).map((x) => ({ ...x, sales: round2(x.sales), returns: round2(x.returns), purchases: round2(x.purchases), production: round2(x.production), expenses: round2(x.expenses), cashNet: round2(x.cashNet) }));
}

// ── roles ───────────────────────────────────────────────────────────────────────────────────
export const POS_ROLES = [
  { name: "সুপারশপ হিসাবরক্ষক", description: "POS-এর পণ্য, সরবরাহকারী, ক্রয়, উৎপাদন, স্টক, ক্যাশ বুক, মূল ক্যাশ থেকে নেওয়া/ফেরত ও সব রিপোর্ট; কাউন্টারেও বিক্রি করতে পারেন", permissions: ["pos:manage", "pos:sell", "pos:reports"] },
  { name: "সুপারশপ সেলসম্যান", description: "শুধু POS কাউন্টার — বিক্রয়, রিটার্ন, নিজের শিফট; ক্রয়, ক্যাশ বুক বা রিপোর্ট নয়", permissions: ["pos:sell"] },
];

/** Creates the two POS roles when missing; returns the names it created. */
export async function ensurePosRoles(businessId: string) {
  const made: string[] = [];
  for (const r of POS_ROLES) {
    if (await prisma.role.findFirst({ where: { businessId, name: r.name }, select: { id: true } })) continue;
    await prisma.role.create({ data: { businessId, name: r.name, description: r.description, permissions: r.permissions } });
    made.push(r.name);
  }
  return made;
}
