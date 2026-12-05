import type { Metadata } from "next";
import Link from "next/link";
import { formatMoney } from "@/lib/format";
import { PageHeader, StatCard } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { counterProducts } from "@/server/pos-queries";
import { getOpenShift, shiftTotals } from "@/server/services/pos";
import { PosNav } from "./pos-nav";
import { PosCounter } from "./pos-counter";
import { OpenShiftForm } from "./open-shift-form";

export const metadata: Metadata = { title: "সুপারশপ POS" };

export default async function PosCounterPage() {
  const ctx = await requirePermission("pos:sell");
  const cur = ctx.business.currencySymbol;
  const shift = await getOpenShift(ctx.business.id, ctx.user.id);
  const header = (
    <PageHeader
      title="সুপারশপ POS"
      description="নিজস্ব পণ্য, স্টক, ক্যাশ বাক্স ও বিল — মূল হিসাব থেকে সম্পূর্ণ আলাদা; শুধু ক্যাশ নেওয়া/ফেরত মূল ক্যাশের সাথে যুক্ত।"
      className="mb-3"
    />
  );
  if (!shift) {
    return (
      <>
        {header}
        <PosNav />
        <div className="card mx-auto mt-6 max-w-md p-6">
          <h2 className="text-lg font-bold">শিফট চালু করুন</h2>
          <p className="mb-4 mt-1 text-sm text-slate-500">বিক্রয় শুরুর আগে শিফট চালু করতে হয়। ড্রয়ারে এখন যত নগদ আছে তা শুরুর ক্যাশ হিসেবে দিন।</p>
          <OpenShiftForm />
        </div>
      </>
    );
  }
  const [products, totals] = await Promise.all([counterProducts(ctx.business.id, ctx.business.allowExpiredSale), shiftTotals(ctx.business.id, shift)]);
  return (
    <>
      {header}
      <PosNav />
      <div className="no-print mb-3 grid gap-2 sm:grid-cols-4">
        <StatCard label={`শিফট ${shift.shiftNo} — বিক্রয়`} value={formatMoney(totals.salesTotal, cur)} hint={`${totals.salesCount}টি বিল`} tone="green" />
        <StatCard label="নগদ আদায়" value={formatMoney(totals.paid.CASH, cur)} />
        <StatCard label="ড্রয়ারে থাকার কথা" value={formatMoney(totals.expectedCash, cur)} tone="blue" />
        <div className="flex items-center justify-end">
          <Link prefetch={false} href="/pos/shifts" className="btn-secondary">শিফট বন্ধ করুন</Link>
        </div>
      </div>
      <PosCounter products={products} currency={cur} defaultVat={ctx.business.defaultVatPercent} shiftNo={shift.shiftNo} cashier={ctx.user.name} />
    </>
  );
}
