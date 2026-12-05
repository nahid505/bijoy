import type { Metadata } from "next";
import { prisma, num } from "@/lib/db";
import { formatDateTime, formatMoney, formatQty, toIsoDay } from "@/lib/format";
import { EmptyState, FilterBar, FilterField, PageHeader, StatCard, TableWrap } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { PosNav } from "../pos-nav";
import { AdjustForm } from "./stock-forms";

export const metadata: Metadata = { title: "POS স্টক" };
const MOVE: Record<string, string> = { PURCHASE: "ক্রয়", SALE: "বিক্রয়", RETURN: "রিটার্ন", ADJUST: "সমন্বয়", PRODUCTION_IN: "উৎপাদন (তৈরি)", PRODUCTION_OUT: "উৎপাদনে ব্যবহার" };
const KIND: Record<string, string> = { PURCHASED: "কেনা", PRODUCED: "তৈরি", RAW: "কাঁচামাল" };

export default async function PosStockPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:manage");
  const p = await readParams(searchParams);
  const q = p.q?.trim();
  const onlyStocked = p.stocked === "1";
  const biz = ctx.business.id;
  const cur = ctx.business.currencySymbol;
  const [products, lots, moves] = await Promise.all([
    prisma.posProduct.findMany({ where: { businessId: biz }, orderBy: { name: "asc" } }),
    prisma.posBatch.findMany({ where: { businessId: biz, quantity: { gt: 0 } }, orderBy: [{ expiryDate: "asc" }], take: 500 }),
    prisma.posStockMovement.findMany({ where: { businessId: biz }, orderBy: { createdAt: "desc" }, take: 40 }),
  ]);
  const name = new Map(products.map((x) => [x.id, x.name]));
  const s = q?.toLowerCase();
  const list = products.filter((x) => (!s || x.name.toLowerCase().includes(s) || x.barcode?.toLowerCase().includes(s) || x.code?.toLowerCase().includes(s)) && (!onlyStocked || num(x.stock) > 0)).slice(0, 300);
  const stockValue = products.reduce((t, x) => t + Math.max(num(x.stock), 0) * num(x.costPrice), 0);
  const formProducts = products.filter((x) => x.isActive).map((x) => ({ id: x.id, name: x.name, barcode: x.barcode, code: x.code, unit: x.unit, trackBatch: x.trackBatch }));
  const formBatches = lots.map((b) => ({ id: b.id, productId: b.productId, batchNo: b.batchNo, expiry: b.expiryDate ? toIsoDay(b.expiryDate) : null, qty: num(b.quantity) }));
  return (
    <>
      <PageHeader title="POS স্টক" description="সুপারশপের নিজস্ব স্টক। স্টক বাড়ে ক্রয় ও উৎপাদনে, কমে বিক্রয় ও কাঁচামাল ব্যবহারে; নষ্ট/গণনার পার্থক্য এখানে সমন্বয় করুন।" className="mb-3" />
      <PosNav />
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <StatCard label="পণ্য সংখ্যা" value={String(products.length)} />
        <StatCard label="স্টকের মূল্য (গড় ক্রয়দরে)" value={formatMoney(stockValue, cur)} tone="blue" />
        <StatCard label="কম স্টক" value={String(products.filter((x) => num(x.minStock) > 0 && num(x.stock) <= num(x.minStock)).length)} tone="amber" />
      </div>
      <div className="mb-5 max-w-2xl"><div className="card p-4"><AdjustForm products={formProducts} batches={formBatches} /></div></div>
      <section className="panel mb-5">
        <FilterBar action="/pos/stock">
          <FilterField label="পণ্য / বারকোড"><input name="q" defaultValue={q ?? ""} className="input w-56" /></FilterField>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="stocked" value="1" defaultChecked={onlyStocked} /> শুধু স্টক আছে এমন</label>
        </FilterBar>
        {list.length === 0 ? <EmptyState message="কোনো পণ্য পাওয়া যায়নি" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>পণ্য</th><th>ধরন</th><th>বারকোড / কোড</th><th className="num">স্টক</th><th>একক</th><th className="num">গড় ক্রয়দর</th><th className="num">বিক্রয়দর</th></tr></thead>
              <tbody>
                {list.map((x) => {
                  const qty = num(x.stock);
                  const low = num(x.minStock) > 0 && qty <= num(x.minStock);
                  return (
                    <tr key={x.id} className={x.isActive ? "" : "opacity-50"}>
                      <td className="font-medium">{x.name}</td>
                      <td>{KIND[x.kind]}</td>
                      <td>{x.barcode ?? x.code ?? "—"}</td>
                      <td className={`num font-semibold ${qty <= 0 ? "text-red-600" : low ? "text-amber-600" : ""}`}>{formatQty(qty)}</td>
                      <td>{x.unit}</td>
                      <td className="num">{formatMoney(num(x.costPrice), cur)}</td>
                      <td className="num">{formatMoney(num(x.salePrice), cur)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>
      <section className="panel">
        <h3 className="border-b p-3 font-bold">সাম্প্রতিক স্টক নড়াচড়া</h3>
        {moves.length === 0 ? <EmptyState message="এখনও কোনো নড়াচড়া নেই" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>সময়</th><th>পণ্য</th><th>ধরন</th><th className="num">পরিমাণ</th><th>নোট</th></tr></thead>
              <tbody>
                {moves.map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                    <td>{name.get(m.productId) ?? m.productId}</td>
                    <td>{MOVE[m.type] ?? m.type}</td>
                    <td className={`num font-semibold ${num(m.quantity) < 0 ? "text-red-600" : "text-emerald-700"}`}>{num(m.quantity) > 0 ? "+" : ""}{formatQty(num(m.quantity))}</td>
                    <td>{m.note ?? ""}</td>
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
