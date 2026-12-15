import type { Metadata } from "next";
import { allowedPaymentAccounts } from "@/server/party-scope";
import { requirePermission } from "@/server/auth";
import { COMPANY_DEPOT_ACCESS } from "@/lib/permissions";
import { categoryLabel, entryDate, methodLabel } from "@/lib/company-depot";
import { formatMoney, getBengaliDateLabel, toBn } from "@/lib/format";
import { listCommissions, listExpenses, periodSummary } from "@/server/services/company-depot";
import { CdTabs, CdToolbar, PrintHeader, resolveRange, SignatureLines, SummaryCards, type RangeParams } from "../../company-depot-ui";

export const metadata: Metadata = { title: "কমিশন বনাম ব্যয় লাভ-ক্ষতি রিপোর্ট" };

export default async function ProfitLossReportPage({ searchParams }: { searchParams: Promise<RangeParams> }) {
  const ctx = await requirePermission(COMPANY_DEPOT_ACCESS.view);
  const range = resolveRange(await searchParams);
  const businessId = ctx.business.id;
  const scope = allowedPaymentAccounts(ctx);
  const [sum, commissions, expenses] = await Promise.all([
    periodSummary(businessId, range.from, range.to, scope),
    listCommissions(businessId, range.from, range.to, scope),
    listExpenses(businessId, range.from, range.to, undefined, scope),
  ]);
  const address = ctx.business.address ?? "";
  const title = "কমিশন বনাম ব্যয় লাভ-ক্ষতি রিপোর্ট";
  const th = "px-3 py-2.5 text-left print:px-1.5 print:py-1";
  const td = "px-3 py-2.5 print:px-1.5 print:py-1";
  const head = "border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200";
  const box = "overflow-x-auto rounded-xl border border-rule bg-white shadow-2xs print:rounded-none print:border-black print:shadow-none";
  const verdict = sum.kind === "profit" ? `কমিশন আয় ব্যয়ের চেয়ে ${formatMoney(sum.net)} বেশি — নিট লাভ` : sum.kind === "loss" ? `ব্যয় কমিশন আয়ের চেয়ে ${formatMoney(Math.abs(sum.net))} বেশি — নিট ক্ষতি` : "কমিশন আয় ও ব্যয় সমান — লাভ বা ক্ষতি নেই";

  return (
    <div className="space-y-5">
      <CdTabs active="/company-depot/reports/profit-loss" ctx={ctx} />
      <div className="no-print">
        <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">{title}</h1>
        <p className="mt-0.5 text-sm text-slate-500">{ctx.business.name} · সময়কাল: <b className="text-ink-900">{range.label}</b></p>
      </div>

      <CdToolbar basePath="/company-depot/reports/profit-loss" range={range} title={title} businessName={ctx.business.name} businessAddress={address} fileName="company-depot-profit-loss" />
      <PrintHeader businessName={ctx.business.name} businessAddress={address} title={title} subTitle={range.label} />

      <SummaryCards commission={formatMoney(sum.commission)} expense={formatMoney(sum.expense)} net={formatMoney(Math.abs(sum.net))} kind={sum.kind} resultLabel={sum.resultLabel} />
      <p className={`rounded-xl border px-4 py-3 text-sm font-bold ${sum.kind === "profit" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : sum.kind === "loss" ? "border-red-300 bg-red-50 text-red-900" : "border-slate-300 bg-slate-50 text-slate-800"} print:border-black print:bg-white print:text-black`}>
        {verdict}
      </p>

      <section>
        <h2 className="mb-2 text-base font-bold text-ink-900">লাভ-ক্ষতি বিবরণী</h2>
        <div className={box}>
          <table className="w-full text-sm rented-mill-report-table">
            <thead>
              <tr className={head}>
                <th className={th}>বিবরণ</th>
                <th className={`${th} text-right`}>এন্ট্রি সংখ্যা</th>
                <th className={`${th} text-right`}>টাকা</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-emerald-50/50 print:bg-white">
                <td className={`${td} font-bold text-emerald-800 print:text-black`}>আয়: কোম্পানি থেকে প্রাপ্ত কমিশন</td>
                <td className={`${td} text-right`}>{toBn(sum.commissionCount)}</td>
                <td className={`${td} text-right font-bold text-emerald-700 print:text-black`}>{formatMoney(sum.commission)}</td>
              </tr>
              {sum.byCategory.map((c) => (
                <tr key={c.key}>
                  <td className={`${td} pl-6`}>ব্যয়: {c.label}</td>
                  <td className={`${td} text-right`}>{toBn(c.count)}</td>
                  <td className={`${td} text-right font-semibold text-rose-700 print:text-black`}>{formatMoney(c.amount)}</td>
                </tr>
              ))}
              <tr className="bg-rose-50/50 font-bold print:bg-white">
                <td className={`${td} text-rose-800 print:text-black`}>মোট ব্যয়</td>
                <td className={`${td} text-right`}>{toBn(sum.expenseCount)}</td>
                <td className={`${td} text-right text-rose-700 print:text-black`}>{formatMoney(sum.expense)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rule bg-slate-100 text-base font-extrabold print:bg-slate-200">
                <td className={td} colSpan={2}>{sum.resultLabel} (কমিশন আয় − মোট ব্যয়)</td>
                <td className={`${td} text-right ${sum.kind === "profit" ? "text-emerald-700" : sum.kind === "loss" ? "text-red-700" : ""} print:text-black`}>{formatMoney(Math.abs(sum.net))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-base font-bold text-ink-900">কমিশন এন্ট্রির বিস্তারিত</h2>
        <div className={box}>
          <table className="w-full text-sm rented-mill-report-table">
            <thead>
              <tr className={head}>
                <th className={`${th} w-14 text-center`}>ক্রমিক</th>
                <th className={th}>তারিখ</th>
                <th className={th}>রেফারেন্স / বিল / পিরিয়ড</th>
                <th className={th}>মাধ্যম</th>
                <th className={`${th} text-right`}>পরিমাণ (টাকা)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {commissions.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400">এই সময়ে কোনো কমিশন এন্ট্রি নেই।</td></tr>
              ) : (
                commissions.map((c, i) => (
                  <tr key={c.id}>
                    <td className={`${td} text-center text-slate-600`}>{toBn(i + 1)}</td>
                    <td className={td}>{getBengaliDateLabel(entryDate(c.day))}</td>
                    <td className={td}>{c.reference || c.note || "—"}</td>
                    <td className={td}>{methodLabel(c.method)}</td>
                    <td className={`${td} text-right font-bold text-emerald-700 print:text-black`}>{formatMoney(c.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rule bg-slate-100 font-bold print:bg-slate-200">
                <td colSpan={4} className={`${td} text-right`}>মোট কমিশন আয়:</td>
                <td className={`${td} text-right text-emerald-700 print:text-black`}>{formatMoney(sum.commission)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-base font-bold text-ink-900">ব্যয় এন্ট্রির বিস্তারিত</h2>
        <div className={box}>
          <table className="w-full text-sm rented-mill-report-table">
            <thead>
              <tr className={head}>
                <th className={`${th} w-14 text-center`}>ক্রমিক</th>
                <th className={th}>তারিখ</th>
                <th className={th}>খরচের খাত</th>
                <th className={th}>নোট</th>
                <th className={th}>মাধ্যম</th>
                <th className={`${th} text-right`}>পরিমাণ (টাকা)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.length === 0 ? (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">এই সময়ে কোনো ব্যয় এন্ট্রি নেই।</td></tr>
              ) : (
                expenses.map((e, i) => (
                  <tr key={e.id}>
                    <td className={`${td} text-center text-slate-600`}>{toBn(i + 1)}</td>
                    <td className={td}>{getBengaliDateLabel(entryDate(e.day))}</td>
                    <td className={`${td} font-semibold`}>{categoryLabel(e.category)}</td>
                    <td className={`${td} text-slate-600`}>{e.note || "—"}</td>
                    <td className={td}>{methodLabel(e.method)}</td>
                    <td className={`${td} text-right font-bold text-rose-700 print:text-black`}>{formatMoney(e.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rule bg-slate-100 font-bold print:bg-slate-200">
                <td colSpan={5} className={`${td} text-right`}>মোট ব্যয়:</td>
                <td className={`${td} text-right text-rose-700 print:text-black`}>{formatMoney(sum.expense)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      <SignatureLines />
    </div>
  );
}
