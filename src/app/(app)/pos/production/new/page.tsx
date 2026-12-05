import type { Metadata } from "next";
import { prisma, num } from "@/lib/db";
import { toDateInput } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { PosNav } from "../../pos-nav";
import { ProductionForm } from "./production-form";

export const metadata: Metadata = { title: "নতুন উৎপাদন" };

export default async function NewPosProductionPage() {
  const ctx = await requirePermission("pos:manage");
  const biz = ctx.business.id;
  const [products, recipes] = await Promise.all([
    prisma.posProduct.findMany({ where: { businessId: biz, isActive: true }, orderBy: { name: "asc" } }),
    prisma.posRecipe.findMany({ where: { businessId: biz }, include: { lines: true } }),
  ]);
  const hasOutput = products.some((p) => p.kind !== "RAW");
  return (
    <>
      <PageHeader title="নতুন উৎপাদন" description="মিষ্টি, দই ইত্যাদি তৈরি — কাঁচামাল স্টক থেকে কাটা যায়, তৈরি পণ্য স্টকে বাড়ে, খরচ গড় ক্রয়দরে যোগ হয়।" className="mb-3" />
      <PosNav />
      {!hasOutput || products.length < 2 ? (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">আগে &lsquo;পণ্য&rsquo; পাতায় তৈরি পণ্য (যেমন মিষ্টি) ও কাঁচামাল যোগ করুন এবং কাঁচামাল কিনুন।</p>
      ) : (
        <ProductionForm
          products={products.map((p) => ({ id: p.id, name: p.name, unit: p.unit, kind: p.kind, stock: num(p.stock), costPrice: num(p.costPrice), trackBatch: p.trackBatch }))}
          recipes={recipes.map((r) => ({ productId: r.productId, yieldQty: num(r.yieldQty), lines: r.lines.map((l) => ({ productId: l.productId, quantity: num(l.quantity) })) }))}
          today={toDateInput()}
          currency={ctx.business.currencySymbol}
        />
      )}
    </>
  );
}
