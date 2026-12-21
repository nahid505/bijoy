import type { Metadata } from "next";
import Link from "next/link";
import { allowedPaymentAccounts } from "@/server/party-scope";
import { can, requirePermission } from "@/server/auth";
import { COMPANY_DEPOT_ACCESS } from "@/lib/permissions";
import { categoryLabel, entryDate, EXPENSE_CATEGORIES, methodLabel } from "@/lib/company-depot";
import { formatMoney, getBengaliDateLabel, toBn } from "@/lib/format";
import { listExpenses } from "@/server/services/company-depot";
import { AddButtons, RowActions } from "../entry-modal";
import { CdTabs, CdToolbar, PrintHeader, resolveRange, SignatureLines, type RangeParams } from "../company-depot-ui";
import { canUnlock, isApproved } from "@/lib/entry-lock";

export const metadata: Metadata = { title: "ব্যয় এন্ট্রি — ডিপো কমিশন ও ব্যয় হিসাব" };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<RangeParams & { category?: string }> }) {
  const ctx = await requirePermission(COMPANY_DEPOT_ACCESS.view);
  const sp = await searchParams;
  const range = resolveRange(sp);
  const category = EXPENSE_CATEGORIES.some((c) => c.key === sp.category) ? sp.category! : "";
  const rows = await listExpenses(ctx.business.id, range.from, range.to, category || undefined, allowedPaymentAccounts(ctx));
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const canEntry = can(ctx, COMPANY_DEPOT_ACCESS.entry);
  const canManage = can(ctx, COMPANY_DEPOT_ACCESS.manage);
  const address = ctx.business.address ?? "";
  const th = "px-3 py-2.5 text-left print:px-1.5 print:py-1";
  const td = "px-3 py-2.5 print:px-1.5 print:py-1";
  const href = (cat: string) => `/company-depot/expenses?${new URLSearchParams({ from: range.from, to: range.to, ...(cat ? { category: cat } : {}) })}`;

  return (
    <div className="space-y-5">
      <CdTabs active="/company-depot/expenses" ctx={ctx} />
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">ব্যয় এন্ট্রি</h1>
          <p className="mt-0.5 text-sm text-slate-500">গাড়ি, ড্রাইভার, লেবার ও অন্যান্য ডিপো ব্যয় · সময়কাল: <b className="text-ink-900">{range.label}</b></p>
        </div>
        {canEntry && (
          <div className="flex flex-wrap gap-2">
            <AddButtons kinds={["expense"]} />
          </div>
        )}
      </div>

      <CdToolbar basePath="/company-depot/expenses" range={range} extra={category ? { category } : undefined} title="ব্যয় এন্ট্রি তালিকা" businessName={ctx.business.name} businessAddress={address} fileName="company-depot-expenses" />

      <div className="no-print flex flex-wrap items-center gap-1.5 rounded-xl border border-rule bg-slate-50 p-2.5">
        <span className="mr-1 text-xs font-bold text-slate-600">খাত:</span>
        <Link href={href("")} prefetch={false} className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${!category ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"}`}>সকল খাত</Link>
        {EXPENSE_CATEGORIES.map((c) => (
          <Link key={c.key} href={href(c.key)} prefetch={false} className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${category === c.key ? "bg-brand-600 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"}`}>
            {c.icon} {c.label}
          </Link>
        ))}
      </div>

      <PrintHeader businessName={ctx.business.name} businessAddress={address} title={category ? `ডিপো ব্যয়ের তালিকা — ${categoryLabel(category)}` : "ডিপো ব্যয়ের তালিকা"} subTitle={range.label} />

      <section>
        <h2 className="sr-only">ব্যয় এন্ট্রি</h2>
        <div className="overflow-x-auto rounded-xl border border-rule bg-white shadow-2xs print:rounded-none print:border-black print:shadow-none">
          <table className="w-full text-sm rented-mill-report-table">
            <thead>
              <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200">
                <th className={`${th} w-14 text-center`}>ক্রমিক</th>
                <th className={th}>তারিখ</th>
                <th className={th}>খরচের খাত</th>
                <th className={th}>মাধ্যম</th>
                <th className={th}>নোট</th>
                <th className={`${th} text-right`}>পরিমাণ (টাকা)</th>
                <th className={`${th} no-print text-center`}>একশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={7} className="px-3 py-12 text-center text-slate-400">নির্বাচিত সময়ে কোনো ব্যয় এন্ট্রি নেই।</td></tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className={`${td} text-center font-semibold text-slate-600`}>{toBn(i + 1)}</td>
                    <td className={td}>{getBengaliDateLabel(entryDate(r.day))}</td>
                    <td className={`${td} font-bold text-ink-900`}>{categoryLabel(r.category)}</td>
                    <td className={td}>{methodLabel(r.method)}</td>
                    <td className={`${td} text-slate-600`}>{r.note || "—"}</td>
                    <td className={`${td} text-right font-bold text-rose-700 print:text-black`}>{formatMoney(r.amount)}</td>
                      <td className={`${td} no-print`}>
                        <RowActions locked={isApproved(r)} canManage={canManage} canUnlock={canUnlock(ctx)} kind="expense" entry={{ id: r.id, day: r.day, amount: r.amount, method: r.method, bankAccountId: r.bankAccountId, note: r.note, category: r.category }} />
                      </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rule bg-slate-100 font-bold print:bg-slate-200">
                <td colSpan={5} className={`${td} text-right`}>{category ? `মোট ব্যয় (${categoryLabel(category)})` : "মোট ব্যয়"} ({toBn(rows.length)}টি এন্ট্রি):</td>
                <td className={`${td} text-right text-base text-rose-700 print:text-black`}>{formatMoney(total)}</td>
                <td className="no-print" />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      <SignatureLines />
    </div>
  );
}
