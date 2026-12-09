"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { NumericField } from "@/components/numeric-field";
import { payManyAction, quickLaborAction, saveAttendanceAction } from "@/server/actions/rented-mill-hr";
import { ATT_STATUS_LABEL, ATT_STATUSES, dailyWage, KIND_LABEL, type AttStatus } from "@/lib/rented-mill-hr-calc";
import { toBn } from "@/lib/format";

export interface EntryRow {
  employeeId: string;
  name: string;
  designation: string;
  kind: "STAFF" | "LABOR";
  payCycle: "DAILY" | "WEEKLY" | "MONTHLY";
  wageRate: number;
  otRate: number;
  status: AttStatus | null;
  otHours: number;
  workNote: string;
  dayWage: number;
  paid: boolean;
}

interface Draft {
  status: AttStatus | null;
  otHours: number | "";
  workNote: string;
  payNow: boolean;
}

const STATUS_STYLE: Record<AttStatus, string> = {
  PRESENT: "bg-emerald-600 text-white border-emerald-600",
  ABSENT: "bg-red-600 text-white border-red-600",
  HALF: "bg-amber-500 text-white border-amber-500",
  LEAVE: "bg-sky-600 text-white border-sky-600",
};
const field = "w-full rounded-lg border border-rule bg-white px-3 py-2 text-sm font-semibold text-ink-900";

export function AttendanceEntry({ day, rows, canEdit, canPay }: { day: string; rows: EntryRow[]; canEdit: boolean; canPay: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const initial = () =>
    Object.fromEntries(rows.map((r) => [r.employeeId, { status: r.status, otHours: r.otHours || "", workNote: r.workNote, payNow: false }])) as Record<string, Draft>;
  const [drafts, setDrafts] = useState<Record<string, Draft>>(initial);
  // after a save the server sends the saved rows: take them over, but keep the success message on screen
  const sig = rows.map((r) => `${r.employeeId}|${r.status}|${r.paid}|${r.otHours}|${r.workNote}`).join(";");
  useEffect(() => {
    setDrafts(initial());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  const [quick, setQuick] = useState({ name: "", rate: "" as number | "", note: "", ot: "" as number | "" });

  const set = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const wageOf = (r: EntryRow, d: Draft) =>
    r.payCycle === "DAILY" && d.status ? dailyWage(r.wageRate, r.otRate, d.status, d.otHours === "" ? 0 : d.otHours) : 0;

  const totals = useMemo(() => {
    let p = 0, h = 0, l = 0, a = 0, w = 0;
    for (const r of rows) {
      const d = drafts[r.employeeId];
      if (!d?.status) continue;
      if (d.status === "PRESENT") p++;
      else if (d.status === "HALF") h++;
      else if (d.status === "LEAVE") l++;
      else a++;
      w += wageOf(r, d);
    }
    return { p, h, l, a, w, unmarked: rows.filter((r) => !drafts[r.employeeId]?.status).length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts, rows]);

  const finish = (r: { ok: boolean; message: string }) => {
    setMsg({ ok: r.ok, text: r.message });
    if (r.ok) router.refresh();
  };

  function save() {
    start(async () => {
      const marked = rows.filter((r) => drafts[r.employeeId]?.status && !r.paid);
      if (marked.length === 0) return setMsg({ ok: false, text: "কারও স্ট্যাটাস বাছাই করা হয়নি।" });
      const res = await saveAttendanceAction(
        day,
        marked.map((r) => ({ employeeId: r.employeeId, status: drafts[r.employeeId].status!, otHours: drafts[r.employeeId].otHours === "" ? 0 : (drafts[r.employeeId].otHours as number), workNote: drafts[r.employeeId].workNote })),
      );
      if (!res.ok) return finish(res);
      const pay = marked.filter((r) => r.payCycle === "DAILY" && drafts[r.employeeId].payNow);
      if (pay.length === 0) return finish(res);
      const paid = await payManyAction(pay.map((r) => ({ employeeId: r.employeeId, cycle: "DAILY", from: day, to: day, paidDate: day })));
      finish({ ok: paid.ok, message: `${res.message} ${paid.message}` });
    });
  }

  function addQuick() {
    start(async () => {
      const r = await quickLaborAction({ day, name: quick.name, wageRate: quick.rate === "" ? 0 : quick.rate, otRate: 0, status: "PRESENT", otHours: quick.ot === "" ? 0 : quick.ot, workNote: quick.note });
      finish(r);
      if (r.ok) setQuick({ name: "", rate: "", note: "", ot: "" });
    });
  }

  return (
    <div className="no-print space-y-4">
      {msg && <div className={`rounded-lg p-3 text-sm font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</div>}

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-primary text-sm"
            onClick={() => setDrafts((d) => Object.fromEntries(Object.entries(d).map(([id, v]) => [id, rows.find((r) => r.employeeId === id)?.paid ? v : { ...v, status: "PRESENT" as AttStatus }])))}
          >
            ✅ সবাইকে উপস্থিত দিন
          </button>
          <button type="button" className="btn-outline text-sm" onClick={() => setDrafts((d) => Object.fromEntries(Object.entries(d).map(([id, v]) => [id, rows.find((r) => r.employeeId === id)?.paid ? v : { ...v, status: null, otHours: "" as const, workNote: "", payNow: false }])))}>
            পরিষ্কার করুন
          </button>
          <span className="text-sm font-semibold text-slate-600">
            উপস্থিত {toBn(totals.p)} · অর্ধদিবস {toBn(totals.h)} · ছুটি {toBn(totals.l)} · অনুপস্থিত {toBn(totals.a)}
            {totals.unmarked > 0 && <span className="text-amber-700"> · বাকি {toBn(totals.unmarked)} জন</span>}
            {totals.w > 0 && <> · দৈনিক মজুরি ৳{toBn(totals.w)}</>}
          </span>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-rule bg-white">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead>
            <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800">
              <th className="px-3 py-2.5">নাম</th>
              <th className="px-3 py-2.5">স্ট্যাটাস</th>
              <th className="w-24 px-3 py-2.5">OT ঘণ্টা</th>
              <th className="px-3 py-2.5">কাজের বিবরণ</th>
              <th className="px-3 py-2.5 text-right">মজুরি</th>
              {canPay && <th className="px-3 py-2.5">আজই পরিশোধ</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-slate-400">কর্মী/লেবার নেই — আগে “কর্মী ও লেবার” পেজে যোগ করুন, অথবা নিচে দ্রুত লেবার যোগ করুন।</td></tr>}
            {rows.map((r) => {
              const d = drafts[r.employeeId] ?? { status: r.status, otHours: r.otHours || "", workNote: r.workNote, payNow: false };
              const locked = r.paid || !canEdit;
              return (
                <tr key={r.employeeId} className={r.paid ? "bg-slate-50" : ""}>
                  <td className="px-3 py-2">
                    <div className="font-bold text-ink-900">{r.name}</div>
                    <div className="text-xs text-slate-500">{r.designation || KIND_LABEL[r.kind]} · {r.payCycle === "DAILY" ? "দৈনিক" : r.payCycle === "WEEKLY" ? "৭ দিন" : "মাসিক"}</div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {ATT_STATUSES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={locked}
                          onClick={() => set(r.employeeId, { status: d.status === s ? null : s })}
                          className={`rounded-md border px-2.5 py-1.5 text-xs font-bold disabled:opacity-60 ${d.status === s ? STATUS_STYLE[s] : "border-rule bg-white text-slate-700 hover:bg-slate-50"}`}
                        >
                          {ATT_STATUS_LABEL[s]}
                        </button>
                      ))}
                    </div>
                    {r.paid && <div className="mt-1 text-[11px] font-semibold text-emerald-700">🔒 মজুরি পরিশোধিত</div>}
                  </td>
                  <td className="px-3 py-2">
                    <NumericField disabled={locked} className={field} placeholder="০" value={d.otHours} onValueChange={(v) => set(r.employeeId, { otHours: v })} />
                  </td>
                  <td className="px-3 py-2">
                    <input disabled={locked} className={field} placeholder="যেমন: ধান নামানো, বস্তা তোলা" value={d.workNote} onChange={(e) => set(r.employeeId, { workNote: e.target.value })} />
                  </td>
                  <td className="px-3 py-2 text-right font-bold">{r.payCycle === "DAILY" ? (wageOf(r, d) ? `৳${toBn(wageOf(r, d))}` : "—") : <span className="text-xs font-normal text-slate-400">বেতন শিটে</span>}</td>
                  {canPay && (
                    <td className="px-3 py-2">
                      {r.payCycle === "DAILY" && !r.paid ? (
                        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                          <input type="checkbox" checked={d.payNow} onChange={(e) => set(r.employeeId, { payNow: e.target.checked })} /> মজুরি দিন
                        </label>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={pending} className="btn-primary text-base" onClick={save}>
            {pending ? "সংরক্ষণ হচ্ছে…" : "💾 হাজিরা সংরক্ষণ করুন"}
          </button>
          {canPay && <span className="text-xs text-slate-500">“মজুরি দিন” টিক দেওয়া লেবারদের আজকের মজুরি সংরক্ষণের সাথেই পরিশোধ হবে; টিক না দিলে বকেয়া থাকবে এবং পরে “বেতন ও মজুরি → দৈনিক” থেকে দেওয়া যাবে।</span>}
        </div>
      )}

      {canEdit && (
        <div className="rounded-xl border border-dashed border-rule bg-slate-50 p-3">
          <div className="mb-2 text-sm font-bold text-ink-900">⚡ দ্রুত দৈনিক লেবার যোগ (নতুন বা একই নামের)</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <input className={`${field} col-span-2`} placeholder="লেবারের নাম" value={quick.name} onChange={(e) => setQuick({ ...quick, name: e.target.value })} />
            <NumericField className={field} placeholder="দৈনিক মজুরি" value={quick.rate} onValueChange={(v) => setQuick({ ...quick, rate: v })} />
            <NumericField className={field} placeholder="OT ঘণ্টা" value={quick.ot} onValueChange={(v) => setQuick({ ...quick, ot: v })} />
            <input className={field} placeholder="কাজ (যেমন: বস্তা তোলা)" value={quick.note} onChange={(e) => setQuick({ ...quick, note: e.target.value })} />
          </div>
          <button type="button" disabled={pending} className="btn-outline mt-2 text-sm" onClick={addQuick}>➕ উপস্থিত দিয়ে যোগ করুন</button>
        </div>
      )}
    </div>
  );
}
