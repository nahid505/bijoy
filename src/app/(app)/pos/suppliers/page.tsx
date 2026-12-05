import type { Metadata } from "next";
import Link from "next/link";
import { num } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { Badge, EmptyState, PageHeader, StatCard, TableWrap } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { supplierDues } from "@/server/services/pos";
import { PosNav } from "../pos-nav";
import { EMPTY_SUPPLIER, PaySupplierForm, SupplierForm, type SupplierDraft } from "./supplier-forms";

export const metadata: Metadata = { title: "POS সরবরাহকারী" };

export default async function PosSuppliersPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:manage");
  const p = await readParams(searchParams);
  const cur = ctx.business.currencySymbol;
  const m = (n: number) => formatMoney(n, cur);
  const rows = await supplierDues(ctx.business.id);
  const totalDue = rows.reduce((s, r) => s + Math.max(r.due, 0), 0);
  const e = p.edit ? rows.find((r) => r.supplier.id === p.edit)?.supplier : undefined;
  const draft: SupplierDraft = e ? { id: e.id, name: e.name, phone: e.phone ?? "", address: e.address ?? "", openingDue: num(e.openingDue), isActive: e.isActive } : EMPTY_SUPPLIER;
  return (
    <>
      <PageHeader title="POS সরবরাহকারী" description="যে কোম্পানি/ব্যক্তির কাছ থেকে সুপারশপ পণ্য কেনে — বাকি ও পরিশোধ। মূল হিসাবের পার্টি থেকে আলাদা।" className="mb-3" />
      <PosNav />
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <StatCard label="সরবরাহকারী" value={String(rows.length)} />
        <StatCard label="মোট বাকি (আমরা দেব)" value={m(totalDue)} tone="red" />
      </div>
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <div className="card p-4"><SupplierForm key={draft.id ?? "new"} draft={draft} cancelHref={e ? "/pos/suppliers" : undefined} /></div>
        <div className="card p-4"><PaySupplierForm suppliers={rows.map((r) => ({ id: r.supplier.id, name: r.supplier.name, due: r.due }))} /></div>
      </div>
      <section className="panel">
        {rows.length === 0 ? <EmptyState message="কোনো সরবরাহকারী নেই" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>নাম</th><th>ফোন</th><th className="num">আগের বাকি</th><th className="num">মোট ক্রয়</th><th className="num">পরে পরিশোধ</th><th className="num">এখন বাকি</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.supplier.id} className={r.supplier.isActive ? "" : "opacity-50"}>
                    <td className="font-medium">{r.supplier.name}{!r.supplier.isActive && <> <Badge>নিষ্ক্রিয়</Badge></>}</td>
                    <td>{r.supplier.phone ?? "—"}</td>
                    <td className="num">{m(num(r.supplier.openingDue))}</td>
                    <td className="num">{m(r.purchased)}</td>
                    <td className="num">{m(r.paidLater)}</td>
                    <td className={`num font-semibold ${r.due > 0 ? "text-red-600" : ""}`}>{m(r.due)}</td>
                    <td><Link prefetch={false} href={`/pos/suppliers?edit=${r.supplier.id}`} className="btn-secondary btn-sm">সম্পাদনা</Link></td>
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
