"use server";

// Dashboard side of the online store. Orders hold customers' names and addresses, so roles limited to
// assigned parties do not get in.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { normalizeBdMobile } from "@/lib/mobile";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/store";
import { assertPermission } from "../auth";
import { audit } from "../audit";
import { formToObject, guard, toResult, UserError, type ActionState } from "../action-utils";
import { assertPartiesAllowed, isRestricted } from "../party-scope";
import { businessToday } from "../services/notifications";
import { convertOrderToSale, saveListing, setOrderStatus } from "../services/online-store";

async function storeContext(permission: "sales:view" | "sales:create" | "business:manage" | "inventory:manage") {
  const ctx = await assertPermission(permission);
  if (isRestricted(ctx)) throw new UserError("নির্দিষ্ট পার্টিতে সীমিত ব্যবহারকারী অনলাইন অর্ডার দেখতে পারেন না");
  return ctx;
}

const refresh = () => revalidatePath("/", "layout"); // the menu badge lives in the layout

export async function setOrderStatusAction(id: string, status: OrderStatus, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await storeContext("sales:create");
    const order = await setOrderStatus(ctx.business.id, id, status);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: "OnlineOrder", entityId: id, details: { orderNo: order.orderNo, status: ORDER_STATUS_LABELS[status] } });
  });
  if (!r.ok) return toResult(r);
  refresh();
  return { ok: true, message: "অর্ডারের অবস্থা বদলেছে" };
}

export async function convertOrderAction(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await storeContext("sales:create");
    const accountId = String(fd.get("accountId") ?? "");
    if (!accountId) throw new UserError("টাকা যে হিসাবে জমা হলো সেটি বাছাই করুন");
    await assertPartiesAllowed(ctx, [accountId]);
    // "qty:<order item id>" = the stock a line ordered in a store unit takes
    const baseQuantities = Object.fromEntries([...fd.entries()].filter(([k]) => k.startsWith("qty:")).map(([k, v]) => [k.slice(4), Number(String(v).trim())]));
    const { voucher, orderNo } = await convertOrderToSale(ctx.svc, id, accountId, await businessToday(), baseQuantities);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "Voucher", entityId: voucher.id, details: { type: "SALES", voucherNo: voucher.voucherNo, amount: Number(voucher.amount), onlineOrder: orderNo } });
    return voucher.voucherNo;
  });
  if (!r.ok) return toResult(r);
  refresh();
  return { ok: true, message: `বিক্রয় ভাউচার ${r.data} তৈরি হয়েছে` };
}

export async function markInquiryReadAction(id: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await storeContext("sales:view");
    await prisma.storeInquiry.updateMany({ where: { id, businessId: ctx.business.id }, data: { isRead: true } });
  });
  if (!r.ok) return toResult(r);
  refresh();
  return { ok: true };
}

/** Quick edit of a product's online rate and quantity (also used to add a product to the store). */
export async function saveListingAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await storeContext("inventory:manage");
    const f = formToObject(fd);
    const amount = (v: string | undefined, label: string) => {
      const n = Number(v?.trim() || 0);
      if (!Number.isFinite(n) || n < 0 || n > 999_999_999) throw new UserError(`${label} সঠিক নয়`);
      return n;
    };
    const productId = f.productId ?? "";
    if (!productId) throw new UserError("পণ্য বাছাই করুন");
    const data = {
      isPublic: f.isPublic === "on",
      publicPrice: f.publicPrice?.trim() ? amount(f.publicPrice, "পাবলিক রেট") : null,
      // written only when changed, so an old page does not undo orders taken meanwhile
      ...(f.publicStock !== f.publicStockWas ? { publicStock: amount(f.publicStock, "পাবলিক স্টক") } : {}),
      ...(f.publicUnitChoice !== undefined ? { publicUnit: unitFrom(f.publicUnitChoice, f.publicUnitCustom) } : {}),
    };
    await saveListing(ctx.business.id, productId, data);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: "Product", entityId: productId, details: { onlineListing: data } });
  });
  if (!r.ok) return toResult(r);
  refresh();
  return { ok: true, message: "স্টোরের রেট ও স্টক সংরক্ষণ হয়েছে" };
}

/** "" = the product's own unit; "__custom" = the typed text. */
function unitFrom(choice: string, custom: string | undefined) {
  if (choice !== "__custom") return choice.trim().slice(0, 40) || null;
  const typed = custom?.trim() ?? "";
  if (!typed) throw new UserError("পাবলিক এককটি লিখুন");
  if (typed.length > 40) throw new UserError("পাবলিক একক সর্বোচ্চ ৪০ অক্ষর");
  return typed;
}

const optionalMobile = (v: string | undefined, label: string) => {
  if (!v?.trim()) return null;
  const m = normalizeBdMobile(v);
  if (!m) throw new UserError(`${label}: সঠিক মোবাইল নম্বর দিন`);
  return m;
};

/** Contact numbers: the business's managers. Switching the public store on or off: the platform owner only. */
export async function saveStoreSettingAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await guard(async () => {
    const ctx = await storeContext("business:manage");
    const f = formToObject(fd);
    const businessId = ctx.business.id;
    const data: { storeName: string | null; phone: string | null; whatsapp: string | null; bkashNumber: string | null; nagadNumber: string | null; intro: string | null; enabled?: boolean } = {
      storeName: f.storeName?.trim().slice(0, 100) || null,
      phone: f.phone?.trim().slice(0, 20) || null,
      whatsapp: optionalMobile(f.whatsapp, "WhatsApp"),
      bkashNumber: optionalMobile(f.bkashNumber, "বিকাশ"),
      nagadNumber: optionalMobile(f.nagadNumber, "নগদ"),
      intro: f.intro?.trim().slice(0, 500) || null,
    };
    if (ctx.user.isSuperAdmin) {
      data.enabled = f.enabled === "on";
      if (data.enabled) {
        // /shop sells for one business at a time
        const other = await prisma.storeSetting.findFirst({ where: { enabled: true, NOT: { businessId } }, select: { business: { select: { name: true } } } });
        if (other) throw new UserError(`"${other.business.name}" এর স্টোর চালু আছে — আগে সেটি বন্ধ করুন`);
      }
    }
    await prisma.storeSetting.upsert({ where: { businessId }, create: { businessId, ...data }, update: data });
    await audit({ businessId, userId: ctx.user.id, action: "UPDATE", entity: "StoreSetting", entityId: businessId, details: { enabled: data.enabled ?? "unchanged" } });
  });
  if (!r.ok) return toResult(r);
  refresh();
  return { ok: true, message: "স্টোর সেটিংস সংরক্ষণ হয়েছে" };
}
