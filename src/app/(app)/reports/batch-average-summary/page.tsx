import type { Metadata } from "next";
import { round2 } from "@/lib/calc";
import { KG_PER_MON } from "@/lib/paddy";
import { formatDate, formatMoney, formatNumber, toBnDigits } from "@/lib/format";
import { EmptyState, FilterBar, FilterField, PageHeader, PrintHeader } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { listProductions } from "@/server/services/production";
import { combinedBatchSummary } from "@/server/services/batch-summary";
import { listGodowns } from "@/server/reports/godown";
import { RICE_MILL_ACCESS } from "@/lib/rice-mill";
import { GodownSelect } from "@/app/(app)/reports/godown-parts";
import { ProductionExport } from "@/app/(app)/production/production-export";
import { BatchPicker } from "./batch-picker";

export const metadata: Metadata = { title: "সমন্বিত ব্যাচ গড় রিপোর্ট" };

const MAX_BATCHES = 300;
const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : undefined);
const iso = (d: Date) => d.toISOString().slice(0, 10);

const cell = "border border-slate-300 px-2 py-1.5 align-top";
const num_ = `${cell} text-right tabular-nums`;

export default async function BatchAveragePage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission(RICE_MILL_ACCESS.millingView);
  const cur = ctx.business.currencySymbol;
  const p = await readParams(searchParams);
  const now = new Date();
  const from = day(p.from_date) ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = day(p.to_date) ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const godowns = await listGodowns(ctx.business.id);
  const godown = godowns.find((g) => g.id === p.warehouseId); // an unknown id behaves like "all godowns"
  const godownLabel = godown?.name ?? "সব গোডাউন (যৌথ)";

  const { rows: available, total } = await listProductions(ctx.business.id, { from, to, warehouseId: godown?.id, skip: 0, take: MAX_BATCHES });
  const asked = (p.batches ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const picked = available.filter((v) => asked.includes(v.voucherNo));
  // ticked batches that fall outside the filters are dropped; with none ticked every filtered batch is taken
  const chosen = asked.length ? picked : available;
  const s = await combinedBatchSummary(ctx.business.id, chosen.map((v) => v.id));

  const rangeLabel = `${formatDate(from)} – ${formatDate(to)}`;
  const selectionLabel = asked.length ? "নির্বাচিত ব্যাচ" : "সব ব্যাচ";
  const money = (n: number) => formatMoney(n, cur);
  const kg = (n: number) => `${formatNumber(n)} কেজি`;
  const bags = (n: number) => (n > 0 ? `${toBnDigits(Number.isInteger(n) ? String(n) : n.toFixed(2))} বস্তা` : "—");
  const mon = (n: number) => `${toBnDigits((n / KG_PER_MON).toFixed(2))} মণ`;
  const per = (amount: number, qty: number) => (qty > 0 ? round2(amount / qty) : 0);
  const yieldOf = (q: number, base: number) => (s.inKg > 0 ? round2((q / s.inKg) * base) : 0);
  const isProfit = s.profit >= 0;
  const pieces = (n: number) => `${toBnDigits(Number.isInteger(n) ? String(n) : n.toFixed(2))} পিস`;
  const hasPackaging = s.packaging.length > 0;

  // ── files: the same figures as on screen, as plain numbers ──
  const sheets = [
    {
      name: "সারসংক্ষেপ",
      rows: [
        ["বিবরণ", "মান"],
        ["নির্বাচিত ব্যাচ সংখ্যা", s.count],
        ["ব্যাচ নম্বর", s.voucherNos.join(", ")],
        ["গোডাউন ফিল্টার", godownLabel],
        ["ব্যবহৃত কাঁচামাল (কেজি)", s.inKg],
        ["ব্যবহৃত কাঁচামাল (মণ)", round2(s.inKg / KG_PER_MON)],
        ["উৎপাদিত পণ্য (কেজি)", s.outKg],
        ["উৎপাদিত পণ্য (বস্তা)", s.outBags],
        ["অপচয় / প্রসেস লস (কেজি)", s.lossKg],
        ["গড় প্রসেস লস (%)", s.lossPct],
        ["ব্যবহৃত প্যাকিং বস্তা (পিস)", s.packagingQty],
        ["প্যাকিং বস্তার খরচ", s.packagingCost],
      ],
    },
    {
      name: "কাঁচামাল",
      rows: [
        ["কাঁচামাল", "মোট পরিমাণ (কেজি)", "বস্তা", "গড় দর / মণ", "গড় দর / বস্তা", "মোট ক্রয়মূল্য"],
        ...s.inputs.map((r) => [r.name, r.kg, r.bags, per(r.cost * KG_PER_MON, r.kg), per(r.baggedCost, r.bags), r.cost]),
        ["মোট কাঁচা ধান / কাঁচামাল", s.inKg, s.inBags, per(s.rawCost * KG_PER_MON, s.inKg), per(s.inputs.reduce((a, r) => a + r.baggedCost, 0), s.inBags), s.rawCost],
        ...(hasPackaging
          ? [
              ["প্যাকিং বস্তা", "", "পিস", "", "দর / পিস", "ক্রয়মূল্য"],
              ...s.packaging.map((r) => [r.name, "", r.qty, "", per(r.cost, r.qty), r.cost]),
              ["মোট প্যাকিং বস্তা", "", s.packagingQty, "", per(s.packagingCost, s.packagingQty), s.packagingCost],
              ["সর্বমোট ক্রয়মূল্য (কাঁচামাল + বস্তা)", "", "", "", "", s.totalCost],
            ]
          : []),
      ],
    },
    {
      name: "উৎপাদন ও ফলন",
      rows: [
        ["উৎপাদিত পণ্য", "মোট পরিমাণ (কেজি)", "বস্তা", "৭৫ কেজিতে গড় ফলন", "৮০ কেজিতে গড় ফলন", "গড় দর / কেজি", "গড় দর / বস্তা", "সম্ভাব্য বিক্রয় মূল্য"],
        ...s.outputs.map((r) => [r.name, r.kg, r.bags, yieldOf(r.kg, 75), yieldOf(r.kg, 80), per(r.revenue, r.kg), per(r.baggedRevenue, r.bags), r.revenue]),
        ["সর্বমোট উৎপাদিত পণ্য", s.outKg, s.outBags, yieldOf(s.outKg, 75), yieldOf(s.outKg, 80), per(s.revenue, s.outKg), "", s.revenue],
        ["অপচয় / প্রসেস লস", s.lossKg, "", yieldOf(s.lossKg, 75), yieldOf(s.lossKg, 80), "", "", ""],
      ],
    },
    {
      name: "লাভ-ক্ষতি",
      rows: [
        ["বিবরণ", "টাকা"],
        ["মোট উৎপাদিত পণ্যের সম্ভাব্য মূল্য", s.revenue],
        ["(-) ব্যবহৃত কাঁচামালের ক্রয়মূল্য", s.rawCost],
        ["(-) ব্যবহৃত প্যাকিং বস্তার খরচ", s.packagingCost],
        ["(=) প্রকৃত সম্ভাব্য নিট লাভ / ক্ষতি", s.profit],
        ["গড় মার্জিন (%)", s.marginPct],
        ["প্রতি ব্যাচ গড় লাভ / ক্ষতি", s.perBatchProfit],
      ],
    },
  ];

  return (
    <>
      <PrintHeader business={ctx.business} title="সমন্বিত ব্যাচ গড় রিপোর্ট" subtitle={`${rangeLabel} · গোডাউন: ${godownLabel}`} />
      <div className="no-print">
        <PageHeader
          title="সমন্বিত ব্যাচ গড় রিপোর্ট"
          description="একাধিক উৎপাদন ব্যাচের কাঁচামাল, ফলন ও লাভ-ক্ষতির সমন্বিত ও গড় হিসাব"
          crumbs={[{ label: "মিলিং ও প্রসেসিং", href: "/production" }, { label: "সমন্বিত ব্যাচ রিপোর্ট" }]}
          actions={
            s.count > 0 ? (
              <ProductionExport title="সমন্বিত ব্যাচ গড় রিপোর্ট" business={ctx.business.name} address={ctx.business.address ?? ""} rangeLabel={rangeLabel} godown={godownLabel} sheets={sheets} fileName={`batch-average-${iso(from)}-${iso(to)}`} />
            ) : null
          }
        />
        <FilterBar action="/reports/batch-average-summary">
          <FilterField label="তারিখ থেকে">
            <input type="date" name="from_date" defaultValue={iso(from)} className="input text-base" />
          </FilterField>
          <FilterField label="তারিখ পর্যন্ত">
            <input type="date" name="to_date" defaultValue={iso(to)} className="input text-base" />
          </FilterField>
          <GodownSelect godowns={godowns} value={godown?.id} withNone={false} />
          <BatchPicker key={`${iso(from)}-${iso(to)}-${godown?.id ?? ""}-${p.batches ?? ""}`} batches={available.map((v) => ({ no: v.voucherNo, date: formatDate(v.date) }))} selected={picked.map((v) => v.voucherNo)} />
        </FilterBar>
      </div>

      {total > MAX_BATCHES && <p className="mb-3 text-base font-semibold text-red-700">এই সময়ে {toBnDigits(total)} টি ব্যাচ আছে; সর্বশেষ {toBnDigits(MAX_BATCHES)} টি নেওয়া হয়েছে। তারিখের পরিসর ছোট করুন।</p>}
      {asked.length > 0 && picked.length === 0 && <p className="mb-3 text-base font-semibold text-amber-700">টিক দেওয়া ব্যাচ এই ফিল্টারে পাওয়া যায়নি।</p>}

      {s.count === 0 ? (
        <section className="panel p-5"><EmptyState message="নির্বাচিত ফিল্টারে কোনো উৎপাদন ব্যাচ নেই" /></section>
      ) : (
        <article className="panel print-area space-y-5 p-5 print:space-y-3 print:border-0 print:p-0" id="batch-average">
          {/* ── the selection at a glance */}
          <div className="rounded-lg border border-slate-300 p-3" id="batch-average-selection">
            <p className="text-base font-bold text-ink-900">
              {selectionLabel}: {toBnDigits(s.count)} টি · গোডাউন: {godownLabel}
              {godown ? "" : s.godowns.length ? ` — ${s.godowns.join(", ")}` : ""}
            </p>
            <p className="mt-1 break-words font-mono text-sm text-slate-700 print:text-[9px]">{s.voucherNos.join(", ")}</p>
          </div>

          <div className={`grid gap-3 sm:grid-cols-2 print:gap-2 ${hasPackaging ? "lg:grid-cols-5 print:grid-cols-5" : "lg:grid-cols-4 print:grid-cols-4"}`}>
            <Card label="নির্বাচিত ব্যাচ" value={`${toBnDigits(s.count)} টি`} hint={rangeLabel} />
            <Card label="ব্যবহৃত কাঁচা ধান / কাঁচামাল" value={kg(s.inKg)} hint={`${mon(s.inKg)}${s.inBags > 0 ? ` · ${bags(s.inBags)}` : ""}`} />
            <Card label="মোট উৎপাদিত পণ্য" value={kg(s.outKg)} hint={bags(s.outBags)} />
            <Card label="গড় অপচয় / প্রসেস লস" value={`${formatNumber(s.lossPct)}%`} hint={kg(s.lossKg)} />
            {hasPackaging && <Card label="ব্যবহৃত প্যাকিং বস্তা" value={pieces(s.packagingQty)} hint={money(s.packagingCost)} />}
          </div>

          {s.nonWeightLines > 0 && <p className="text-sm font-semibold text-amber-700">{toBnDigits(s.nonWeightLines)} টি লাইনের একক ওজন নয়; পরিমাণ কেজি ধরে যোগ হয়েছে, তাই ফলন ও লস মিলিয়ে দেখুন।</p>}

          {/* ── 1. raw material */}
          <section id="batch-average-inputs">
            <h2 className="mb-2 text-base font-bold text-ink-900">১. ব্যবহৃত কাঁচামাল (ক্রয় হিসাব - FIFO)</h2>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="compact-print-table w-full border-collapse text-base">
                <thead className="bg-slate-50 text-sm">
                  <tr>
                    <th className={`${cell} text-left`}>কাঁচামাল</th>
                    <th className={`${cell} text-right`}>মোট পরিমাণ (কেজি)</th>
                    <th className={`${cell} text-right`}>বস্তা</th>
                    <th className={`${cell} text-right`}>গড় দর (মণ / বস্তা)</th>
                    <th className={`${cell} text-right`}>মোট ক্রয়মূল্য</th>
                  </tr>
                </thead>
                <tbody>
                  {s.inputs.map((r) => (
                    <tr key={r.productId}>
                      <td className={`${cell} font-semibold`}>{r.name}</td>
                      <td className={num_}>{kg(r.kg)}</td>
                      <td className={num_}>{bags(r.bags)}</td>
                      <td className={num_}>
                        {money(per(r.cost * KG_PER_MON, r.kg))} / মণ
                        {r.bags > 0 && <span className="block text-sm text-slate-500">({money(per(r.baggedCost, r.bags))} / বস্তা)</span>}
                      </td>
                      <td className={`${num_} font-semibold`}>{money(r.cost)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-bold">
                  <tr>
                    <td className={cell}>ব্যবহৃত মোট কাঁচা ধান / কাঁচামাল</td>
                    <td className={num_}>{kg(s.inKg)}</td>
                    <td className={num_}>{bags(s.inBags)}</td>
                    <td className={num_}>{money(per(s.rawCost * KG_PER_MON, s.inKg))} / মণ</td>
                    <td className={num_}>{money(s.rawCost)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {hasPackaging && (
            <section id="batch-average-packaging">
              <h2 className="mb-2 text-base font-bold text-ink-900">প্যাকিং বস্তা (পিস হিসাবে — ধানের ওজন, ফলন ও লসের বাইরে)</h2>
              <div className="overflow-x-auto print:overflow-visible">
                <table className="compact-print-table w-full border-collapse text-base">
                  <thead className="bg-slate-50 text-sm">
                    <tr>
                      <th className={`${cell} text-left`}>বস্তার নাম</th>
                      <th className={`${cell} text-right`}>পরিমাণ (পিস)</th>
                      <th className={`${cell} text-right`}>গড় দর / পিস</th>
                      <th className={`${cell} text-right`}>মোট খরচ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.packaging.map((r) => (
                      <tr key={r.productId}>
                        <td className={`${cell} font-semibold`}>{r.name}</td>
                        <td className={num_}>{pieces(r.qty)}</td>
                        <td className={num_}>{money(per(r.cost, r.qty))}</td>
                        <td className={`${num_} font-semibold`}>{money(r.cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 font-bold">
                    <tr>
                      <td className={cell}>মোট প্যাকিং বস্তা</td>
                      <td className={num_}>{pieces(s.packagingQty)}</td>
                      <td className={num_}>—</td>
                      <td className={num_}>{money(s.packagingCost)}</td>
                    </tr>
                    <tr>
                      <td className={cell} colSpan={3}>সর্বমোট ক্রয়মূল্য (কাঁচামাল + প্যাকিং বস্তা)</td>
                      <td className={num_}>{money(s.totalCost)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {/* ── 2. products and average yield */}
          <section id="batch-average-outputs">
            <h2 className="mb-2 text-base font-bold text-ink-900">২. উৎপাদিত পণ্য ও গড় ফলন হিসাব (বিক্রয় ও ফলন)</h2>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="compact-print-table w-full border-collapse text-base">
                <thead className="bg-slate-50 text-sm">
                  <tr>
                    <th className={`${cell} text-left`}>উৎপাদিত পণ্য</th>
                    <th className={`${cell} text-right`}>মোট পরিমাণ (কেজি ও বস্তা)</th>
                    <th className={`${cell} text-right`}>৭৫ কেজিতে গড় ফলন</th>
                    <th className={`${cell} text-right`}>৮০ কেজিতে গড় ফলন</th>
                    <th className={`${cell} text-right`}>গড় বিক্রয় দর (কেজি / বস্তা)</th>
                    <th className={`${cell} text-right`}>সম্ভাব্য বিক্রয় মূল্য</th>
                  </tr>
                </thead>
                <tbody>
                  {s.outputs.map((r) => (
                    <tr key={r.productId}>
                      <td className={`${cell} font-semibold`}>{r.name}</td>
                      <td className={num_}>
                        {kg(r.kg)}
                        {r.bags > 0 && <span className="block text-sm text-slate-500">{bags(r.bags)}</span>}
                      </td>
                      <td className={num_}>{kg(yieldOf(r.kg, 75))}</td>
                      <td className={num_}>{kg(yieldOf(r.kg, 80))}</td>
                      <td className={num_}>
                        {money(per(r.revenue, r.kg))} / কেজি
                        {r.bags > 0 && <span className="block text-sm text-slate-500">({money(per(r.baggedRevenue, r.bags))} / বস্তা)</span>}
                      </td>
                      <td className={`${num_} font-semibold`}>{money(r.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-bold">
                  <tr>
                    <td className={cell}>সর্বমোট উৎপাদিত পণ্য</td>
                    <td className={num_}>
                      {kg(s.outKg)}
                      {s.outBags > 0 && <span className="block text-sm">{bags(s.outBags)}</span>}
                    </td>
                    <td className={num_}>{kg(yieldOf(s.outKg, 75))}</td>
                    <td className={num_}>{kg(yieldOf(s.outKg, 80))}</td>
                    <td className={num_}>—</td>
                    <td className={num_}>{money(s.revenue)}</td>
                  </tr>
                  <tr>
                    <td className={cell}>অপচয় / প্রসেস লস</td>
                    <td className={num_}>{kg(s.lossKg)} ({formatNumber(s.lossPct)}%)</td>
                    <td className={num_}>{kg(yieldOf(s.lossKg, 75))}</td>
                    <td className={num_}>{kg(yieldOf(s.lossKg, 80))}</td>
                    <td className={num_}>—</td>
                    <td className={num_}>—</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* ── 3. profit / loss */}
          <section id="batch-average-profit" className="print:break-inside-avoid">
            <h2 className="mb-2 text-base font-bold text-ink-900">৩. নিট লাভ-ক্ষতি সারসংক্ষেপ</h2>
            <div className="grid gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2">
              <Card label="মোট উৎপাদিত পণ্যের সম্ভাব্য মূল্য" value={money(s.revenue)} hint="সর্বশেষ ৩ চালানের গড় দরে" />
              <Card label="(-) ব্যবহৃত কাঁচামালের মোট ক্রয়মূল্য" value={money(s.totalCost)} hint={hasPackaging ? `কাঁচামাল ${money(s.rawCost)} + বস্তা ${money(s.packagingCost)}` : "FIFO লটের প্রকৃত খরচ"} />
              <div className={`rounded-lg border-2 p-3 ${isProfit ? "border-emerald-500 bg-emerald-50" : "border-rose-500 bg-rose-50"}`}>
                <p className="text-sm font-bold text-slate-700">(=) প্রকৃত সম্ভাব্য নিট {isProfit ? "লাভ" : "ক্ষতি"}</p>
                <p className={`text-2xl font-black tabular-nums print:text-lg ${isProfit ? "text-emerald-700" : "text-rose-700"}`}>{money(s.profit)}</p>
                <p className="text-sm font-semibold text-slate-700">গড় মার্জিন: {formatNumber(s.marginPct)}% · প্রতি ব্যাচ গড়: {money(s.perBatchProfit)}</p>
              </div>
            </div>
          </section>
        </article>
      )}
    </>
  );
}

function Card({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-3">
      <p className="text-sm font-semibold text-slate-600">{label}</p>
      <p className="text-xl font-extrabold text-ink-900 tabular-nums print:text-sm">{value}</p>
      {hint && <p className="text-sm text-slate-500 print:text-[9px]">{hint}</p>}
    </div>
  );
}
