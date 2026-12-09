"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { NumericField } from "@/components/numeric-field";
import { approvePayrollAction, cancelPayrollAction, payManyAction } from "@/server/actions/rented-mill-hr";
import { maxAdvanceDeduction, round2, type PayCycle } from "@/lib/rented-mill-hr-calc";
import type { SheetRow } from "@/server/services/rented-mill-hr";
import { toBn } from "@/lib/format";

const money = (n: number) => `৳${toBn(round2(n))}`;
const field = "w-28 rounded-lg border border-rule bg-white px-2 py-1.5 text-right text-sm font-bold text-ink-900";

export function PayrollSheet({ cycle, from, to, rows, canPay }: { cycle: PayCycle; from: string; to: string; rows: SheetRow[]; canPay: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [deduct, setDeduct] = useState<Record<string, number | "">>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});

  const dedOf = (r: SheetRow) => {
    const max = maxAdvanceDeduction(r.gross, r.advanceOutstanding);
    const v = deduct[r.employeeId];
    return v === undefined || v === "" ? max : Math.min(max, v);
  };
  const netOf = (r: SheetRow) => round2(r.gross - dedOf(r));
  const payable = rows.filter((r) => r.gross > 0);
  const totals = rows.reduce((t, r) => ({ gross: t.gross + r.gross, ded: t.ded + dedOf(r), net: t.net + netOf(r), adv: t.adv + r.advanceOutstanding }), { gross: 0, ded: 0, net: 0, adv: 0 });

  function pay(list: SheetRow[]) {
    if (list.length === 0) return setMsg({ ok: false, text: "পরিশোধযোগ্য কেউ নেই।" });
    const sum = list.reduce((s, r) => s + netOf(r), 0);
    if (!confirm(`${toBn(list.length)} জনকে মোট ${money(sum)} নিট পরিশোধ করবেন? এটি মিলের খরচে যুক্ত হবে।`)) return;
    start(async () => {
      const r = await payManyAction(list.map((x) => ({ employeeId: x.employeeId, cycle, from, to, advanceDeduct: dedOf(x) })));
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) {
        setPicked({});
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      {msg && <div className={`no-print rounded-lg p-3 text-sm font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</div>}
      <div className="overflow-x-auto rounded-xl border border-rule bg-white print:overflow-visible print:border-black">
        <table className="w-full min-w-[980px] text-left text-sm print:min-w-0 print:text-[10.5px]">
          <thead>
            <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200">
              {canPay && <th className="no-print w-8 px-2 py-2.5 print:hidden"><input type="checkbox" checked={payable.length > 0 && payable.every((r) => picked[r.employeeId])} onChange={(e) => setPicked(Object.fromEntries(payable.map((r) => [r.employeeId, e.target.checked])))} /></th>}
              <th className="px-3 py-2.5">ক্রম</th>
              <th className="px-3 py-2.5">নাম / পদবি</th>
              <th className="px-3 py-2.5 text-right">হাজিরা (উ/অ/ছু/অনু)</th>
              <th className="px-3 py-2.5 text-right">পেইড দিন</th>
              <th className="px-3 py-2.5 text-right">OT ঘণ্টা</th>
              <th className="px-3 py-2.5 text-right">মোট মজুরি</th>
              <th className="px-3 py-2.5 text-right">বকেয়া অগ্রিম</th>
              <th className="px-3 py-2.5 text-right">অগ্রিম কর্তন</th>
              <th className="px-3 py-2.5 text-right">নিট প্রদেয়</th>
              <th className="hidden px-3 py-2.5 print:table-cell">স্বাক্ষর</th>
              {canPay && <th className="no-print px-3 py-2.5 print:hidden">পরিশোধ</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && <tr><td colSpan={12} className="py-10 text-center text-slate-400">এই পে-সাইকেলের কোনো সক্রিয় কর্মী/লেবার নেই।</td></tr>}
            {rows.map((r, i) => {
              const missing = cycle !== "DAILY" && r.markedDays < r.periodDays;
              return (
                <tr key={r.employeeId}>
                  {canPay && <td className="no-print px-2 py-2 print:hidden">{r.gross > 0 && <input type="checkbox" checked={!!picked[r.employeeId]} onChange={(e) => setPicked({ ...picked, [r.employeeId]: e.target.checked })} />}</td>}
                  <td className="px-3 py-2">{toBn(i + 1)}</td>
                  <td className="px-3 py-2">
                    <div className="font-bold text-ink-900">{r.name}</div>
                    <div className="text-xs text-slate-500">{r.designation || "—"}{cycle !== "DAILY" && ` · হার ${money(r.wageRate)}`}</div>
                    {missing && <div className="no-print text-[11px] font-semibold text-amber-700">⚠ {toBn(r.periodDays - r.markedDays)} দিনের হাজিরা নেওয়া হয়নি (বেতনে ধরা হয়নি)</div>}
                    {r.alreadyPaid > 0 && <div className="no-print text-[11px] font-semibold text-emerald-700">এই সময়ে আগে পরিশোধ: {money(r.alreadyPaid)}</div>}
                  </td>
                  <td className="px-3 py-2 text-right">{toBn(r.present)}/{toBn(r.half)}/{toBn(r.leave)}/{toBn(r.absent)}</td>
                  <td className="px-3 py-2 text-right">{toBn(r.paidDays)}</td>
                  <td className="px-3 py-2 text-right">{toBn(r.otHours)}</td>
                  <td className="px-3 py-2 text-right font-bold">{money(r.gross)}</td>
                  <td className="px-3 py-2 text-right text-amber-800">{r.advanceOutstanding > 0 ? money(r.advanceOutstanding) : "—"}</td>
                  <td className="px-3 py-2 text-right">
                    {canPay && r.advanceOutstanding > 0 && r.gross > 0 ? (
                      <>
                        <NumericField
                          className={`${field} no-print`}
                          value={deduct[r.employeeId] ?? dedOf(r)}
                          onValueChange={(v) => setDeduct({ ...deduct, [r.employeeId]: v })}
                        />
                        <span className="hidden print:inline">{money(dedOf(r))}</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2 text-right text-base font-extrabold text-emerald-800">{money(netOf(r))}</td>
                  <td className="hidden px-3 py-2 print:table-cell"></td>
                  {canPay && (
                    <td className="no-print px-3 py-2 print:hidden">
                      {r.gross > 0 ? (
                        <button type="button" disabled={pending} className="btn-primary text-xs" onClick={() => pay([r])}>
                          {cycle === "DAILY" ? "আজকের মজুরি পরিশোধ" : "পরিশোধ করুন (Pay)"}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">{r.markedDays === 0 ? "হাজিরা নেই" : "পরিশোধযোগ্য নেই"}</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-rule bg-slate-100 font-bold print:bg-slate-200">
              <td colSpan={canPay ? 6 : 5} className="px-3 py-2.5 text-right">সর্বমোট:</td>
              <td className="px-3 py-2.5 text-right">{money(totals.gross)}</td>
              <td className="px-3 py-2.5 text-right text-amber-800">{money(totals.adv)}</td>
              <td className="px-3 py-2.5 text-right">{money(totals.ded)}</td>
              <td className="px-3 py-2.5 text-right text-emerald-800">{money(totals.net)}</td>
              <td className="hidden print:table-cell"></td>
              {canPay && <td className="no-print print:hidden"></td>}
            </tr>
          </tfoot>
        </table>
      </div>

      {canPay && payable.length > 0 && (
        <div className="no-print flex flex-wrap items-center gap-3">
          <button type="button" disabled={pending} className="btn-primary text-sm" onClick={() => pay(payable.filter((r) => picked[r.employeeId]))}>
            নির্বাচিতদের পরিশোধ করুন
          </button>
          <button type="button" disabled={pending} className="btn-outline text-sm" onClick={() => pay(payable)}>
            সবাইকে পরিশোধ ({toBn(payable.length)} জন)
          </button>
          <span className="text-xs text-slate-500">পরিশোধ করলে মিলের খরচে ({cycle === "DAILY" ? "লেবার খরচ" : "কর্মচারীর বেতন"}) যুক্ত হয় এবং ৬০:৪০ লাভ-ক্ষতিতে প্রভাব পড়ে।</span>
        </div>
      )}
    </div>
  );
}

export interface HistoryRow {
  id: string;
  payrollNo: string;
  name: string;
  from: string;
  to: string;
  gross: number;
  advance: number;
  net: number;
  status: string;
  paidDate: string;
}

export function PayrollHistory({ rows, canApprove }: { rows: HistoryRow[]; canApprove: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const act = (p: Promise<{ ok: boolean; message: string }>) =>
    start(async () => {
      const r = await p;
      setMsg(r.message);
      if (r.ok) router.refresh();
    });
  return (
    <div className="no-print space-y-2">
      {msg && <div className="rounded-lg bg-slate-100 p-2.5 text-sm font-semibold text-slate-700">{msg}</div>}
      <div className="overflow-x-auto rounded-xl border border-rule bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800">
              <th className="px-3 py-2.5">নং</th>
              <th className="px-3 py-2.5">নাম</th>
              <th className="px-3 py-2.5">সময়কাল</th>
              <th className="px-3 py-2.5 text-right">মোট</th>
              <th className="px-3 py-2.5 text-right">অগ্রিম কর্তন</th>
              <th className="px-3 py-2.5 text-right">নিট পরিশোধ</th>
              <th className="px-3 py-2.5">অবস্থা</th>
              <th className="px-3 py-2.5">একশন</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-400">এই সময়ে কোনো পরিশোধ নেই।</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2 font-mono text-xs">{r.payrollNo}</td>
                <td className="px-3 py-2 font-bold">{r.name}</td>
                <td className="px-3 py-2 text-xs">{r.from === r.to ? r.from : `${r.from} → ${r.to}`}</td>
                <td className="px-3 py-2 text-right">{money(r.gross)}</td>
                <td className="px-3 py-2 text-right">{r.advance ? money(r.advance) : "—"}</td>
                <td className="px-3 py-2 text-right font-bold text-emerald-800">{money(r.net)}</td>
                <td className="px-3 py-2">{r.status === "PENDING" ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">অনুমোদনের অপেক্ষায়</span> : <span className="text-xs font-semibold text-emerald-700">অনুমোদিত</span>}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Link href={`/rented-mill/hr/payroll/${r.id}/slip`} target="_blank" className="btn-outline text-xs">🧾 পে-স্লিপ</Link>
                    {canApprove && r.status === "PENDING" && <button type="button" disabled={pending} className="btn-primary text-xs" onClick={() => act(approvePayrollAction(r.id))}>অনুমোদন</button>}
                    {canApprove && (
                      <button type="button" disabled={pending} className="btn-outline text-xs text-red-700" onClick={() => confirm(`${r.payrollNo} বাতিল করবেন? খরচ মুছে যাবে, হাজিরা আবার পরিশোধযোগ্য হবে ও অগ্রিম ফেরত আসবে।`) && act(cancelPayrollAction(r.id))}>বাতিল</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
