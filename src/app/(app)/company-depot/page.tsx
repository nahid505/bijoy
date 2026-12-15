import type { Metadata } from "next";
import Link from "next/link";
import { can, requirePermission } from "@/server/auth";
import { COMPANY_DEPOT_ACCESS } from "@/lib/permissions";
import { categoryLabel, entryDate, methodLabel } from "@/lib/company-depot";
import { formatMoney, getBengaliDateLabel, toBn } from "@/lib/format";
import { allowedPaymentAccounts } from "@/server/party-scope";
import { mainCashBalances } from "@/server/services/company-depot-ledger";
import { listCommissions, listExpenses, pendingTotals, periodSummary } from "@/server/services/company-depot";
import { AddButtons, type EntryKind } from "./entry-modal";
import { CdTabs, CdToolbar, PrintHeader, resolveRange, SignatureLines, SummaryCards, type RangeParams } from "./company-depot-ui";

export const metadata: Metadata = { title: "ডিপো কমিশন ও ব্যয় হিসাব" };

export default async function CompanyDepotDashboard({ searchParams }: { searchParams: Promise<RangeParams> }) {
  const ctx = await requirePermission(COMPANY_DEPOT_ACCESS.view);
  const range = resolveRange(await searchParams);
  const businessId = ctx.business.id;
  const scope = allowedPaymentAccounts(ctx);
  const [cashNow, pending, sum, commissions, expenses] = await Promise.all([
    mainCashBalances(businessId, scope),
    pendingTotals(businessId, scope),
    periodSummary(businessId, range.from, range.to, scope),
    listCommissions(businessId, range.from, range.to, scope),
    listExpenses(businessId, range.from, range.to, undefined, scope),
  ]);
  const kinds: EntryKind[] = can(ctx, COMPANY_DEPOT_ACCESS.entry) ? ["commission", "expense"] : [];
  const address = ctx.business.address ?? "";
  const latestCommissions = commissions.slice(-8).reverse();
  const latestExpenses = expenses.slice(-8).reverse();
  const th = "px-3 py-2.5 text-left print:px-1.5 print:py-1";
  const td = "px-3 py-2.5 print:px-1.5 print:py-1";

  return (
    <div className="space-y-5">
      <CdTabs active="/company-depot" ctx={ctx} />
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">ডিপো কমিশন ও ব্যয় হিসাব</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {ctx.business.name} · সময়কাল: <b className="text-ink-900">{range.label}</b>
          </p>
        </div>
        {kinds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <AddButtons kinds={kinds} />
          </div>
        )}
      </div>

      <CdToolbar basePath="/company-depot" range={range} title="ডিপো কমিশন ও ব্যয় হিসাব — সারসংক্ষেপ" businessName={ctx.business.name} businessAddress={address} fileName="company-depot-summary" />
      <PrintHeader businessName={ctx.business.name} businessAddress={address} title="ডিপো কমিশন ও ব্যয় হিসাব — সারসংক্ষেপ" subTitle={range.label} />

      <SummaryCards commission={formatMoney(sum.commission)} expense={formatMoney(sum.expense)} net={formatMoney(Math.abs(sum.net))} kind={sum.kind} resultLabel={sum.resultLabel} />

      <section className="no-print rounded-2xl border-2 border-sky-300 bg-sky-50 p-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-sky-900">🏦 {cashNow.restricted ? "আপনার নির্ধারিত ক্যাশ ব্যালেন্স" : "মূল ব্যবসার ক্যাশ ব্যালেন্স"} — {cashNow.cashName}</p>
            <p className={`mt-1 text-2xl font-extrabold sm:text-3xl ${cashNow.cash < 0 ? "text-red-700" : "text-sky-900"}`}>{formatMoney(cashNow.cash)}</p>
            <p className="mt-0.5 text-xs text-slate-600">অনুমোদিত কমিশন যোগ ও অনুমোদিত ব্যয় বিয়োগ হয়ে এই ক্যাশে প্রতিফলিত হয়। অপেক্ষমান লেনদেন এতে ধরা হয় না।</p>
          </div>
          <div className="text-right text-sm font-bold text-sky-900">
            {cashNow.mainCash && <p>মূল ক্যাশ ({cashNow.mainCash.name}): {formatMoney(cashNow.mainCash.balance)}</p>}
            {cashNow.banks.length > 0 && <p>ব্যাংক (মোট): {formatMoney(cashNow.bank)}</p>}
            <div className="mt-1.5 flex flex-wrap justify-end gap-2 text-xs">
              <Link href="/accounts/cash" prefetch={false} className="rounded-md border border-sky-300 bg-white px-2.5 py-1.5 text-sky-800 hover:bg-sky-100">ক্যাশ বুক →</Link>
              <Link href="/reports/daily-cash" prefetch={false} className="rounded-md border border-sky-300 bg-white px-2.5 py-1.5 text-sky-800 hover:bg-sky-100">দৈনিক জমা-খরচ →</Link>
            </div>
          </div>
        </div>
        {cashNow.banks.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 border-t border-sky-200 pt-2 text-xs text-slate-700">
            {cashNow.banks.map((b) => <span key={b.id}>{b.name}: <b>{formatMoney(b.balance)}</b></span>)}
          </div>
        )}
      </section>

      <Link href="/company-depot/pending" prefetch={false} className={`no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4 shadow-2xs transition ${pending.count > 0 ? "border-amber-400 bg-amber-50 hover:bg-amber-100" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
        <div>
          <p className="text-sm font-bold text-amber-900">⏳ অপেক্ষমান লেনদেন (অনুমোদনের অপেক্ষায়)</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-800 sm:text-3xl">{toBn(pending.count)}টি</p>
          <p className="mt-0.5 text-xs text-slate-600">এগুলো উপরের কমিশন আয়, ব্যয় ও নিট লাভ-ক্ষতির হিসাবে যোগ হয়নি। সব তারিখের অপেক্ষমান লেনদেন এখানে ধরা হয়েছে।</p>
        </div>
        <div className="text-right text-sm font-bold">
          <p className="text-emerald-700">কমিশন: {toBn(pending.commissionCount)}টি · {formatMoney(pending.commission)}</p>
          <p className="text-rose-700">ব্যয়: {toBn(pending.expenseCount)}টি · {formatMoney(pending.expense)}</p>
          <p className="mt-1 text-xs text-brand-700">দেখুন ও অনুমোদন করুন →</p>
        </div>
      </Link>

      <section>
        <h2 className="mb-2 text-base font-bold text-ink-900">খাতভিত্তিক ব্যয়</h2>
        <div className="overflow-x-auto rounded-xl border border-rule bg-white shadow-2xs print:rounded-none print:border-black print:shadow-none">
          <table className="w-full text-sm rented-mill-report-table">
            <thead>
              <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200">
                <th className={th}>খরচের খাত</th>
                <th className={`${th} text-right`}>এন্ট্রি সংখ্যা</th>
                <th className={`${th} text-right`}>মোট ব্যয় (টাকা)</th>
                <th className={`${th} text-right`}>ব্যয়ের অংশ (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sum.byCategory.map((c) => (
                <tr key={c.key}>
                  <td className={`${td} font-semibold text-ink-900`}>{c.icon} {c.label}</td>
                  <td className={`${td} text-right`}>{toBn(c.count)}</td>
                  <td className={`${td} text-right font-bold text-rose-700 print:text-black`}>{formatMoney(c.amount)}</td>
                  <td className={`${td} text-right text-slate-600`}>{sum.expense > 0 ? toBn((Math.round((c.amount / sum.expense) * 1000) / 10).toFixed(1)) : toBn("0.0")}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rule bg-slate-100 font-bold print:bg-slate-200">
                <td className={td}>মোট ব্যয়</td>
                <td className={`${td} text-right`}>{toBn(sum.expenseCount)}</td>
                <td className={`${td} text-right text-rose-700 print:text-black`}>{formatMoney(sum.expense)}</td>
                <td className={`${td} text-right`}>{toBn("100.0")}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2 print:block print:space-y-5">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-base font-bold text-ink-900">সর্বশেষ কমিশন এন্ট্রি</h2>
            <Link href={`/company-depot/commissions?from=${range.from}&to=${range.to}`} prefetch={false} className="no-print text-xs font-bold text-brand-700 hover:underline">সব দেখুন →</Link>
          </div>
          <div className="overflow-x-auto rounded-xl border border-rule bg-white shadow-2xs print:rounded-none print:border-black print:shadow-none">
            <table className="w-full text-sm rented-mill-report-table">
              <thead>
                <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200">
                  <th className={th}>তারিখ</th>
                  <th className={th}>রেফারেন্স / মাধ্যম</th>
                  <th className={`${th} text-right`}>পরিমাণ (টাকা)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {latestCommissions.length === 0 ? (
                  <tr><td colSpan={3} className="px-3 py-8 text-center text-slate-400">এই সময়ে কোনো কমিশন এন্ট্রি নেই।</td></tr>
                ) : (
                  latestCommissions.map((c) => (
                    <tr key={c.id}>
                      <td className={td}>{getBengaliDateLabel(entryDate(c.day))}</td>
                      <td className={td}>{c.reference || "—"} <span className="text-xs text-slate-500">({methodLabel(c.method)})</span></td>
                      <td className={`${td} text-right font-bold text-emerald-700 print:text-black`}>{formatMoney(c.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-base font-bold text-ink-900">সর্বশেষ ব্যয় এন্ট্রি</h2>
            <Link href={`/company-depot/expenses?from=${range.from}&to=${range.to}`} prefetch={false} className="no-print text-xs font-bold text-brand-700 hover:underline">সব দেখুন →</Link>
          </div>
          <div className="overflow-x-auto rounded-xl border border-rule bg-white shadow-2xs print:rounded-none print:border-black print:shadow-none">
            <table className="w-full text-sm rented-mill-report-table">
              <thead>
                <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200">
                  <th className={th}>তারিখ</th>
                  <th className={th}>খাত / নোট</th>
                  <th className={`${th} text-right`}>পরিমাণ (টাকা)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {latestExpenses.length === 0 ? (
                  <tr><td colSpan={3} className="px-3 py-8 text-center text-slate-400">এই সময়ে কোনো ব্যয় এন্ট্রি নেই।</td></tr>
                ) : (
                  latestExpenses.map((e) => (
                    <tr key={e.id}>
                      <td className={td}>{getBengaliDateLabel(entryDate(e.day))}</td>
                      <td className={td}>{categoryLabel(e.category)}{e.note ? <span className="text-xs text-slate-500"> — {e.note}</span> : null}</td>
                      <td className={`${td} text-right font-bold text-rose-700 print:text-black`}>{formatMoney(e.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <SignatureLines />
    </div>
  );
}
