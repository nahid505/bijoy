"use server";

// সুপারশপ POS actions. Three permissions: pos:sell (counter: bills, returns, own shift), pos:manage (products, suppliers,
// purchases, production, stock, cash box, transfers to the main cash) and pos:reports (daily / monthly reports).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { assertPermission, getContext } from "../auth";
import { audit } from "../audit";
import { formToObject, guard, toResult, UserError, type ActionState } from "../action-utils";
import {
  adjustPosStock, closeShift, createPosProduction, createPosPurchase, createPosReturn, createPosSale, ensurePosRoles, isDay, openShift, payPosSupplier,
  recordPosExpense, savePosProduct, savePosSupplier, transferPosCash,
} from "../services/pos";

const money = z.coerce.number().finite();
const flag = (v: unknown) => v === "on" || v === "true" || v === "1";
export type PosResult<T = undefined> = { ok: true; data: T } | { ok: false; message: string };

const saleSchema = z.object({
  lines: z.array(z.object({ productId: z.string().min(1), quantity: money.positive(), pack: z.boolean().default(false), discount: money.min(0).default(0) })).min(1, "কার্টে কোনো পণ্য নেই").max(300),
  priceMode: z.enum(["retail", "wholesale"]).default("retail"),
  discount: money.min(0).default(0),
  vatPercent: money.min(0).max(100).default(0),
  payments: z.array(z.object({ method: z.enum(["CASH", "BANK", "MOBILE", "EXCHANGE"]), amount: money.min(0), reference: z.string().max(60).optional() })).max(8).default([]),
  cashTendered: money.min(0).default(0),
  customerName: z.string().max(120).optional(),
  customerPhone: z.string().max(30).optional(),
  note: z.string().max(300).optional(),
});
export type PosSalePayload = z.input<typeof saleSchema>;

/** Called straight from the counter screen; resolves to the new bill id (the screen then opens its receipt). */
export async function savePosSaleAction(payload: PosSalePayload): Promise<PosResult<{ id: string; billNo: string }>> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:sell");
    const input = saleSchema.parse(payload);
    const sale = await createPosSale({ ...ctx.svc, userName: ctx.user.name, allowExpiredSale: ctx.business.allowExpiredSale }, input);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "PosSale", entityId: sale.id, details: { billNo: sale.billNo, total: Number(sale.total) } });
    return { id: sale.id, billNo: sale.billNo };
  });
  if (!r.ok) return { ok: false, message: r.message };
  revalidatePath("/pos", "layout");
  return { ok: true, data: r.data };
}

const returnSchema = z.object({
  saleId: z.string().min(1),
  kind: z.enum(["RETURN", "EXCHANGE"]),
  refundMethod: z.enum(["CASH", "BANK", "MOBILE"]).default("CASH"),
  lines: z.array(z.object({ saleItemId: z.string().min(1), quantity: money.min(0) })).min(1),
  reason: z.string().max(300).optional(),
});
export type PosReturnPayload = z.input<typeof returnSchema>;

export async function savePosReturnAction(payload: PosReturnPayload): Promise<PosResult<{ id: string; returnNo: string; kind: "RETURN" | "EXCHANGE"; amount: number }>> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:sell");
    const input = returnSchema.parse(payload);
    const { ret } = await createPosReturn({ ...ctx.svc, userName: ctx.user.name }, input);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "PosReturn", entityId: ret.id, details: { returnNo: ret.returnNo, kind: ret.kind, amount: Number(ret.totalAmount) } });
    return { id: ret.id, returnNo: ret.returnNo, kind: ret.kind, amount: Number(ret.totalAmount) };
  });
  if (!r.ok) return { ok: false, message: r.message };
  revalidatePath("/pos", "layout");
  return { ok: true, data: r.data };
}

export async function openPosShiftAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:sell");
    const o = z.object({ openingCash: money.min(0).default(0), note: z.string().max(200).optional() }).parse(formToObject(fd));
    const s = await openShift({ ...ctx.svc, userName: ctx.user.name }, o.openingCash, o.note);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "PosShift", entityId: s.id, details: { shiftNo: s.shiftNo, openingCash: o.openingCash } });
    return s;
  });
  if (!r.ok) return toResult(r);
  revalidatePath("/pos", "layout");
  return { ok: true, message: `শিফট ${r.data.shiftNo} চালু হয়েছে` };
}

export async function closePosShiftAction(shiftId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:sell");
    const o = z.object({ countedCash: money.min(0), note: z.string().max(200).optional() }).parse(formToObject(fd));
    const s = await closeShift(ctx.svc, shiftId, o.countedCash, o.note);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: "PosShift", entityId: s.id, details: { shiftNo: s.shiftNo, countedCash: o.countedCash, expectedCash: Number(s.expectedCash) } });
    return s;
  });
  if (!r.ok) return toResult(r);
  revalidatePath("/pos", "layout");
  return { ok: true, message: `শিফট ${r.data.shiftNo} বন্ধ হয়েছে` };
}

// ── products ────────────────────────────────────────────────────────────────────────────────
const productSchema = z.object({
  name: z.string().min(1, "নাম দিন").max(160),
  code: z.string().max(60).optional(),
  barcode: z.string().max(60).optional(),
  category: z.string().max(80).optional(),
  kind: z.enum(["PURCHASED", "PRODUCED", "RAW"]).default("PURCHASED"),
  unit: z.string().max(20).default("পিস"),
  packSize: money.positive("প্যাক সাইজ দিন").default(1),
  costPrice: money.min(0).default(0),
  salePrice: money.min(0).default(0),
  wholesalePrice: money.min(0).default(0),
  minStock: money.min(0).default(0),
  openingStock: money.min(0).default(0),
});

export async function savePosProductAction(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:manage");
    const raw = formToObject(fd);
    const o = productSchema.parse(raw);
    const p = await savePosProduct({ ...ctx.svc, userName: ctx.user.name }, id, { ...o, trackBatch: flag(raw.trackBatch), isActive: id ? flag(raw.isActive) : true });
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: id ? "UPDATE" : "CREATE", entity: "PosProduct", entityId: p.id, details: { name: p.name } });
    return p;
  });
  if (!r.ok) return toResult(r);
  revalidatePath("/pos", "layout");
  return { ok: true, message: id ? "পণ্য হালনাগাদ হয়েছে" : `${r.data.name} যোগ হয়েছে` };
}

/** Gives a POS product without a barcode an internal one. */
export async function generatePosBarcodeAction(productId: string): Promise<PosResult<{ barcode: string }>> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:manage");
    const p = await prisma.posProduct.findFirst({ where: { id: productId, businessId: ctx.business.id }, select: { id: true, barcode: true } });
    if (!p) throw new UserError("পণ্য পাওয়া যায়নি");
    if (p.barcode) return { barcode: p.barcode };
    for (let i = 0; i < 8; i++) {
      const code = internalBarcode();
      const clash = await prisma.posProduct.findFirst({ where: { businessId: ctx.business.id, barcode: code }, select: { id: true } });
      if (clash) continue;
      await prisma.posProduct.update({ where: { id: p.id }, data: { barcode: code } });
      return { barcode: code };
    }
    throw new UserError("বারকোড তৈরি করা যায়নি, আবার চেষ্টা করুন");
  });
  if (!r.ok) return { ok: false, message: r.message };
  revalidatePath("/pos", "layout");
  return { ok: true, data: r.data };
}

/** 12 digits: "20" + 10 random digits — in the in-store range, so it does not clash with manufacturer EANs. */
function internalBarcode() {
  let s = "20";
  for (let i = 0; i < 10; i++) s += Math.floor(Math.random() * 10);
  return s;
}

export async function adjustPosStockAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:manage");
    const o = z.object({ productId: z.string().min(1, "পণ্য নির্বাচন করুন"), delta: money, batchId: z.string().optional(), note: z.string().min(1, "কারণ লিখুন").max(200) }).parse(formToObject(fd));
    await adjustPosStock({ ...ctx.svc, userName: ctx.user.name }, { productId: o.productId, delta: o.delta, batchId: o.batchId || null, note: o.note });
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: "PosStockMovement", entityId: o.productId, details: { adjust: o.delta, note: o.note } });
  });
  if (!r.ok) return toResult(r);
  revalidatePath("/pos", "layout");
  return { ok: true, message: "POS স্টক সমন্বয় হয়েছে" };
}

// ── suppliers ───────────────────────────────────────────────────────────────────────────────
export async function savePosSupplierAction(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:manage");
    const raw = formToObject(fd);
    const o = z.object({ name: z.string().min(1, "নাম দিন").max(160), phone: z.string().max(30).optional(), address: z.string().max(200).optional(), openingDue: money.min(0).default(0) }).parse(raw);
    const s = await savePosSupplier({ ...ctx.svc, userName: ctx.user.name }, id, { ...o, isActive: id ? flag(raw.isActive) : true });
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: id ? "UPDATE" : "CREATE", entity: "PosSupplier", entityId: s.id, details: { name: s.name } });
    return s;
  });
  if (!r.ok) return toResult(r);
  revalidatePath("/pos", "layout");
  return { ok: true, message: id ? "সরবরাহকারী হালনাগাদ হয়েছে" : `${r.data.name} যোগ হয়েছে` };
}

export async function payPosSupplierAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:manage");
    const o = z.object({ supplierId: z.string().min(1, "সরবরাহকারী নির্বাচন করুন"), amount: money.positive("পরিমাণ দিন"), note: z.string().max(200).optional() }).parse(formToObject(fd));
    const e = await payPosSupplier({ ...ctx.svc, userName: ctx.user.name }, o);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "PosCashEntry", entityId: e.id, details: { supplierPayment: o.amount, supplierId: o.supplierId } });
  });
  if (!r.ok) return toResult(r);
  revalidatePath("/pos", "layout");
  return { ok: true, message: "পরিশোধ হয়েছে" };
}

// ── purchases and production (called from client forms) ─────────────────────────────────────
const purchaseSchema = z.object({
  day: z.string().refine(isDay, "তারিখ সঠিক নয়"),
  supplierId: z.string().optional().nullable(),
  invoiceNo: z.string().max(60).optional(),
  lines: z.array(z.object({ productId: z.string().min(1), quantity: money.positive(), pack: z.boolean().default(false), unitCost: money.min(0), batchNo: z.string().max(60).optional(), expiryDay: z.string().optional() })).min(1, "কমপক্ষে একটি পণ্য যোগ করুন").max(200),
  discount: money.min(0).default(0),
  paid: money.min(0).default(0),
  note: z.string().max(300).optional(),
});
export type PosPurchasePayload = z.input<typeof purchaseSchema>;

export async function savePosPurchaseAction(payload: PosPurchasePayload): Promise<PosResult<{ id: string; purchaseNo: string }>> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:manage");
    const input = purchaseSchema.parse(payload);
    const p = await createPosPurchase({ ...ctx.svc, userName: ctx.user.name }, { ...input, supplierId: input.supplierId || null });
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "PosPurchase", entityId: p.id, details: { purchaseNo: p.purchaseNo, total: Number(p.total) } });
    return { id: p.id, purchaseNo: p.purchaseNo };
  });
  if (!r.ok) return { ok: false, message: r.message };
  revalidatePath("/pos", "layout");
  return { ok: true, data: r.data };
}

const productionSchema = z.object({
  day: z.string().refine(isDay, "তারিখ সঠিক নয়"),
  productId: z.string().min(1, "উৎপাদিত পণ্য নির্বাচন করুন"),
  quantity: money.positive("উৎপাদনের পরিমাণ দিন"),
  inputs: z.array(z.object({ productId: z.string().min(1), quantity: money.positive() })).min(1, "কমপক্ষে একটি কাঁচামাল দিন").max(60),
  otherCost: money.min(0).default(0),
  batchNo: z.string().max(60).optional(),
  expiryDay: z.string().optional(),
  note: z.string().max(300).optional(),
  saveRecipe: z.boolean().default(false),
});
export type PosProductionPayload = z.input<typeof productionSchema>;

export async function savePosProductionAction(payload: PosProductionPayload): Promise<PosResult<{ id: string; productionNo: string }>> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:manage");
    const input = productionSchema.parse(payload);
    const p = await createPosProduction({ ...ctx.svc, userName: ctx.user.name }, input);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "PosProduction", entityId: p.id, details: { productionNo: p.productionNo, quantity: Number(p.quantity), cost: Number(p.totalCost) } });
    return { id: p.id, productionNo: p.productionNo };
  });
  if (!r.ok) return { ok: false, message: r.message };
  revalidatePath("/pos", "layout");
  return { ok: true, data: r.data };
}

// ── cash box ────────────────────────────────────────────────────────────────────────────────
export async function transferPosCashAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:manage");
    const o = z
      .object({ direction: z.enum(["IN", "OUT"]), amount: money.positive("পরিমাণ দিন"), accountId: z.string().min(1, "মূল নগদ/ব্যাংক হিসাব নির্বাচন করুন"), day: z.string().refine(isDay, "তারিখ সঠিক নয়"), note: z.string().max(200).optional() })
      .parse(formToObject(fd));
    const v = await transferPosCash({ ...ctx.svc, userName: ctx.user.name }, o);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "Voucher", entityId: v.id, details: { posTransfer: o.direction, amount: o.amount, voucherNo: v.voucherNo } });
    return v;
  });
  if (!r.ok) return toResult(r);
  revalidatePath("/", "layout");
  return { ok: true, message: `মূল হিসাবে ভাউচার ${r.data.voucherNo} হয়েছে` };
}

export async function recordPosExpenseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await assertPermission("pos:manage");
    const o = z.object({ head: z.string().min(1, "খাত লিখুন").max(80), amount: money.positive("পরিমাণ দিন"), note: z.string().max(200).optional() }).parse(formToObject(fd));
    const e = await recordPosExpense({ ...ctx.svc, userName: ctx.user.name }, o);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "PosCashEntry", entityId: e.id, details: { expense: o.amount, head: o.head } });
  });
  if (!r.ok) return toResult(r);
  revalidatePath("/pos", "layout");
  return { ok: true, message: "খরচ লেখা হয়েছে" };
}

// ── roles (owner only) ──────────────────────────────────────────────────────────────────────
export async function createPosRolesAction(_prev: ActionState, _fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await getContext();
    if (!ctx?.isOwner) throw new UserError("শুধু ব্যবসার মালিক ভূমিকা তৈরি করতে পারেন");
    return ensurePosRoles(ctx.business.id);
  });
  if (!r.ok) return toResult(r);
  revalidatePath("/pos", "layout");
  return { ok: true, message: r.data.length ? `তৈরি হয়েছে: ${r.data.join(", ")}` : "দুটি ভূমিকাই আগে থেকে আছে" };
}
