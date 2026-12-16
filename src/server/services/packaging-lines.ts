import "server-only";
// Which production inputs are empty packing bags: they are counted in pieces — never weight, so never part of the
// paddy quantity, the yield or the process loss (their cost still belongs to the batch).
import { prisma } from "@/lib/db";

const WEIGHT = /কেজি|kg|মণ|mon|টন|ton|গ্রাম|gram/i;
const PACKAGING_NAME = /বস্তা|ব্যাগ|থলি|\bbag/i;

/** Products set up as empty bags, or filed under the packaging category. */
export async function packagingProductIds(businessId: string): Promise<Set<string>> {
  const [items, products] = await Promise.all([
    prisma.packagingBagItem.findMany({ where: { businessId }, select: { productId: true } }),
    prisma.product.findMany({ where: { businessId, category: { name: "Packaging Material" } }, select: { id: true } }),
  ]);
  return new Set([...items.map((i) => i.productId), ...products.map((p) => p.id)]);
}

/** For an input line: a known bag product, or a non-weight "…বস্তা / ব্যাগ" item. */
export function isPackagingInput(ids: Set<string>, line: { productId: string; unit: string; name: string }) {
  return ids.has(line.productId) || (!WEIGHT.test(line.unit) && PACKAGING_NAME.test(line.name));
}
