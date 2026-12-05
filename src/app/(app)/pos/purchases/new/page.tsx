import type { Metadata } from "next";
import { prisma, num } from "@/lib/db";
import { toDateInput } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { cashBalance } from "@/server/services/pos";
import { PosNav } from "../../pos-nav";
import { PurchaseForm } from "./purchase-form";

export const metadata: Metadata = { title: "নতুন POS ক্রয়" };

export default async function NewPosPurchasePage() {
  const ctx = await requirePermission("pos:manage");
  const biz = ctx.business.id;
  const [products, suppliers, cash] = await Promise.all([
    prisma.posProduct.findMany({ where: { businessId: biz, isActive: true, kind: { not: "PRODUCED" } }, orderBy: { name: "asc" } }),
    prisma.posSupplier.findMany({ where: { businessId: biz, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    cashBalance(prisma, biz),
  ]);
  return (
    <>
      <PageHeader title="নতুন ক্রয়" description="কোম্পানি থেকে পণ্য/কাঁচামাল কেনা। নগদ পরিশোধ POS ক্যাশ বাক্স থেকে কাটা হয়, বাকি সরবরাহকারীর হিসাবে থাকে।" className="mb-3" />
      <PosNav />
      {products.length === 0 ? (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">আগে &lsquo;পণ্য&rsquo; পাতায় কেনা পণ্য বা কাঁচামাল যোগ করুন।</p>
      ) : (
        <PurchaseForm
          products={products.map((p) => ({ id: p.id, name: p.name, unit: p.unit, packSize: num(p.packSize), costPrice: num(p.costPrice), trackBatch: p.trackBatch }))}
          suppliers={suppliers}
          today={toDateInput()}
          currency={ctx.business.currencySymbol}
          cashBalance={cash}
        />
      )}
    </>
  );
}
