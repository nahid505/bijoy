"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { NumericField } from "@/components/numeric-field";
import { giveAdvanceAction, saveEmployeeAction, setEmployeeActiveAction } from "@/server/actions/rented-mill-hr";
import { CYCLE_RATE_LABEL, KIND_LABEL, type PayCycle } from "@/lib/rented-mill-hr-calc";
import { toBn } from "@/lib/format";

export interface EmployeeRow {
  id: string;
  name: string;
  phone: string;
  designation: string;
  kind: "STAFF" | "LABOR";
  payCycle: PayCycle;
  wageRate: number;
  otRate: number;
  joinDate: string;
  notes: string;
  isActive: boolean;
  advance: number;
}

const field = "w-full rounded-lg border border-rule bg-white px-3 py-2 text-sm font-semibold text-ink-900";
const lbl = "block text-xs font-bold text-slate-600 mb-1";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
const DESIGNATIONS = ["মিল অপারেটর", "স্কেল কর্মী", "গার্ড", "হিসাবরক্ষক", "দৈনিক লেবার / কুলি", "ধান নামানো", "বস্তা তোলা", "ড্রায়ার / হাস্কিং লেবার"];

export function EmployeesClient({
  rows,
  canEdit,
  canAdvance,
}: {
  rows: EmployeeRow[];
  canEdit: boolean;
  canAdvance: boolean;
  cycleLabels?: unknown;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<(Partial<EmployeeRow> & { open: boolean }) | null>(null);
  const [adv, setAdv] = useState<{ emp: EmployeeRow; amount: number | ""; date: string; notes: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const run = (p: Promise<{ ok: boolean; message: string }>, after?: () => void) =>
    start(async () => {
      const r = await p;
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });

  const f = form;
  return (
    <div className="space-y-4">
      {msg && (
        <div className={`no-print rounded-lg p-3 text-sm font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</div>
      )}
      {canEdit && (
        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary text-sm"
            onClick={() => setForm({ open: true, kind: "STAFF", payCycle: "MONTHLY", wageRate: 0, otRate: 0, joinDate: today(), isActive: true })}
          >
            ➕ নতুন কর্মী
          </button>
          <button
            type="button"
            className="btn-outline text-sm"
            onClick={() => setForm({ open: true, kind: "LABOR", payCycle: "DAILY", designation: "দৈনিক লেবার / কুলি", wageRate: 0, otRate: 0, joinDate: today(), isActive: true })}
          >
            ➕ নতুন দৈনিক লেবার
          </button>
          <button type="button" className="btn-outline text-sm" onClick={() => window.print()}>🖨️ তালিকা প্রিন্ট</button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-rule bg-white print:border-black">
        <table className="w-full min-w-[820px] text-left text-sm print:text-[11px] rented-mill-report-table">
          <thead>
            <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200">
              <th className="px-3 py-2.5">ক্রম</th>
              <th className="px-3 py-2.5">নাম ও ফোন</th>
              <th className="px-3 py-2.5">পদবি / কাজ</th>
              <th className="px-3 py-2.5">ধরন</th>
              <th className="px-3 py-2.5">পে-সাইকেল</th>
              <th className="px-3 py-2.5 text-right">হার (টাকা)</th>
              <th className="px-3 py-2.5 text-right">OT/ঘণ্টা</th>
              <th className="px-3 py-2.5 text-right">বকেয়া অগ্রিম</th>
              <th className="px-3 py-2.5 no-print print:hidden">একশন</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && (
              <tr><td colSpan={9} className="py-10 text-center text-slate-400">কোনো কর্মী বা লেবার যোগ করা হয়নি।</td></tr>
            )}
            {rows.map((e, i) => (
              <tr key={e.id} className={e.isActive ? "" : "bg-slate-50 text-slate-400"}>
                <td className="px-3 py-2.5">{toBn(i + 1)}</td>
                <td className="px-3 py-2.5">
                  <div className="font-bold text-ink-900">{e.name}{!e.isActive && " (নিষ্ক্রিয়)"}</div>
                  <div className="text-xs text-slate-500">{e.phone || "—"}</div>
                </td>
                <td className="px-3 py-2.5">{e.designation || "—"}</td>
                <td className="px-3 py-2.5">{KIND_LABEL[e.kind]}</td>
                <td className="px-3 py-2.5">{e.payCycle === "DAILY" ? "দৈনিক" : e.payCycle === "WEEKLY" ? "৭ দিন" : "১ মাস"}</td>
                <td className="px-3 py-2.5 text-right font-bold">{toBn(e.wageRate)}</td>
                <td className="px-3 py-2.5 text-right">{toBn(e.otRate)}</td>
                <td className="px-3 py-2.5 text-right font-bold text-amber-800">{e.advance > 0 ? `৳${toBn(e.advance)}` : "—"}</td>
                <td className="no-print px-3 py-2.5 print:hidden">
                  <div className="flex flex-wrap gap-1.5">
                    {canEdit && <button type="button" className="btn-outline text-xs" onClick={() => setForm({ open: true, ...e })}>✏️ সম্পাদনা</button>}
                    {canAdvance && e.isActive && (
                      <button type="button" className="btn-outline text-xs" onClick={() => setAdv({ emp: e, amount: "", date: today(), notes: "" })}>অগ্রিম/দাদন</button>
                    )}
                    {canEdit && (
                      <button type="button" disabled={pending} className="btn-outline text-xs" onClick={() => run(setEmployeeActiveAction(e.id, !e.isActive))}>
                        {e.isActive ? "নিষ্ক্রিয়" : "চালু করুন"}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {f?.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onSubmit={(ev) => {
              ev.preventDefault();
              run(
                saveEmployeeAction({
                  id: f.id,
                  name: f.name ?? "",
                  phone: f.phone,
                  designation: f.designation,
                  kind: f.kind ?? "STAFF",
                  payCycle: f.payCycle ?? "MONTHLY",
                  wageRate: f.wageRate ?? 0,
                  otRate: f.otRate ?? 0,
                  joinDate: f.joinDate,
                  notes: f.notes,
                }),
                () => setForm(null),
              );
            }}
          >
            <div className="flex items-center justify-between border-b border-rule px-5 py-3">
              <h3 className="text-lg font-bold">{f.id ? "কর্মী / লেবার সম্পাদনা" : "নতুন কর্মী / লেবার"}</h3>
              <button type="button" onClick={() => setForm(null)} className="text-lg font-bold text-slate-400">✕</button>
            </div>
            <div className="grid flex-1 grid-cols-2 gap-3 overflow-y-auto px-5 py-4">
              <div className="col-span-2">
                <label className={lbl}>নাম *</label>
                <input required className={field} value={f.name ?? ""} onChange={(e) => setForm({ ...f, name: e.target.value })} />
              </div>
              <div>
                <label className={lbl}>ফোন</label>
                <input className={field} value={f.phone ?? ""} onChange={(e) => setForm({ ...f, phone: e.target.value })} inputMode="tel" />
              </div>
              <div>
                <label className={lbl}>যোগদানের তারিখ</label>
                <input type="date" className={field} value={f.joinDate ?? ""} onChange={(e) => setForm({ ...f, joinDate: e.target.value })} />
              </div>
              <div className="col-span-2">
                <label className={lbl}>পদবি / কাজের ধরন</label>
                <input list="hr-designations" className={field} value={f.designation ?? ""} onChange={(e) => setForm({ ...f, designation: e.target.value })} />
                <datalist id="hr-designations">{DESIGNATIONS.map((d) => <option key={d} value={d} />)}</datalist>
              </div>
              <div>
                <label className={lbl}>ধরন</label>
                <select
                  className={field}
                  value={f.kind}
                  onChange={(e) => {
                    const kind = e.target.value as "STAFF" | "LABOR";
                    setForm({ ...f, kind, payCycle: kind === "LABOR" ? "DAILY" : f.payCycle === "DAILY" ? "MONTHLY" : f.payCycle });
                  }}
                >
                  <option value="STAFF">{KIND_LABEL.STAFF}</option>
                  <option value="LABOR">{KIND_LABEL.LABOR}</option>
                </select>
              </div>
              <div>
                <label className={lbl}>বেতন নেওয়ার সময়কাল</label>
                <select className={field} value={f.payCycle} onChange={(e) => setForm({ ...f, payCycle: e.target.value as PayCycle })}>
                  <option value="DAILY">দৈনিক হাজিরা (লেবার)</option>
                  <option value="WEEKLY">৭ দিন (সাপ্তাহিক)</option>
                  <option value="MONTHLY">১ মাস (মাসিক)</option>
                </select>
              </div>
              <div>
                <label className={lbl}>{CYCLE_RATE_LABEL[f.payCycle ?? "MONTHLY"]} *</label>
                <NumericField required className={field} value={f.wageRate || ""} onValueChange={(v) => setForm({ ...f, wageRate: v === "" ? 0 : v })} />
              </div>
              <div>
                <label className={lbl}>ওভারটাইম হার (প্রতি ঘণ্টা)</label>
                <NumericField className={field} value={f.otRate || ""} onValueChange={(v) => setForm({ ...f, otRate: v === "" ? 0 : v })} />
              </div>
              <div className="col-span-2">
                <label className={lbl}>মন্তব্য</label>
                <input className={field} value={f.notes ?? ""} onChange={(e) => setForm({ ...f, notes: e.target.value })} />
              </div>
              <p className="col-span-2 text-xs text-slate-500">
                সাপ্তাহিক/মাসিক বেতনে হাজিরা অনুযায়ী হিসাব: বেতন × (উপস্থিত + ছুটি + ½ অর্ধদিবস) ÷ পিরিয়ডের দিন। দৈনিক লেবারে: প্রতি উপস্থিত দিনে নির্ধারিত মজুরি।
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-rule bg-gray-50 px-5 py-3">
              <button type="button" className="btn-outline text-sm" onClick={() => setForm(null)}>বাতিল</button>
              <button type="submit" disabled={pending} className="btn-primary text-sm">{pending ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</button>
            </div>
          </form>
        </div>
      )}

      {adv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
            onSubmit={(ev) => {
              ev.preventDefault();
              run(giveAdvanceAction({ employeeId: adv.emp.id, date: adv.date, amount: adv.amount === "" ? 0 : adv.amount, notes: adv.notes }), () => setAdv(null));
            }}
          >
            <div className="border-b border-rule px-5 py-3">
              <h3 className="text-lg font-bold">অগ্রিম / দাদন — {adv.emp.name}</h3>
              <p className="text-xs text-slate-500">বকেয়া অগ্রিম এখন: ৳{toBn(adv.emp.advance)}। পরের বেতন/মজুরি থেকে কাটা যাবে।</p>
            </div>
            <div className="space-y-3 px-5 py-4">
              <div>
                <label className={lbl}>পরিমাণ (টাকা) *</label>
                <NumericField required className={field} value={adv.amount} onValueChange={(v) => setAdv({ ...adv, amount: v })} />
              </div>
              <div>
                <label className={lbl}>তারিখ</label>
                <input type="date" className={field} value={adv.date} onChange={(e) => setAdv({ ...adv, date: e.target.value })} />
              </div>
              <div>
                <label className={lbl}>মন্তব্য</label>
                <input className={field} value={adv.notes} onChange={(e) => setAdv({ ...adv, notes: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-rule bg-gray-50 px-5 py-3">
              <button type="button" className="btn-outline text-sm" onClick={() => setAdv(null)}>বাতিল</button>
              <button type="submit" disabled={pending} className="btn-primary text-sm">অগ্রিম দিন</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
