import type { Metadata } from "next";
import { allowedPaymentAccounts } from "@/server/party-scope";
import { can, requirePermission } from "@/server/auth";
import { COMPANY_DEPOT_ACCESS } from "@/lib/permissions";
import { entryDate, methodLabel } from "@/lib/company-depot";
import { formatMoney, getBengaliDateLabel, toBn } from "@/lib/format";
import { listCommissions } from "@/server/services/company-depot";
import { AddButtons, RowActions } from "../entry-modal";
import { CdTabs, CdToolbar, PrintHeader, resolveRange, SignatureLines, type RangeParams } from "../company-depot-ui";
import { canUnlock, isApproved } from "@/lib/entry-lock";

export const metadata: Metadata = { title: "কমিশন এন্ট্রি — ডিপো কমিশন ও ব্যয় হিসাব" };

export default async function CommissionsPage({ searchParams }: { searchParams: Promise<RangeParams> }) {
  const ctx = await requirePermission(COMPANY_DEPOT_ACCESS.view);
  const range = resolveRange(await searchParams);
  const rows = await listCommissions(ctx.business.id, range.from, range.to, allowedPaymentAccounts(ctx));
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const canEntry = can(ctx, COMPANY_DEPOT_ACCESS.entry);
  const canManage = can(ctx, COMPANY_DEPOT_ACCESS.manage);
  const address = ctx.business.address ?? "";
  const th = "px-3 py-2.5 text-left print:px-1.5 print:py-1";
  const td = "px-3 py-2.5 print:px-1.5 print:py-1";

  return (
    <div className="space-y-5">
      <CdTabs active="/company-depot/commissions" ctx={ctx} />
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">কমিশন এন্ট্রি</h1>
          <p className="mt-0.5 text-sm text-slate-500">কোম্পানি থেকে প্রাপ্ত কমিশন · সময়কাল: <b className="text-ink-900">{range.label}</b></p>
        </div>
        {canEntry && (
          <div className="flex flex-wrap gap-2">
            <AddButtons kinds={["commission"]} />
          </div>
        )}
      </div>

      <CdToolbar basePath="/company-depot/commissions" range={range} title="কমিশন এন্ট্রি তালিকা" businessName={ctx.business.name} businessAddress={address} fileName="company-depot-commissions" />
      <PrintHeader businessName={ctx.business.name} businessAddress={address} title="কোম্পানি থেকে প্রাপ্ত কমিশনের তালিকা" subTitle={range.label} />

      <section>
        <h2 className="sr-only">কমিশন এন্ট্রি</h2>
        <div className="overflow-x-auto rounded-xl border border-rule bg-white shadow-2xs print:rounded-none print:border-black print:shadow-none">
          <table className="w-full text-sm rented-mill-report-table">
            <thead>
              <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200">
                <th className={`${th} w-14 text-center`}>ক্রমিক</th>
                <th className={th}>তারিখ</th>
                <th className={th}>রেফারেন্স / বিল / পিরিয়ড</th>
                <th className={th}>মাধ্যম</th>
                <th className={th}>নোট</th>
                <th className={`${th} text-right`}>পরিমাণ (টাকা)</th>
                <th className={`${th} no-print text-center`}>একশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={7} className="px-3 py-12 text-center text-slate-400">নির্বাচিত সময়ে কোনো কমিশন এন্ট্রি নেই।</td></tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className={`${td} text-center font-semibold text-slate-600`}>{toBn(i + 1)}</td>
                    <td className={td}>{getBengaliDateLabel(entryDate(r.day))}</td>
                    <td className={`${td} font-medium text-ink-900`}>{r.reference || "—"}</td>
                    <td className={td}>{methodLabel(r.method)}</td>
                    <td className={`${td} text-slate-600`}>{r.note || "—"}</td>
                    <td className={`${td} text-right font-bold text-emerald-700 print:text-black`}>{formatMoney(r.amount)}</td>
                      <td className={`${td} no-print`}>
                        <RowActions locked={isApproved(r)} canManage={canManage} canUnlock={canUnlock(ctx)} kind="commission" entry={{ id: r.id, day: r.day, amount: r.amount, method: r.method, bankAccountId: r.bankAccountId, note: r.note, reference: r.reference }} />
                      </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rule bg-slate-100 font-bold print:bg-slate-200">
                <td colSpan={5} className={`${td} text-right`}>মোট কমিশন আয় ({toBn(rows.length)}টি এন্ট্রি):</td>
                <td className={`${td} text-right text-base text-emerald-700 print:text-black`}>{formatMoney(total)}</td>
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
