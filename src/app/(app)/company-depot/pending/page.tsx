import type { Metadata } from "next";
import Link from "next/link";
import { allowedPaymentAccounts } from "@/server/party-scope";
import { can, requirePermission } from "@/server/auth";
import { COMPANY_DEPOT_ACCESS } from "@/lib/permissions";
import { categoryLabel, entryDate, methodLabel } from "@/lib/company-depot";
import { formatMoney, getBengaliDateLabel, toBn } from "@/lib/format";
import { addDays, todayDhaka } from "@/lib/rented-mill-range";
import { listPending, pendingTotals, rejectedCount } from "@/server/services/company-depot";
import { RowActions, ReviewActions } from "../entry-modal";
import { CdTabs, CdToolbar, PrintHeader, resolveRange, SignatureLines, type RangeParams } from "../company-depot-ui";

export const metadata: Metadata = { title: "অপেক্ষমান লেনদেন — ডিপো কমিশন ও ব্যয় হিসাব" };

export default async function PendingPage({ searchParams }: { searchParams: Promise<RangeParams & { status?: string }> }) {
  const ctx = await requirePermission(COMPANY_DEPOT_ACCESS.view);
  const sp = await searchParams;
  const businessId = ctx.business.id;
  const scope = allowedPaymentAccounts(ctx);
  const status = sp.status === "REJECTED" ? "REJECTED" : "PENDING";
  const totals = await pendingTotals(businessId, scope);
  // without a chosen range the list covers every waiting entry, so nothing hides behind today's date
  const today = todayDhaka();
  const hasRange = !!(sp.from || sp.to || sp.date);
  const range = resolveRange(hasRange ? sp : { from: status === "REJECTED" ? addDays(today, -90) : (totals.first ?? today), to: status === "REJECTED" ? today : (totals.last && totals.last > today ? totals.last : today) });
  const [rows, rejected] = await Promise.all([listPending(businessId, range.from, range.to, status, scope), rejectedCount(businessId, scope)]);
  const canApprove = can(ctx, COMPANY_DEPOT_ACCESS.approve);
  const canManage = can(ctx, COMPANY_DEPOT_ACCESS.manage);
  const canEntry = can(ctx, COMPANY_DEPOT_ACCESS.entry);
  const address = ctx.business.address ?? "";
  const commissionTotal = rows.filter((r) => r.kind === "commission").reduce((s, r) => s + r.amount, 0);
  const expenseTotal = rows.filter((r) => r.kind === "expense").reduce((s, r) => s + r.amount, 0);
  const title = status === "PENDING" ? "অপেক্ষমান লেনদেন" : "বাতিল হওয়া লেনদেন";
  const th = "px-3 py-2.5 text-left print:px-1.5 print:py-1";
  const td = "px-3 py-2.5 print:px-1.5 print:py-1";
  const extra = status === "REJECTED" ? { status } : undefined;
  const showActions = canApprove || canManage || canEntry;

  return (
    <div className="space-y-5">
      <CdTabs active="/company-depot/pending" ctx={ctx} />
      <div className="no-print">
        <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">{title}</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {status === "PENDING" ? "হিসাবরক্ষকের জমা দেওয়া এন্ট্রি — অনুমোদনের আগে এগুলো কমিশন আয়, ব্যয়, ব্যালেন্স ও লাভ-ক্ষতির হিসাবে যোগ হয় না।" : "মালিক যেগুলো বাতিল করেছেন। হিসাবরক্ষক সংশোধন করে আবার পাঠালে এগুলো আবার অপেক্ষমান তালিকায় যাবে।"} · সময়কাল: <b className="text-ink-900">{range.label}</b>
        </p>
      </div>

      <div className="no-print grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-bold text-amber-900">⏳ মোট অপেক্ষমান (সব তারিখ)</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-800">{toBn(totals.count)}টি</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-white p-4">
          <p className="text-sm font-bold text-slate-600">অপেক্ষমান কমিশন</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">{formatMoney(totals.commission)}</p>
          <p className="text-xs text-slate-500">{toBn(totals.commissionCount)}টি এন্ট্রি</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-white p-4">
          <p className="text-sm font-bold text-slate-600">অপেক্ষমান ব্যয়</p>
          <p className="mt-1 text-2xl font-extrabold text-rose-700">{formatMoney(totals.expense)}</p>
          <p className="text-xs text-slate-500">{toBn(totals.expenseCount)}টি এন্ট্রি</p>
        </div>
      </div>

      <div className="no-print flex flex-wrap gap-1.5">
        <Link href="/company-depot/pending" prefetch={false} className={`rounded-lg px-3.5 py-2 text-sm font-bold ${status === "PENDING" ? "bg-amber-500 text-white" : "border border-rule bg-white text-ink-700 hover:bg-ink-50"}`}>⏳ অপেক্ষমান ({toBn(totals.count)})</Link>
        <Link href="/company-depot/pending?status=REJECTED" prefetch={false} className={`rounded-lg px-3.5 py-2 text-sm font-bold ${status === "REJECTED" ? "bg-red-600 text-white" : "border border-rule bg-white text-ink-700 hover:bg-ink-50"}`}>✖ বাতিল হওয়া ({toBn(rejected)})</Link>
      </div>

      <CdToolbar basePath="/company-depot/pending" range={range} extra={extra} title={title} businessName={ctx.business.name} businessAddress={address} fileName="company-depot-pending" />
      <PrintHeader businessName={ctx.business.name} businessAddress={address} title={title} subTitle={range.label} />

      <section>
        <h2 className="sr-only">{title}</h2>
        <div className="overflow-x-auto rounded-xl border border-rule bg-white shadow-2xs print:rounded-none print:border-black print:shadow-none">
          <table className="w-full text-sm rented-mill-report-table">
            <thead>
              <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200">
                <th className={`${th} w-14 text-center`}>ক্রমিক</th>
                <th className={th}>তারিখ</th>
                <th className={th}>খাত</th>
                <th className={th}>নোট / রেফারেন্স</th>
                <th className={th}>এন্ট্রিকারী</th>
                {status === "REJECTED" && <th className={th}>বাতিলের কারণ</th>}
                <th className={`${th} text-right`}>পরিমাণ (টাকা)</th>
                {showActions && <th className={`${th} no-print text-center`}>একশন</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={showActions ? 8 : 7} className="px-3 py-12 text-center text-slate-400">{status === "PENDING" ? "কোনো অপেক্ষমান লেনদেন নেই।" : "নির্বাচিত সময়ে কোনো বাতিল লেনদেন নেই।"}</td></tr>
              ) : (
                rows.map((r, i) => {
                  const own = r.createdById === ctx.user.id;
                  const mayEdit = canManage || (canEntry && own);
                  return (
                    <tr key={`${r.kind}-${r.id}`} className="hover:bg-slate-50/60">
                      <td className={`${td} text-center font-semibold text-slate-600`}>{toBn(i + 1)}</td>
                      <td className={td}>{getBengaliDateLabel(entryDate(r.day))}</td>
                      <td className={`${td} font-bold ${r.kind === "commission" ? "text-emerald-700" : "text-rose-700"} print:text-black`}>{r.kind === "commission" ? "💰 কমিশন" : categoryLabel(r.category)}</td>
                      <td className={`${td} text-slate-700`}>{[r.reference, r.note].filter(Boolean).join(" — ") || "—"} <span className="text-xs text-slate-500">({methodLabel(r.method)})</span></td>
                      <td className={`${td} font-medium`}>{r.createdByName}</td>
                      {status === "REJECTED" && <td className={`${td} text-red-700 print:text-black`}>{r.reviewNote || "—"}{r.reviewedByName ? <span className="block text-xs text-slate-500">বাতিল করেছেন: {r.reviewedByName}</span> : null}</td>}
                      <td className={`${td} text-right font-bold ${r.kind === "commission" ? "text-emerald-700" : "text-rose-700"} print:text-black`}>{formatMoney(r.amount)}</td>
                      {showActions && (
                        <td className={`${td} no-print`}>
                          <div className="flex flex-col items-center gap-1.5">
                            {canApprove && status === "PENDING" && <ReviewActions kind={r.kind} id={r.id} />}
                            {mayEdit && <RowActions kind={r.kind} entry={{ id: r.id, day: r.day, amount: r.amount, method: r.method, bankAccountId: r.bankAccountId, note: r.note, reference: r.reference, category: r.kind === "expense" ? r.category : undefined }} />}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rule bg-slate-100 font-bold print:bg-slate-200">
                <td colSpan={status === "REJECTED" ? 6 : 5} className={`${td} text-right`}>কমিশন {formatMoney(commissionTotal)} · ব্যয় {formatMoney(expenseTotal)} ({toBn(rows.length)}টি এন্ট্রি):</td>
                <td className={`${td} text-right`}>{formatMoney(commissionTotal + expenseTotal)}</td>
                {showActions && <td className="no-print" />}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      <SignatureLines />
    </div>
  );
}
