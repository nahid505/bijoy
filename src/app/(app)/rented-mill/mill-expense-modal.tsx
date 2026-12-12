"use client";

import { useState } from "react";
import { NumericField } from "@/components/numeric-field";
import { toDateInput } from "@/lib/format";
import { createRentedMillExpenseAction } from "@/server/actions/rented-mill";

type Kind = "RENT" | "ELECTRIC" | "LABOR" | "OTHER";

const KINDS: { v: Kind; icon: string; label: string; hint: string }[] = [
  { v: "RENT", icon: "🏭", label: "মাসিক মিল ভাড়া", hint: "Mill Rent" },
  { v: "ELECTRIC", icon: "💡", label: "বিদ্যুৎ বিল", hint: "Electricity Bill" },
  { v: "LABOR", icon: "👷", label: "লেবার খরচ", hint: "মজুরি, দৈনিক লেবার খরচ" },
  { v: "OTHER", icon: "🧰", label: "অন্যান্য মিল খরচ", hint: "জ্বালানি, বস্তা, মেরামত, রক্ষণাবেক্ষণ…" },
];

const FIXED = new Set(["মাসিক মিল ভাড়া", "বিদ্যুৎ বিল", "লেবার খরচ"]);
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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const amt = typeof amount === "number" ? amount : 0;
      if (amt <= 0) throw new Error("টাকার পরিমাণ ০ এর চেয়ে বেশি হতে হবে।");
      const cat = kind === "RENT" ? "মাসিক মিল ভাড়া" : kind === "ELECTRIC" ? "বিদ্যুৎ বিল" : kind === "LABOR" ? "লেবার খরচ" : category;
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

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="min-w-0">
              <label className="mb-1 block font-semibold text-ink-700">খরচের তারিখ *</label>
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
            <div className="min-w-0">
              <label className="mb-1 block font-semibold text-ink-700">টাকার পরিমাণ (৳) *</label>
              <NumericField min="1" value={amount} onValueChange={setAmount} required className={`${ctrl} text-base font-bold text-rose-800`} />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-ink-700">কার কাছে প্রদান (Paid To)</label>
            <input value={paidTo} onChange={(e) => setPaidTo(e.target.value)} className={ctrl} placeholder={kind === "RENT" ? "যেমন: মিল মালিক" : kind === "ELECTRIC" ? "যেমন: বিদ্যুৎ অফিস" : kind === "LABOR" ? "যেমন: লেবার সর্দার বা শ্রমিকের নাম" : "যেমন: দোকান, ড্রাইভার"} />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div><label className="mb-1 block font-semibold text-ink-700">ভাউচার / রেফারেন্স নম্বর</label><input value={reference} onChange={(e) => setReference(e.target.value)} className={ctrl} /></div>
            <div><label className="mb-1 block font-semibold text-ink-700">নোট / বিবরণ</label><input value={notes} onChange={(e) => setNotes(e.target.value)} className={ctrl} /></div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-rule bg-gray-50 px-4 py-3 sm:px-6">
          <button type="button" onClick={onClose} className="btn-outline text-xs" disabled={busy}>বাতিল</button>
          <button type="submit" disabled={busy} className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50">
            {busy ? "সংরক্ষণ হচ্ছে..." : "খরচ সংরক্ষণ করুন"}
          </button>
        </div>
      </form>
    </div>
  );
}
