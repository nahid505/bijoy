import type { Metadata } from "next";
import Link from "next/link";
import { prisma, num } from "@/lib/db";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { EmptyState, FilterBar, FilterField, PageHeader, StatCard, TableWrap } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { PosNav } from "../pos-nav";

export const metadata: Metadata = { title: "POS উৎপাদন" };

export default async function PosProductionPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:manage");
  const p = await readParams(searchParams);
  const biz = ctx.business.id;
  const cur = ctx.business.currencySymbol;
  const m = (n: number) => formatMoney(n, cur);
  const ok = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const from = ok(p.from) ? new Date(`${p.from}T00:00:00Z`) : undefined;
  const to = ok(p.to) ? new Date(`${p.to}T00:00:00Z`) : undefined;
  const where = { businessId: biz, ...(from || to ? { date: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}) };
  const [rows, sum] = await Promise.all([
    prisma.posProduction.findMany({ where, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 200, include: { inputs: true } }),
    prisma.posProduction.aggregate({ where, _count: true, _sum: { totalCost: true } }),
  ]);
  return (
    <>
      <PageHeader title="POS উৎপাদন" description="নিজেরা তৈরি পণ্য (মিষ্টি, দই ইত্যাদি)" className="mb-3" actions={<Link prefetch={false} href="/pos/production/new" className="btn-primary">+ নতুন উৎপাদন</Link>} />
      <PosNav />
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        <StatCard label="উৎপাদন এন্ট্রি" value={String(sum._count)} />
        <StatCard label="মোট উৎপাদন খরচ" value={m(num(sum._sum.totalCost))} tone="blue" />
      </div>
      <section className="panel">
        <FilterBar action="/pos/production">
          <FilterField label="থেকে"><input type="date" name="from" defaultValue={p.from ?? ""} className="input w-40" /></FilterField>
          <FilterField label="পর্যন্ত"><input type="date" name="to" defaultValue={p.to ?? ""} className="input w-40" /></FilterField>
        </FilterBar>
        {rows.length === 0 ? <EmptyState message="কোনো উৎপাদন নেই" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>নং</th><th>তারিখ</th><th>পণ্য</th><th className="num">পরিমাণ</th><th>কাঁচামাল</th><th className="num">কাঁচামাল খরচ</th><th className="num">অন্যান্য</th><th className="num">মোট খরচ</th><th className="num">প্রতি একক</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.productionNo}</td>
                    <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                    <td className="font-medium">{r.productName}{r.batchNo ? <span className="block text-xs text-slate-400">ব্যাচ {r.batchNo}</span> : null}</td>
                    <td className="num">{formatQty(num(r.quantity))}</td>
                    <td className="text-xs text-slate-600">{r.inputs.map((i) => `${i.productName} ×${formatQty(num(i.quantity))}`).join(", ")}</td>
                    <td className="num">{m(num(r.materialCost))}</td>
                    <td className="num">{m(num(r.otherCost))}</td>
                    <td className="num font-semibold">{m(num(r.totalCost))}</td>
                    <td className="num">{m(num(r.unitCost))}</td>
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
