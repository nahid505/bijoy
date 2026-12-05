import "server-only";
import { prisma, num } from "@/lib/db";
import { toIsoDay } from "@/lib/format";
import { todayDateOnly } from "./services/pos";

/** Products the counter can sell: the POS's own active, non-raw products with their POS stock and nearest expiry. */
export async function counterProducts(businessId: string, allowExpired: boolean) {
  const today = todayDateOnly();
  const [products, lots] = await Promise.all([
    prisma.posProduct.findMany({ where: { businessId, isActive: true, kind: { not: "RAW" } }, orderBy: { name: "asc" } }),
    prisma.posBatch.findMany({ where: { businessId, quantity: { gt: 0 }, expiryDate: { not: null }, ...(allowExpired ? {} : { expiryDate: { gte: today } }) }, select: { productId: true, expiryDate: true }, orderBy: { expiryDate: "asc" } }),
  ]);
  const expiry = new Map<string, string>();
  for (const l of lots) if (!expiry.has(l.productId)) expiry.set(l.productId, toIsoDay(l.expiryDate));
  return products.map((p) => ({
    id: p.id,
    name: p.name,
    code: p.code,
    barcode: p.barcode,
    unit: p.unit || "পিস",
    packSize: Math.max(num(p.packSize), 1),
    retail: num(p.salePrice),
    wholesale: num(p.wholesalePrice),
    stock: num(p.stock),
    trackBatch: p.trackBatch,
    expiry: expiry.get(p.id) ?? null,
  }));
}
