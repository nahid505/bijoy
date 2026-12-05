import type { Metadata } from "next";
import Link from "next/link";
import { prisma, num } from "@/lib/db";
import { formatMoney, formatQty } from "@/lib/format";
import { Badge, EmptyState, FilterBar, FilterField, PageHeader, TableWrap } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { PosNav } from "../pos-nav";
import { EMPTY_PRODUCT, ProductForm, type ProductDraft } from "./product-form";

export const metadata: Metadata = { title: "POS পণ্য" };
const KIND: Record<string, string> = { PURCHASED: "কেনা", PRODUCED: "তৈরি", RAW: "কাঁচামাল" };

export default async function PosProductsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:manage");
  const p = await readParams(searchParams);
  const biz = ctx.business.id;
  const cur = ctx.business.currencySymbol;
  const q = p.q?.trim().toLowerCase();
  const kind = p.kind === "PURCHASED" || p.kind === "PRODUCED" || p.kind === "RAW" ? p.kind : undefined;
  const all = await prisma.posProduct.findMany({ where: { businessId: biz, ...(kind ? { kind } : {}) }, orderBy: { name: "asc" } });
  const list = all.filter((x) => !q || x.name.toLowerCase().includes(q) || x.barcode?.toLowerCase().includes(q) || x.code?.toLowerCase().includes(q) || x.category?.toLowerCase().includes(q));
  const editing = p.edit ? all.find((x) => x.id === p.edit) ?? (await prisma.posProduct.findFirst({ where: { id: p.edit, businessId: biz } })) : null;
  const draft: ProductDraft = editing
    ? {
        id: editing.id, name: editing.name, code: editing.code ?? "", barcode: editing.barcode ?? "", category: editing.category ?? "", kind: editing.kind, unit: editing.unit, packSize: num(editing.packSize),
        costPrice: num(editing.costPrice), salePrice: num(editing.salePrice), wholesalePrice: num(editing.wholesalePrice), minStock: num(editing.minStock), trackBatch: editing.trackBatch, isActive: editing.isActive,
      }
    : EMPTY_PRODUCT;
  return (
    <>
      <PageHeader title="POS পণ্য" description="সুপারশপের নিজস্ব পণ্য তালিকা — মূল পণ্য থেকে আলাদা। কেনা, নিজেরা তৈরি (মিষ্টি, দই) ও কাঁচামাল।" className="mb-3" />
      <PosNav />
      <div className="card mb-5 p-4"><ProductForm key={draft.id ?? "new"} draft={draft} cancelHref={editing ? "/pos/products" : undefined} /></div>
      <section className="panel">
        <FilterBar action="/pos/products">
          <FilterField label="খুঁজুন"><input name="q" defaultValue={p.q ?? ""} className="input w-56" placeholder="নাম / বারকোড / কোড" /></FilterField>
          <FilterField label="ধরন">
            <select name="kind" defaultValue={kind ?? ""} className="input w-40">
              <option value="">সব</option>
              <option value="PURCHASED">কেনা</option>
              <option value="PRODUCED">তৈরি</option>
              <option value="RAW">কাঁচামাল</option>
            </select>
          </FilterField>
        </FilterBar>
        {list.length === 0 ? <EmptyState message="কোনো পণ্য নেই — উপরের ফর্মে প্রথম পণ্য যোগ করুন" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>পণ্য</th><th>ধরন</th><th>বারকোড / কোড</th><th className="num">স্টক</th><th className="num">ক্রয়দর</th><th className="num">খুচরা</th><th className="num">পাইকারি</th><th /></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.id} className={x.isActive ? "" : "opacity-50"}>
                    <td className="font-medium">{x.name}{x.category ? <span className="block text-xs text-slate-400">{x.category}</span> : null} {x.trackBatch && <Badge tone="blue">ব্যাচ</Badge>}</td>
                    <td>{KIND[x.kind]}</td>
                    <td>{x.barcode ?? x.code ?? "—"}</td>
                    <td className="num">{formatQty(num(x.stock))} {x.unit}</td>
                    <td className="num">{formatMoney(num(x.costPrice), cur)}</td>
                    <td className="num">{formatMoney(num(x.salePrice), cur)}</td>
                    <td className="num">{num(x.wholesalePrice) > 0 ? formatMoney(num(x.wholesalePrice), cur) : "—"}</td>
                    <td><Link prefetch={false} href={`/pos/products?edit=${x.id}`} className="btn-secondary btn-sm">সম্পাদনা</Link></td>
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
