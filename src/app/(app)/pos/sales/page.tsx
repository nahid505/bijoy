import type { Metadata } from "next";
import Link from "next/link";
import { prisma, num } from "@/lib/db";
import { formatDateTime, formatMoney, toBnDigits, toDateInput } from "@/lib/format";
import { EmptyState, FilterBar, FilterField, PageHeader, StatCard, TableWrap } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { bdDayRange } from "@/server/services/pos";
import { PosNav } from "../pos-nav";

export const metadata: Metadata = { title: "POS বিল তালিকা" };

export default async function PosSalesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:sell");
  const p = await readParams(searchParams);
  const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : toDateInput());
  const from = day(p.from);
  const to = day(p.to ?? p.from);
  const q = p.q?.trim();
  const where = {
    businessId: ctx.business.id,
    createdAt: { gte: bdDayRange(from).gte, lt: bdDayRange(to).lt },
    ...(q ? { OR: [{ billNo: { contains: q } }, { customerName: { contains: q } }, { customerPhone: { contains: q } }] } : {}),
  };
  const [sales, agg] = await Promise.all([
    prisma.posSale.findMany({ where, orderBy: { createdAt: "desc" }, take: 300, include: { _count: { select: { items: true } } } }),
    prisma.posSale.aggregate({ where, _sum: { total: true, dueAmount: true, discount: true }, _count: true }),
  ]);
  const cur = ctx.business.currencySymbol;
  return (
    <>
      <PageHeader title="POS বিল তালিকা" description="শুধু সুপারশপ POS-এর বিল — মূল ইনভয়েস নয়" className="mb-3" />
      <PosNav />
      <div className="mb-3 grid gap-2 sm:grid-cols-4">
        <StatCard label="বিল সংখ্যা" value={toBnDigits(agg._count)} />
        <StatCard label="মোট বিক্রয়" value={formatMoney(num(agg._sum.total), cur)} tone="green" />
        <StatCard label="মোট ডিসকাউন্ট" value={formatMoney(num(agg._sum.discount), cur)} tone="amber" />
        <StatCard label="বাকি" value={formatMoney(num(agg._sum.dueAmount), cur)} tone="red" />
      </div>
      <section className="panel">
        <FilterBar action="/pos/sales">
          <FilterField label="শুরু"><input type="date" name="from" defaultValue={from} className="input w-40" /></FilterField>
          <FilterField label="শেষ"><input type="date" name="to" defaultValue={to} className="input w-40" /></FilterField>
          <FilterField label="বিল / গ্রাহক / মোবাইল"><input name="q" defaultValue={q ?? ""} className="input w-52" /></FilterField>
        </FilterBar>
        {sales.length === 0 ? (
          <EmptyState message="এই সময়ে কোনো POS বিল নেই" />
        ) : (
          <TableWrap>
            <table className="table">
              <thead>
                <tr><th>বিল নং</th><th>সময়</th><th>গ্রাহক</th><th className="num">আইটেম</th><th className="num">মোট</th><th className="num">বাকি</th><th>ক্যাশিয়ার</th><th /></tr>
              </thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td className="font-semibold">{s.billNo}</td>
                    <td className="whitespace-nowrap">{formatDateTime(s.createdAt)}</td>
                    <td>{s.customerName ?? "—"}{s.customerPhone ? ` (${s.customerPhone})` : ""}</td>
                    <td className="num">{toBnDigits(s._count.items)}</td>
                    <td className="num">{formatMoney(num(s.total), cur)}</td>
                    <td className="num">{num(s.dueAmount) > 0 ? formatMoney(num(s.dueAmount), cur) : "—"}</td>
                    <td>{s.soldByName}</td>
                    <td className="whitespace-nowrap text-right">
                      <Link prefetch={false} href={`/pos/receipt/${s.id}`} className="btn-ghost btn-sm">🧾 রিসিট</Link>
                      <Link prefetch={false} href={`/pos/returns?bill=${encodeURIComponent(s.billNo)}`} className="btn-ghost btn-sm">↩ রিটার্ন</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
        {sales.length === 300 && <p className="p-3 text-xs text-slate-500">প্রথম ৩০০টি বিল দেখানো হয়েছে — তারিখ সংকীর্ণ করুন।</p>}
      </section>
    </>
  );
}
