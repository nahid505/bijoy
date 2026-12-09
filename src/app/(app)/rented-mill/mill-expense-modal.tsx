"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { NumericField } from "@/components/numeric-field";
import { formatBnCurrency, toDateInput } from "@/lib/format";
import { addDays, monthRange, todayDhaka } from "@/lib/rented-mill-range";
import { createRentedMillExpenseAction } from "@/server/actions/rented-mill";
import {
  expenseHrLookupAction,
  giveAdvanceAction,
  payPayrollAction,
  wagePreviewAction,
  type ExpenseHrLookup,
} from "@/server/actions/rented-mill-hr";

type Kind = "RENT" | "ELECTRIC" | "SALARY" | "LABOR" | "OTHER";

const KINDS: { v: Kind; icon: string; label: string; hint: string }[] = [
  { v: "RENT", icon: "🏭", label: "মিল ভাড়া", hint: "Mill Rent" },
  { v: "ELECTRIC", icon: "💡", label: "বিদ্যুৎ বিল", hint: "Electricity Bill" },
  { v: "SALARY", icon: "👔", label: "বেতন", hint: "সাপ্তাহিক/৭ দিন বা মাসিক কর্মী" },
  { v: "LABOR", icon: "👷", label: "দৈনিক হাজিরা / লেবার মজুরি", hint: "Daily Wage / Labor" },
  { v: "OTHER", icon: "🧰", label: "অন্যান্য মিল খরচ", hint: "জ্বালানি, বস্তা, মেরামত, রক্ষণাবেক্ষণ…" },
];

const FIXED = new Set(["মাসিক মিল ভাড়া", "বিদ্যুৎ বিল", "লেবার খরচ", "কর্মচারীর বেতন", "কর্মচারী অগ্রিম / দাদন"]);
const METHODS = ["নগদ", "ব্যাংক", "চেক", "বিকাশ", "মোবাইল ব্যাংকিং"];

export function MillExpenseModal({
  categories,
  onClose,
  onSaved,
  onManageCategories,
}: {
  categories: string[];
  onClose: () => void;
  onSaved: (message: string) => void;
  onManageCategories: () => void;
}) {
  const [kind, setKind] = useState<Kind>("OTHER");
  const otherCats = categories.filter((c) => !FIXED.has(c));
  const [category, setCategory] = useState(otherCats[0] || "অন্যান্য খরচ");
  const [date, setDate] = useState(() => toDateInput());
  const [amount, setAmount] = useState<number | "">("");
  const [method, setMethod] = useState("নগদ");
  const [reference, setReference] = useState("");
  const [paidTo, setPaidTo] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // salary / labor
  const [hr, setHr] = useState<ExpenseHrLookup | null>(null);
  const [employeeId, setEmployeeId] = useState("");
  const [mode, setMode] = useState<"PAY" | "ADVANCE">("PAY");
  const [from, setFrom] = useState(todayDhaka());
  const [to, setTo] = useState(todayDhaka());
  const [deduct, setDeduct] = useState<number | "">("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof wagePreviewAction>>>(null);

  const isHr = kind === "SALARY" || kind === "LABOR";
  useEffect(() => {
    if (isHr && !hr) expenseHrLookupAction().then(setHr);
  }, [isHr, hr]);

  const people = (hr?.employees ?? []).filter((e) => (kind === "LABOR" ? e.kind === "LABOR" : e.kind !== "LABOR"));
  const emp = people.find((e) => e.id === employeeId);

  function pickEmployee(id: string) {
    setEmployeeId(id);
    setDeduct("");
    const e = hr?.employees.find((x) => x.id === id);
    if (!e) return;
    const t = todayDhaka();
    if (e.payCycle === "MONTHLY") {
      const r = monthRange(t);
      setFrom(r.from);
      setTo(t < r.to ? t : r.to);
    } else if (e.payCycle === "WEEKLY") {
      setFrom(addDays(t, -6));
      setTo(t);
    } else {
      setFrom(t);
      setTo(t);
    }
  }

  useEffect(() => {
    setPreview(null);
    if (!isHr || !emp || mode !== "PAY") return;
    let live = true;
    wagePreviewAction(emp.id, emp.payCycle, from, to).then((r) => live && setPreview(r));
    return () => {
      live = false;
    };
  }, [isHr, emp, mode, from, to]);

  const advance = emp?.advance ?? 0;
  const gross = preview?.gross ?? 0;
  const maxDed = Math.min(advance, gross);
  const ded = typeof deduct === "number" ? Math.min(deduct, maxDed) : maxDed;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      if (isHr) {
        if (!emp) throw new Error("কর্মী/লেবার নির্বাচন করুন।");
        const tail = [method !== "নগদ" ? `মাধ্যম: ${method}` : "", reference ? `ভাউচার: ${reference}` : "", notes].filter(Boolean).join(" | ");
        const r =
          mode === "ADVANCE"
            ? await giveAdvanceAction({ employeeId: emp.id, date, amount: typeof amount === "number" ? amount : 0, notes: tail })
            : await payPayrollAction({ employeeId: emp.id, cycle: emp.payCycle, from, to, advanceDeduct: ded, paidDate: date, notes: tail });
        if (!r.ok) throw new Error(r.message);
        onSaved(r.message);
        return;
      }
      const amt = typeof amount === "number" ? amount : 0;
      if (amt <= 0) throw new Error("টাকার পরিমাণ ০ এর চেয়ে বেশি হতে হবে।");
      const cat = kind === "RENT" ? "মাসিক মিল ভাড়া" : kind === "ELECTRIC" ? "বিদ্যুৎ বিল" : category;
      const desc = [method !== "নগদ" ? `মাধ্যম: ${method}` : "", reference ? `ভাউচার/রেফ: ${reference}` : "", notes].filter(Boolean).join(" | ");
      const fd = new FormData();
      fd.set("category", cat);
      fd.set("date", date);
      fd.set("amount", String(amt));
      fd.set("paidTo", paidTo);
      fd.set("description", desc);
      const r = await createRentedMillExpenseAction(fd);
      if (!r.ok) throw new Error(r.message);
      onSaved(r.message);
    } catch (x) {
      setErr(x instanceof Error ? x.message : "সংরক্ষণ করতে সমস্যা হয়েছে।");
    } finally {
      setBusy(false);
    }
  }

  const ctrl = "input w-full min-w-0";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
      <form onSubmit={submit} className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:max-h-[90vh]">
        <div className="flex shrink-0 items-center justify-between border-b border-rule px-4 py-3 sm:px-6 sm:py-4">
          <h3 className="flex items-center gap-2 text-base font-bold text-rose-900">💸 মিল ভাড়া ও খরচ এন্ট্রি</h3>
          <button type="button" onClick={onClose} className="shrink-0 text-lg font-bold text-ink-400 hover:text-ink-700">✕</button>
        </div>

        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-4 py-3.5 text-xs sm:px-6 sm:py-4 sm:text-sm">
          {err && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-700">⚠️ {err}</div>}

          <div>
            <label className="mb-1 block font-semibold text-ink-700">খরচের ধরন / খাত *</label>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {KINDS.map((k) => (
                <button
                  key={k.v}
                  type="button"
                  onClick={() => {
                    setKind(k.v);
                    setErr(null);
                    setEmployeeId("");
                    setMode("PAY");
                  }}
                  className={`rounded-lg border px-2.5 py-2 text-left text-xs font-bold transition ${kind === k.v ? "border-rose-600 bg-rose-50 text-rose-900" : "border-slate-200 bg-white text-ink-700 hover:bg-slate-50"}`}
                >
                  {k.icon} {k.label}
                  <span className="block text-[10px] font-medium text-slate-500">{k.hint}</span>
                </button>
              ))}
            </div>
          </div>

          {kind === "OTHER" && (
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="font-semibold text-ink-700">খরচের খাত *</label>
                <button type="button" onClick={onManageCategories} className="shrink-0 text-[11px] font-semibold text-rose-600 hover:underline">➕ নতুন খতিয়ান</button>
              </div>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${ctrl} font-semibold`}>
                {(otherCats.length ? otherCats : ["অন্যান্য খরচ"]).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          )}

          {isHr && (
            <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50/60 p-3">
              {hr && !hr.canPay ? (
                <p className="text-xs font-bold text-red-700">বেতন/মজুরি পরিশোধের অনুমতি নেই।</p>
              ) : (
                <>
                  <div className="flex gap-1.5">
                    {([["PAY", kind === "LABOR" ? "মজুরি পরিশোধ" : "বেতন পরিশোধ"], ["ADVANCE", "অগ্রিম/দাদন"]] as const).map(([v, l]) => (
                      <button key={v} type="button" onClick={() => setMode(v)} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${mode === v ? "bg-amber-600 text-white" : "bg-white text-ink-700 border border-amber-300"}`}>{l}</button>
                    ))}
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-ink-700">{kind === "LABOR" ? "লেবার" : "কর্মী"} *</label>
                    <select value={employeeId} onChange={(e) => pickEmployee(e.target.value)} className={ctrl} required>
                      <option value="">-- নির্বাচন করুন --</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>{p.name} ({p.payCycle === "DAILY" ? "দৈনিক" : p.payCycle === "WEEKLY" ? "৭ দিন" : "মাসিক"})</option>
                      ))}
                    </select>
                    {hr && people.length === 0 && (
                      <p className="mt-1 text-[11px] text-amber-800">কেউ নেই — <Link href="/rented-mill/hr/employees" className="font-bold underline">কর্মী ও লেবার পেজে</Link> প্রোফাইল তৈরি করুন।</p>
                    )}
                    {emp && <p className="mt-1 text-[11px] font-semibold text-slate-600">বর্তমান অগ্রিম জের: <span className="text-rose-700">{formatBnCurrency(advance)}</span></p>}
                  </div>
                  {mode === "PAY" && emp && (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div><label className="mb-1 block font-semibold text-ink-700">পিরিয়ড শুরু</label><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={ctrl} /></div>
                        <div><label className="mb-1 block font-semibold text-ink-700">পিরিয়ড শেষ</label><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={ctrl} /></div>
                      </div>
                      {preview ? (
                        <div className="rounded-lg border border-amber-200 bg-white p-2.5 text-xs font-semibold text-ink-800">
                          হাজিরা: উপস্থিত {preview.present}, অর্ধদিবস {preview.half}, ছুটি {preview.leave}, অনুপস্থিত {preview.absent} · OT {preview.otHours} ঘণ্টা
                          <div className="mt-1">মোট মজুরি {formatBnCurrency(gross)} − অগ্রিম কর্তন {formatBnCurrency(ded)} = <span className="font-black text-emerald-700">নিট {formatBnCurrency(gross - ded)}</span></div>
                          {preview.markedDays < preview.periodDays && kind !== "LABOR" && <div className="mt-1 text-[11px] text-amber-700">⚠ {preview.periodDays - preview.markedDays} দিনের হাজিরা নেওয়া হয়নি (ধরা হয়নি)।</div>}
                          {gross <= 0 && <div className="mt-1 text-[11px] text-rose-700">এই সময়ে পরিশোধযোগ্য হাজিরা নেই — <Link href="/rented-mill/hr/attendance" className="underline">হাজিরা খাতা</Link></div>}
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500">হিসাব হচ্ছে…</p>
                      )}
                      {maxDed > 0 && (
                        <div>
                          <label className="mb-1 block font-semibold text-ink-700">অগ্রিম কর্তন (৳) — সর্বোচ্চ {formatBnCurrency(maxDed)}</label>
                          <NumericField value={deduct === "" ? maxDed : deduct} onValueChange={setDeduct} className={ctrl} />
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="min-w-0">
              <label className="mb-1 block font-semibold text-ink-700">{isHr && mode === "PAY" ? "পরিশোধের তারিখ" : "খরচের তারিখ"} *</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={ctrl} required />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block font-semibold text-ink-700">পেমেন্ট মাধ্যম</label>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className={ctrl}>
                {METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
            {!(isHr && mode === "PAY") && (
              <div className="min-w-0">
                <label className="mb-1 block font-semibold text-ink-700">টাকার পরিমাণ (৳) *</label>
                <NumericField min="1" value={amount} onValueChange={setAmount} required className={`${ctrl} text-base font-bold text-rose-800`} />
              </div>
            )}
          </div>

          {!isHr && (
            <div>
              <label className="mb-1 block font-semibold text-ink-700">কার কাছে প্রদান (Paid To)</label>
              <input value={paidTo} onChange={(e) => setPaidTo(e.target.value)} className={ctrl} placeholder={kind === "RENT" ? "যেমন: মিল মালিক" : kind === "ELECTRIC" ? "যেমন: বিদ্যুৎ অফিস" : "যেমন: দোকান, ড্রাইভার"} />
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div><label className="mb-1 block font-semibold text-ink-700">ভাউচার / রেফারেন্স নম্বর</label><input value={reference} onChange={(e) => setReference(e.target.value)} className={ctrl} /></div>
            <div><label className="mb-1 block font-semibold text-ink-700">নোট / বিবরণ</label><input value={notes} onChange={(e) => setNotes(e.target.value)} className={ctrl} /></div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-rule bg-gray-50 px-4 py-3 sm:px-6">
          <button type="button" onClick={onClose} className="btn-outline text-xs" disabled={busy}>বাতিল</button>
          <button
            type="submit"
            disabled={busy || (isHr && mode === "PAY" && (!emp || gross <= 0))}
            className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
          >
            {busy ? "সংরক্ষণ হচ্ছে..." : isHr ? (mode === "PAY" ? "পরিশোধ নিশ্চিত করুন" : "অগ্রিম সংরক্ষণ করুন") : "খরচ সংরক্ষণ করুন"}
          </button>
        </div>
      </form>
    </div>
  );
}
