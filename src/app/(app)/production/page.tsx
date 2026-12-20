import type { Metadata } from "next";
import Link from "next/link";
import { num } from "@/lib/db";
import { formatDate, formatMoney, formatQty, toBnDigits } from "@/lib/format";
import { yieldPercent } from "@/lib/production";
import { ActionButton } from "@/components/forms";
import { EmptyState, FilterBar, FilterField, PageHeader, Pagination, PrintHeader, StatCard, TableWrap } from "@/components/ui";
import { can, requirePermission } from "@/server/auth";
import { pageOf, readParams, totalPages, type SearchParams } from "@/server/params";
import { riceMillTemplateAction } from "@/server/actions/production";
import { listProductions, listRecipes, productionSummary } from "@/server/services/production";
import { RICE_MILL_ACCESS } from "@/lib/rice-mill";
import { GodownBanner, GodownSelect } from "@/app/(app)/reports/godown-parts";
import { listGodowns } from "@/server/reports/godown";
import { ProductionExport } from "./production-export";

export const metadata: Metadata = { title: "উৎপাদন ব্যবস্থাপনা" };

const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : undefined);

export default async function ProductionPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission(RICE_MILL_ACCESS.millingView);
  const manage = can(ctx, RICE_MILL_ACCESS.milling);
  const cur = ctx.business.currencySymbol;
  const p = await readParams(searchParams);
  const page = pageOf(p);
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const from = day(p.from) ?? monthStart;
  const to = day(p.to) ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const godowns = await listGodowns(ctx.business.id);
  const godown = godowns.find((g) => g.id === p.warehouseId); // an unknown id behaves like "all godowns"
  const warehouseId = godown?.id;
  const godownLabel = godown?.name ?? "সব গোডাউন (যৌথ)";
  const [summary, { rows, total }, recipes, all] = await Promise.all([
    productionSummary(ctx.business.id, from, to, warehouseId),
    listProductions(ctx.business.id, { from: day(p.from), to: day(p.to), recipeId: p.recipe || undefined, warehouseId, skip: page.skip, take: page.take }),
    listRecipes(ctx.business.id),
    listProductions(ctx.business.id, { from: day(p.from), to: day(p.to), recipeId: p.recipe || undefined, warehouseId, skip: 0, take: 5000 }),
  ]);
  const godownOf = (v: (typeof rows)[number]) => [...new Set(v.items.map((i) => i.warehouse?.name).filter(Boolean))].join(", ") || "—";
  const exportRows: (string | number)[][] = [
    ["নং", "তারিখ", "গোডাউন", "রেসিপি", "রেফারেন্স", "কাঁচামাল", "উৎপাদন (ফলন)", "মোট ব্যয়"],
    ...all.rows.map((v) => {
      const ins = v.items.filter((i) => i.direction === -1);
      const outs = v.items.filter((i) => i.direction === 1);
      const text = (list: typeof ins) => list.map((i) => `${i.product.name}: ${formatQty(num(i.baseQuantity))} ${i.product.unit.name}`).join("; ");
      return [v.voucherNo, formatDate(v.date), godownOf(v), v.productionRun?.recipe?.name ?? "—", v.reference?.trim() || "-", text(ins), text(outs), num(v.amount)];
    }),
  ];
  const rangeLabel = `${formatDate(day(p.from) ?? from)} – ${formatDate(day(p.to) ?? to)}`;
  const producedValue = summary.produced.reduce((s, x) => s + x.value, 0);
  return (
    <>
      <PrintHeader business={ctx.business} title="উৎপাদন ও মিলিং রিপোর্ট" subtitle={`${rangeLabel} · গোডাউন: ${godownLabel}`} />
      <PageHeader
        title="উৎপাদন ব্যবস্থাপনা"
        description="কাঁচামাল থেকে তৈরি পণ্য — রেসিপি (BOM), উৎপাদন এন্ট্রি, বাই-প্রোডাক্ট, ফলন ও উৎপাদন ব্যয়"
        crumbs={[{ label: "উৎপাদন" }]}
        actions={manage ? (
          <>
            <Link prefetch={false} href="/production/new" className="btn-primary">+ নতুন উৎপাদন</Link>
            <Link prefetch={false} href="/production/recipes" className="btn-secondary">রেসিপি (BOM)</Link>
            <Link prefetch={false} href="/reports/batch-average-summary" className="btn-secondary">সমন্বিত ব্যাচ রিপোর্ট</Link>
          </>
        ) : (
          <>
            <Link prefetch={false} href="/production/recipes" className="btn-secondary">রেসিপি (BOM)</Link>
            <Link prefetch={false} href="/reports/batch-average-summary" className="btn-secondary">সমন্বিত ব্যাচ রিপোর্ট</Link>
          </>
        )}
      />

      {recipes.length === 0 && (
        <section className="panel mb-4 p-5">
          <h2 className="font-semibold text-ink-900">শুরু করুন</h2>
          <p className="mt-1 text-sm text-slate-600">প্রথমে একটি রেসিপি তৈরি করুন — কোন কাঁচামাল থেকে কোন পণ্য ও বাই-প্রোডাক্ট কতটা পাওয়া যায়। চাল মিলের জন্য তৈরি টেমপ্লেট ব্যবহার করতে পারেন: <strong>১০০ কেজি ধান → ৬৫ কেজি চাল, ৫ কেজি খুদ, ৮ কেজি কুঁড়া, ২০ কেজি তুষ</strong> (২ কেজি প্রসেস লস)।</p>
          {manage && (
            <div className="mt-3 flex flex-wrap gap-2">
              <ActionButton action={riceMillTemplateAction} label="🌾 রাইস মিল রেসিপি তৈরি করুন" className="btn-primary" />
              <Link prefetch={false} href="/production/recipes/new" className="btn-secondary">নিজের রেসিপি তৈরি করুন</Link>
            </div>
          )}
        </section>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={`উৎপাদন এন্ট্রি (${formatDate(from)} – ${formatDate(to)})`} value={toBnDigits(summary.runs)} tone="blue" />
        <StatCard label="ব্যবহৃত কাঁচামাল" value={summary.consumed.map((c) => `${formatQty(c.quantity)} ${c.unit} ${c.product}`).join(", ") || "—"} />
        <StatCard label="উৎপাদিত পণ্যের মূল্য" value={formatMoney(producedValue, cur)} tone="green" />
        <StatCard label="অতিরিক্ত উৎপাদন খরচ" value={formatMoney(summary.extraCost, cur)} />
      </div>

      {summary.produced.length > 0 && (
        <section className="panel mb-4">
          <div className="panel-head"><h2 className="panel-title">উৎপাদিত পণ্য ও বাই-প্রোডাক্ট (এই সময়ে)</h2></div>
          <TableWrap>
            <table className="table">
              <thead><tr><th>পণ্য</th><th className="text-right">পরিমাণ</th><th className="text-right">মূল্য</th><th className="text-right">গড় খরচ / একক</th></tr></thead>
              <tbody>
                {summary.produced.map((x) => (
                  <tr key={x.product}><td>{x.product}</td><td className="num">{formatQty(x.quantity)} {x.unit}</td><td className="num">{formatMoney(x.value, cur)}</td><td className="num">{formatMoney(x.quantity ? x.value / x.quantity : 0, cur)}</td></tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </section>
      )}

      <section className="panel">
        <div className="panel-head flex flex-wrap items-center justify-between gap-2">
          <h2 className="panel-title">উৎপাদন এন্ট্রি</h2>
          <ProductionExport title="উৎপাদন ও মিলিং রিপোর্ট" business={ctx.business.name} address={ctx.business.address ?? ""} rangeLabel={rangeLabel} godown={godownLabel} rows={exportRows} fileName={`production-${(from).toISOString().slice(0, 10)}_${to.toISOString().slice(0, 10)}`} />
        </div>
        <GodownBanner label={godownLabel} filtered={!!godown} />
        <FilterBar action="/production">
          <FilterField label="তারিখ থেকে"><input type="date" name="from" defaultValue={p.from ?? ""} className="input w-40" /></FilterField>
          <FilterField label="পর্যন্ত"><input type="date" name="to" defaultValue={p.to ?? ""} className="input w-40" /></FilterField>
          <FilterField label="রেসিপি">
            <select name="recipe" defaultValue={p.recipe ?? ""} className="input w-52"><option value="">সব</option>{recipes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
          </FilterField>
          {godowns.length > 0 && <GodownSelect godowns={godowns} value={warehouseId} withNone={false} />}
        </FilterBar>
        {rows.length === 0 ? <EmptyState message="এখনও কোনো উৎপাদন এন্ট্রি নেই" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>নং / তারিখ</th><th>গোডাউন</th><th>রেসিপি</th><th>রেফারেন্স</th><th>কাঁচামাল</th><th>উৎপাদন (ফলন)</th><th className="text-right">মোট ব্যয়</th></tr></thead>
              <tbody>
                {rows.map((v) => {
                  const ins = v.items.filter((i) => i.direction === -1);
                  const outs = v.items.filter((i) => i.direction === 1);
                  const main = num(ins[0]?.baseQuantity ?? 0);
                  return (
                    <tr key={v.id}>
                      <td><Link prefetch={false} href={`/production/${v.id}`} className="font-semibold text-brand-700 hover:underline">{v.voucherNo}</Link><span className="block text-xs text-slate-500">{formatDate(v.date)}</span>{v.verificationStatus === "VERIFIED" && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">🔒 অনুমোদিত ও লক করা</span>}</td>
                      <td className="text-sm font-semibold">{godownOf(v)}</td>
                      <td className="text-sm">{v.productionRun?.recipe?.name ?? "—"}</td>
                      <td className="text-sm font-semibold break-words">{v.reference?.trim() || "-"}</td>
                      <td className="text-sm">{ins.map((i) => <span key={i.id} className="block">{i.product.name}: {formatQty(num(i.baseQuantity))} {i.product.unit.name}</span>)}</td>
                      <td className="text-sm">{outs.map((i) => <span key={i.id} className="block">{i.product.name}: {formatQty(num(i.baseQuantity))} {i.product.unit.name} <span className="text-xs text-slate-500">({toBnDigits(yieldPercent(num(i.baseQuantity), main))}%)</span></span>)}</td>
                      <td className="num">{formatMoney(num(v.amount), cur)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
        <Pagination basePath="/production" params={p} page={page.page} totalPages={totalPages(total)} total={total} />
      </section>
    </>
  );
}
