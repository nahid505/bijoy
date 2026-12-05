import type { Metadata } from "next";
import Link from "next/link";
import { prisma, num } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import { EmptyState, PageHeader, TableWrap } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { getOpenShift } from "@/server/services/pos";
import { PosNav } from "../pos-nav";
import { ReturnForm } from "./return-form";

export const metadata: Metadata = { title: "POS রিটার্ন / এক্সচেঞ্জ" };

export default async function PosReturnsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:sell");
  const p = await readParams(searchParams);
  const cur = ctx.business.currencySymbol;
  const bill = p.bill?.trim();
  const [sale, shift, recent] = await Promise.all([
    bill ? prisma.posSale.findFirst({ where: { businessId: ctx.business.id, billNo: bill.toUpperCase() }, include: { items: true } }) : null,
    getOpenShift(ctx.business.id, ctx.user.id),
    prisma.posReturn.findMany({ where: { businessId: ctx.business.id }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  let paidLeft = 0;
  if (sale) {
    const prev = await prisma.posReturn.aggregate({ where: { businessId: ctx.business.id, saleId: sale.id, kind: "RETURN" }, _sum: { totalAmount: true } });
    paidLeft = Math.max(0, num(sale.paidTotal) - num(prev._sum.totalAmount));
  }
  return (
    <>
      <PageHeader title="POS রিটার্ন / এক্সচেঞ্জ" description="শুধু POS-এর স্টক ও শিফটের ক্যাশে সমন্বয় হয় — মূল হিসাবে নয়" className="mb-3" />
      <PosNav />
      <form action="/pos/returns" method="get" className="no-print mb-4 flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="label">বিল নম্বর</span>
          <input name="bill" defaultValue={bill ?? ""} className="input w-56" placeholder="POS-000123" autoFocus />
        </label>
        <button className="btn-primary" type="submit">বিল খুঁজুন</button>
      </form>
      {bill && !sale && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">‘{bill}’ নম্বরের কোনো POS বিল পাওয়া যায়নি।</p>}
      {sale && (
        <div className="mb-6">
          <ReturnForm
            saleId={sale.id}
            billNo={sale.billNo}
            ratio={num(sale.subtotal) > 0 ? num(sale.total) / num(sale.subtotal) : 1}
            paidLeft={paidLeft}
            currency={cur}
            shiftOpen={!!shift}
            items={sale.items.map((i) => ({ id: i.id, name: i.productName, batchNo: i.batchNo, unit: i.unitName, sold: num(i.quantity), returned: num(i.returnedQty), unitNet: num(i.lineTotal) / num(i.quantity) }))}
          />
        </div>
      )}
      <section className="panel">
        <h3 className="border-b p-3 font-bold">সাম্প্রতিক রিটার্ন / এক্সচেঞ্জ</h3>
        {recent.length === 0 ? (
          <EmptyState message="এখনও কোনো রিটার্ন নেই" />
        ) : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>নং</th><th>সময়</th><th>ধরন</th><th>মূল বিল</th><th className="num">টাকা</th><th>ক্রেডিট ব্যবহৃত</th><th>কর্মী</th></tr></thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.returnNo}</td>
                    <td className="whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                    <td>{r.kind === "EXCHANGE" ? "এক্সচেঞ্জ ক্রেডিট" : `রিটার্ন (${r.refundMethod === "CASH" ? "নগদ" : r.refundMethod === "BANK" ? "ব্যাংক" : "মোবাইল"})`}</td>
                    <td>{r.saleBillNo ? <Link prefetch={false} href={`/pos/returns?bill=${encodeURIComponent(r.saleBillNo)}`} className="text-brand-700 hover:underline">{r.saleBillNo}</Link> : "—"}</td>
                    <td className="num">{formatMoney(num(r.totalAmount), cur)}</td>
                    <td>{r.kind === "EXCHANGE" ? formatMoney(num(r.creditUsed), cur) : "—"}</td>
                    <td>{r.createdByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>
    </>
  );
}
