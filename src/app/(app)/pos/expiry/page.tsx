import type { Metadata } from "next";
import { prisma, num } from "@/lib/db";
import { formatDate, formatQty, toBnDigits } from "@/lib/format";
import { Badge, EmptyState, FilterBar, FilterField, PageHeader, StatCard, TableWrap } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { todayDateOnly } from "@/server/services/pos";
import { PosNav } from "../pos-nav";

export const metadata: Metadata = { title: "POS মেয়াদ সতর্কতা" };

export default async function PosExpiryPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:manage");
  const p = await readParams(searchParams);
  const days = Math.min(365, Math.max(1, Number.parseInt(p.days ?? "", 10) || ctx.business.expiryWarningDays?.[0] || 30));
  const today = todayDateOnly();
  const limit = new Date(today.getTime() + days * 86_400_000);
  const lots = await prisma.posBatch.findMany({
    where: { businessId: ctx.business.id, quantity: { gt: 0 }, expiryDate: { not: null, lte: limit } },
    orderBy: { expiryDate: "asc" },
    take: 500,
  });
  const products = await prisma.posProduct.findMany({ where: { businessId: ctx.business.id, id: { in: [...new Set(lots.map((l) => l.productId))] } }, select: { id: true, name: true, barcode: true, unit: true } });
  const pm = new Map(products.map((x) => [x.id, x]));
  const rows = lots.map((l) => ({ l, left: Math.round((l.expiryDate!.getTime() - today.getTime()) / 86_400_000) }));
  const expired = rows.filter((r) => r.left < 0);
  return (
    <>
      <PageHeader title="মেয়াদ সতর্কতা" description="POS স্টকের মেয়াদ শেষ বা কাছাকাছি ব্যাচ" className="mb-3" />
      <PosNav />
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <StatCard label="মেয়াদ উত্তীর্ণ ব্যাচ" value={toBnDigits(expired.length)} tone="red" hint={ctx.business.allowExpiredSale ? "বিক্রি অনুমোদিত (সেটিংস)" : "কাউন্টারে বিক্রি বন্ধ"} />
        <StatCard label={`${toBnDigits(days)} দিনের মধ্যে শেষ`} value={toBnDigits(rows.length - expired.length)} tone="amber" />
        <StatCard label="মোট সতর্ক পরিমাণ" value={formatQty(rows.reduce((s, r) => s + num(r.l.quantity), 0))} />
      </div>
      <section className="panel">
        <FilterBar action="/pos/expiry">
          <FilterField label="কত দিনের মধ্যে"><input name="days" type="text" inputMode="numeric" data-numeric defaultValue={days} className="input w-28" /></FilterField>
        </FilterBar>
        {rows.length === 0 ? <EmptyState message="কোনো ব্যাচের মেয়াদ কাছাকাছি নয়" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>পণ্য</th><th>ব্যাচ</th><th>মেয়াদ</th><th>অবস্থা</th><th className="num">পরিমাণ</th></tr></thead>
              <tbody>
                {rows.map(({ l, left }) => {
                  const prod = pm.get(l.productId);
                  return (
                    <tr key={l.id}>
                      <td className="font-medium">{prod?.name ?? l.productId}{prod?.barcode ? <span className="block text-xs text-slate-400">{prod.barcode}</span> : null}</td>
                      <td>{l.batchNo}</td>
                      <td className="whitespace-nowrap">{formatDate(l.expiryDate)}</td>
                      <td>{left < 0 ? <Badge tone="red">{toBnDigits(-left)} দিন আগে শেষ</Badge> : left === 0 ? <Badge tone="red">আজ শেষ</Badge> : <Badge tone="amber">{toBnDigits(left)} দিন বাকি</Badge>}</td>
                      <td className="num font-semibold">{formatQty(num(l.quantity))} {prod?.unit}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>
    </>
  );
}
