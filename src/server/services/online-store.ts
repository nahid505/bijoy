import "server-only";
// Online store: what the public /shop page may see, order taking, and the dashboard side.
// Everything a visitor gets is built field by field here — never a Product row — so cost prices,
// stock figures and other books data cannot leak through a new column.
import { randomInt } from "node:crypto";
import { z } from "zod";
import { prisma, num } from "@/lib/db";
import { computeTotals, lineAmount, round3 } from "@/lib/calc";
import { normalizeBdMobile } from "@/lib/mobile";
import { normalizeNumericInput } from "@/lib/digits";
import { UserError } from "@/lib/errors";
import { DEFAULT_STORE_NAME, MAX_CART_LINES, MAX_QUANTITY, NEXT_STATUSES, PAY_METHODS, PAY_METHOD_LABELS, unitsPerPublicUnit, type OrderStatus } from "@/lib/store";
import type { Ctx } from "./accounting";
import { tradeVoucherTx, TX_OPTIONS } from "./voucher";
import { reserveAttempt } from "./login-guard";

/** The one business whose store is on, or null. */
export async function getPublicStore() {
  const s = await prisma.storeSetting.findFirst({
    where: { enabled: true, business: { isActive: true } },
    include: { business: { select: { id: true, name: true, address: true, mobile: true, logo: true, currencySymbol: true } } },
  });
  if (!s) return null;
  return {
    businessId: s.businessId,
    name: s.storeName?.trim() || s.business.name.trim() || DEFAULT_STORE_NAME,
    address: s.business.address,
    logo: s.business.logo,
    currency: s.business.currencySymbol,
    phone: s.phone || s.business.mobile || null,
    whatsapp: s.whatsapp || null,
    bkashNumber: s.bkashNumber,
    nagadNumber: s.nagadNumber,
    intro: s.intro,
  };
}
export type PublicStore = NonNullable<Awaited<ReturnType<typeof getPublicStore>>>;

const publicWhere = (businessId: string) => ({ businessId, isPublic: true, isActive: true, isDepotProduct: false });

export async function publicProducts(businessId: string) {
  const rows = await prisma.product.findMany({
    where: publicWhere(businessId),
    orderBy: { name: "asc" },
    take: 500,
    select: { id: true, name: true, publicPrice: true, publicStock: true, publicUnit: true, category: { select: { name: true } }, unit: { select: { name: true } }, image: { select: { updatedAt: true } } },
  });
  return rows
    .map((p) => ({
      id: p.id,
      name: p.name,
      price: num(p.publicPrice ?? 0),
      unit: p.publicUnit || p.unit.name,
      category: p.category?.name ?? null,
      stock: Math.max(0, num(p.publicStock ?? 0)),
      image: p.image ? `/api/shop/image/${p.id}?v=${p.image.updatedAt.getTime()}` : null,
    }))
    .filter((p) => p.price > 0);
}
export type PublicProduct = Awaited<ReturnType<typeof publicProducts>>[number];

/** The picture of a product that is really on sale in the store (otherwise null). */
export async function publicImage(productId: string) {
  const store = await getPublicStore();
  if (!store) return null;
  const p = await prisma.product.findFirst({ where: { ...publicWhere(store.businessId), id: productId }, select: { image: { select: { data: true } } } });
  return p?.image?.data ?? null;
}

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** The type is read from the file's first bytes, never from its name or the browser's claim. */
function imageType(b: Buffer) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

async function ownProduct(businessId: string, productId: string) {
  const p = await prisma.product.findFirst({ where: { id: productId, businessId, isDepotProduct: false }, select: { id: true } });
  if (!p) throw new UserError("পণ্য পাওয়া যায়নি");
}

/** A product's picture for the dashboard, whether or not it is on /shop. */
export async function productImageData(businessId: string, productId: string) {
  const p = await prisma.product.findFirst({ where: { id: productId, businessId }, select: { image: { select: { data: true } } } });
  return p?.image?.data ?? null;
}

/** Returns the picture's version, used to get past the browser's cache. */
export async function saveProductImage(businessId: string, productId: string, bytes: Buffer) {
  if (bytes.length > MAX_IMAGE_BYTES) throw new UserError("ছবি সর্বোচ্চ ৩ MB");
  const type = imageType(bytes);
  if (!type) throw new UserError("শুধু JPG, PNG বা WEBP ছবি দিন");
  await ownProduct(businessId, productId);
  const data = `data:${type};base64,${bytes.toString("base64")}`;
  const saved = await prisma.productImage.upsert({ where: { productId }, create: { productId, data }, update: { data }, select: { updatedAt: true } });
  return saved.updatedAt.getTime();
}

export async function removeProductImage(businessId: string, productId: string) {
  await ownProduct(businessId, productId);
  await prisma.productImage.deleteMany({ where: { productId } });
}

const text = (label: string, max: number, min = 1) => z.string({ required_error: `${label} দিন` }).trim().min(min, `${label} দিন`).max(max, `${label} খুব বড়`);
const phone = z.string().max(30).transform((v, c) => {
  const m = normalizeBdMobile(v);
  if (!m) c.addIssue({ code: "custom", message: "সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)" });
  return m ?? "";
});

export const orderSchema = z.object({
  name: text("আপনার নাম", 100, 2),
  phone,
  address: text("ঠিকানা", 400, 5),
  note: z.string().trim().max(400).optional(),
  paymentMethod: z.enum(PAY_METHODS),
  items: z
    .array(z.object({ productId: z.string().min(1).max(40), quantity: z.coerce.number().positive().max(MAX_QUANTITY) }))
    .min(1, "কার্টে কোনো পণ্য নেই")
    .max(MAX_CART_LINES),
});
export const inquirySchema = z.object({ name: text("আপনার নাম", 100, 2), phone, message: text("বার্তা", 1000, 3) });

/** Public forms: a few per mobile number and per address, and a ceiling for the whole store. */
async function throttle(kind: "order" | "msg", businessId: string, mobile: string, ip: string | null) {
  const hour = 60 * 60_000;
  const keys: [string, number][] = [[`shop-${kind}:${mobile}`, 5], [`shop-${kind}:all:${businessId}`, 200]];
  if (ip) keys.push([`shop-${kind}:ip:${ip}`, 20]);
  for (const [key, max] of keys) {
    if (await reserveAttempt(prisma, key, { max, windowMs: hour, lockMs: hour }, new Date())) {
      throw new UserError("অল্প সময়ে অনেক বার পাঠানো হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন, অথবা ফোন করুন");
    }
  }
}

const shortMessage = (name: string, left: number, unit: string) =>
  left > 0 ? `"${name}" অনলাইনে সর্বোচ্চ ${left} ${unit} অর্ডার করা যাবে` : `"${name}" এর স্টক শেষ`;

const orderNoNow = () => {
  const d = new Date(Date.now() + 6 * 60 * 60_000).toISOString().slice(2, 10).replace(/-/g, ""); // Dhaka date
  return `WEB-${d}-${randomInt(1000, 10_000)}`;
};

export async function placeOrder(raw: unknown, ip: string | null) {
  const input = orderSchema.parse(raw);
  const store = await getPublicStore();
  if (!store) throw new UserError("অনলাইন স্টোর এখন বন্ধ আছে");
  await throttle("order", store.businessId, input.phone, ip);

  const wanted = new Map<string, number>();
  for (const i of input.items) wanted.set(i.productId, round3((wanted.get(i.productId) ?? 0) + Number(normalizeNumericInput(String(i.quantity)))));
  const products = await prisma.product.findMany({
    where: { ...publicWhere(store.businessId), id: { in: [...wanted.keys()] } },
    select: { id: true, name: true, publicPrice: true, publicStock: true, publicUnit: true, unit: { select: { name: true } } },
  });
  if (products.length !== wanted.size) throw new UserError("কার্টের একটি পণ্য আর পাওয়া যাচ্ছে না — পাতাটি রিলোড করুন");
  // prices come from the database, never from the browser
  const items = products.map((p) => {
    const quantity = wanted.get(p.id)!;
    const price = num(p.publicPrice ?? 0);
    if (price <= 0) throw new UserError(`"${p.name}" এর দাম ঠিক করা নেই`);
    const left = Math.max(0, num(p.publicStock ?? 0));
    const unit = p.publicUnit || p.unit.name;
    if (quantity > left) throw new UserError(shortMessage(p.name, left, unit));
    return { productId: p.id, productName: p.name, unitName: unit, quantity, price, amount: lineAmount({ quantity, unitPrice: price, discount: 0 }) };
  });
  const total = computeTotals(items.map((i) => ({ quantity: i.quantity, unitPrice: i.price, discount: 0 })), 0, 0).total;

  for (let attempt = 0; ; attempt++) {
    try {
      const order = await prisma.$transaction(async (tx) => {
        // reserve the online quantity: the condition and the decrement are one statement, so two shoppers
        // cannot both take the last piece; one short line rolls the whole order back
        for (const i of [...items].sort((a, b) => a.productId.localeCompare(b.productId))) {
          const taken = await tx.product.updateMany({
            where: { ...publicWhere(store.businessId), id: i.productId, publicStock: { gte: i.quantity } },
            data: { publicStock: { decrement: i.quantity } },
          });
          if (!taken.count) throw new UserError(`"${i.productName}" এইমাত্র শেষ হয়ে গেছে বা কমে গেছে — পাতাটি রিলোড করুন`);
        }
        return tx.onlineOrder.create({
          data: {
            businessId: store.businessId, orderNo: orderNoNow(), customerName: input.name, customerPhone: input.phone, customerAddress: input.address,
            note: input.note || null, paymentMethod: input.paymentMethod, totalAmount: total, items: { create: items },
          },
          select: { orderNo: true },
        });
      }, TX_OPTIONS);
      return { orderNo: order.orderNo, total };
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002" || attempt >= 4) throw e; // order number taken: draw again
    }
  }
}

export async function sendInquiry(raw: unknown, ip: string | null) {
  const input = inquirySchema.parse(raw);
  const store = await getPublicStore();
  if (!store) throw new UserError("অনলাইন স্টোর এখন বন্ধ আছে");
  await throttle("msg", store.businessId, input.phone, ip);
  await prisma.storeInquiry.create({ data: { businessId: store.businessId, name: input.name, phone: input.phone, message: input.message } });
}

// ───────────────────────── dashboard ─────────────────────────

/** Menu badge: new orders + unread messages. */
export async function newStoreCount(businessId: string) {
  const [orders, messages] = await Promise.all([
    prisma.onlineOrder.count({ where: { businessId, status: "PENDING" } }),
    prisma.storeInquiry.count({ where: { businessId, isRead: false } }),
  ]);
  return orders + messages;
}

/** The sales voucher of an order, if it still exists (it may have been deleted since). */
export async function orderVoucher(businessId: string, voucherId: string | null) {
  if (!voucherId) return null;
  return prisma.voucher.findFirst({ where: { id: voucherId, businessId }, select: { id: true, voucherNo: true } });
}

export async function setOrderStatus(businessId: string, id: string, status: OrderStatus) {
  const order = await prisma.onlineOrder.findFirst({ where: { id, businessId }, include: { items: true } });
  if (!order) throw new UserError("অর্ডার পাওয়া যায়নি");
  if (!NEXT_STATUSES[order.status].includes(status)) throw new UserError("এই অবস্থা থেকে এভাবে বদলানো যায় না");
  if (status === "CANCELLED" && (await orderVoucher(businessId, order.voucherId))) throw new UserError("এই অর্ডারের বিক্রয় ভাউচার আছে — আগে ভাউচারটি মুছুন");
  await prisma.$transaction(async (tx) => {
    // only the call that really moves the order returns the quantity, so it is returned once
    const r = await tx.onlineOrder.updateMany({ where: { id, businessId, status: order.status }, data: { status } });
    if (!r.count) throw new UserError("অর্ডারটি এইমাত্র বদলেছে — পাতাটি রিলোড করুন");
    if (status === "CANCELLED") {
      for (const i of order.items) await tx.product.updateMany({ where: { id: i.productId, businessId }, data: { publicStock: { increment: i.quantity } } });
    }
  }, TX_OPTIONS);
  return order;
}

/** The online rate / quantity of one product. A field left out stays as it is. */
export async function saveListing(businessId: string, productId: string, data: { isPublic: boolean; publicPrice: number | null; publicStock?: number; publicUnit?: string | null }) {
  if (data.isPublic && !(data.publicPrice && data.publicPrice > 0)) throw new UserError("পাবলিক পেজে দেখাতে পাবলিক রেট দিন");
  const r = await prisma.product.updateMany({ where: { id: productId, businessId, isDepotProduct: false }, data });
  if (!r.count) throw new UserError("পণ্য পাওয়া যায়নি");
}

/** One click: the order becomes a paid sales voucher (stock out + money into the chosen cash / bank account). */
/**
 * `baseQuantities` (by order item id) says how much stock a line takes when it was ordered in a store unit such
 * as "৫০ কেজি বস্তা"; where the unit names already tell, it may be left out.
 */
export async function convertOrderToSale(ctx: Ctx, id: string, accountId: string, date: Date, baseQuantities: Record<string, number> = {}) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.onlineOrder.findFirst({ where: { id, businessId: ctx.businessId }, include: { items: true } });
    if (!order) throw new UserError("অর্ডার পাওয়া যায়নি");
    if (order.status === "CANCELLED") throw new UserError("বাতিল অর্ডার বিক্রয় করা যায় না");
    if (order.voucherId && (await tx.voucher.count({ where: { id: order.voucherId, businessId: ctx.businessId } }))) {
      throw new UserError("এই অর্ডার আগেই বিক্রয়ে রূপান্তর হয়েছে");
    }
    // claim the order first, so two clicks cannot sell it twice (the loser's update matches nothing)
    const claim = await tx.onlineOrder.updateMany({ where: { id, businessId: ctx.businessId, voucherId: order.voucherId }, data: { voucherId: `pending:${id}` } });
    if (!claim.count) throw new UserError("অর্ডারটি এইমাত্র বদলেছে — পাতাটি রিলোড করুন");

    const bases = await tx.product.findMany({ where: { businessId: ctx.businessId, id: { in: order.items.map((i) => i.productId) } }, select: { id: true, unit: { select: { name: true } } } });
    const items = order.items.map((i) => {
      const base = bases.find((p) => p.id === i.productId)?.unit.name ?? i.unitName;
      const per = unitsPerPublicUnit(i.unitName, base);
      const quantity = baseQuantities[i.id] ?? (per === null ? NaN : Math.round(num(i.quantity) * per * 1000) / 1000);
      if (!(quantity > 0)) throw new UserError(`"${i.productName}": ${num(i.quantity)} ${i.unitName} = কত ${base}, তা লিখুন`);
      // the sale is in the base unit; the line must still come to exactly what the customer was quoted, so the
      // rate is rounded up to paisa and the few paisa over go into the line discount
      const amount = num(i.amount);
      const same = quantity === num(i.quantity);
      const rate = same ? num(i.price) : Math.ceil((amount / quantity) * 100 - 1e-6) / 100;
      const discount = same ? 0 : Math.max(0, Math.round((Math.round(quantity * rate * 100) / 100 - amount) * 100) / 100);
      return { productId: i.productId, unitId: null, quantity, freeQuantity: 0, rate, discount, batchNo: null, expiryDate: null, mfgDate: null };
    });
    const total = computeTotals(items.map((i) => ({ quantity: i.quantity, unitPrice: i.rate, discount: i.discount })), 0, 0).total;
    const voucher = await tradeVoucherTx(tx, ctx, "SALES", {
      date,
      reference: order.orderNo,
      narration: `অনলাইন অর্ডার ${order.orderNo} — ${order.customerName}, ${order.customerPhone}, ${order.customerAddress} (${PAY_METHOD_LABELS[order.paymentMethod]})`.slice(0, 1000),
      partyAccountId: null,
      warehouseId: null,
      returnOfId: null,
      dueDate: null,
      discount: 0,
      vatPercent: 0,
      payments: [{ accountId, amount: total, reference: order.orderNo }],
      items,
    } as unknown as Parameters<typeof tradeVoucherTx>[3]);
    await tx.onlineOrder.update({ where: { id, businessId: ctx.businessId }, data: { voucherId: voucher.id, ...(order.status === "PENDING" ? { status: "CONFIRMED" as const } : {}) } });
    return { voucher, orderNo: order.orderNo };
  }, TX_OPTIONS);
}
