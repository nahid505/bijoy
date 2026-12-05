import type { Metadata } from "next";
import Link from "next/link";
import { prisma, num } from "@/lib/db";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { EmptyState, FilterBar, FilterField, PageHeader, StatCard, TableWrap } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { PosNav } from "../pos-nav";

export const metadata: Metadata = { title: "POS ক্রয়" };

export default async function PosPurchasesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:manage");
  const p = await readParams(searchParams);
  const biz = ctx.business.id;
  const cur = ctx.business.currencySymbol;
  const m = (n: number) => formatMoney(n, cur);
  const ok = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const from = ok(p.from) ? new Date(`${p.from}T00:00:00Z`) : undefined;
  const to = ok(p.to) ? new Date(`${p.to}T00:00:00Z`) : undefined;
  const where = { businessId: biz, ...(from || to ? { date: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}), ...(p.supplier ? { supplierId: p.supplier } : {}) };
  const [rows, suppliers, sum] = await Promise.all([
    prisma.posPurchase.findMany({ where, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 200, include: { items: true } }),
    prisma.posSupplier.findMany({ where: { businessId: biz }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.posPurchase.aggregate({ where, _sum: { total: true, paid: true, due: true } }),
  ]);
  const sup = new Map(suppliers.map((s) => [s.id, s.name]));
  return (
    <>
      <PageHeader title="POS ক্রয়" description="কোম্পানি থেকে কেনা পণ্য ও কাঁচামাল" className="mb-3" actions={<Link prefetch={false} href="/pos/purchases/new" className="btn-primary">+ নতুন ক্রয়</Link>} />
      <PosNav />
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <StatCard label="মোট ক্রয়" value={m(num(sum._sum.total))} tone="blue" />
        <StatCard label="নগদ পরিশোধ" value={m(num(sum._sum.paid))} />
        <StatCard label="বাকি" value={m(num(sum._sum.due))} tone="red" />
      </div>
      <section className="panel">
        <FilterBar action="/pos/purchases">
          <FilterField label="থেকে"><input type="date" name="from" defaultValue={p.from ?? ""} className="input w-40" /></FilterField>
          <FilterField label="পর্যন্ত"><input type="date" name="to" defaultValue={p.to ?? ""} className="input w-40" /></FilterField>
          <FilterField label="সরবরাহকারী">
            <select name="supplier" defaultValue={p.supplier ?? ""} className="input w-48">
              <option value="">সব</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </FilterField>
        </FilterBar>
        {rows.length === 0 ? <EmptyState message="কোনো ক্রয় নেই" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>নং</th><th>তারিখ</th><th>সরবরাহকারী</th><th>চালান</th><th>পণ্য</th><th className="num">মোট</th><th className="num">পরিশোধ</th><th className="num">বাকি</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.purchaseNo}</td>
                    <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                    <td>{r.supplierId ? sup.get(r.supplierId) ?? "—" : "নগদ"}</td>
                    <td>{r.invoiceNo ?? "—"}</td>
                    <td className="text-xs text-slate-600">{r.items.map((i) => `${i.productName} ×${formatQty(num(i.quantity))}`).join(", ")}</td>
                    <td className="num font-semibold">{m(num(r.total))}</td>
                    <td className="num">{m(num(r.paid))}</td>
                    <td className={`num ${num(r.due) > 0 ? "text-red-600" : ""}`}>{m(num(r.due))}</td>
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
