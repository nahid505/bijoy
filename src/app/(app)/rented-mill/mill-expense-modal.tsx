"use client";

import { Fragment, useState } from "react";
import { MoneyInput } from "@/components/money-input";
import { formatMoney, toBn, toDateInput } from "@/lib/format";
import { createRentedMillExpenseAction, createRentedMillExpensesBatchAction } from "@/server/actions/rented-mill";

type Kind = "RENT" | "ELECTRIC" | "LABOR" | "OTHER";

const KINDS: { v: Kind; icon: string; label: string; hint: string }[] = [
  { v: "RENT", icon: "🏭", label: "মাসিক মিল ভাড়া", hint: "Mill Rent" },
  { v: "ELECTRIC", icon: "💡", label: "বিদ্যুৎ বিল", hint: "Electricity Bill" },
  { v: "LABOR", icon: "👷", label: "লেবার খরচ", hint: "মজুরি, দৈনিক লেবার খরচ" },
  { v: "OTHER", icon: "🧰", label: "অন্যান্য মিল খরচ", hint: "জ্বালানি, বস্তা, মেরামত, রক্ষণাবেক্ষণ…" },
];

const FIXED = new Set(["মাসিক মিল ভাড়া", "বিদ্যুৎ বিল", "লেবার খরচ"]);
interface QueueItem {
  key: number;
  kind: Kind;
  category: string;
  date: string;
  amount: string;
  method: string;
  reference: string;
  paidTo: string;
  notes: string;
  checked: boolean;
  error?: string;
}

const METHODS = ["নগদ", "ব্যাংক", "চেক", "বিকাশ", "মোবাইল ব্যাংকিং"];

export function MillExpenseModal({
  categories,
  onClose,
  onSaved,
  onManageCategories,
  onPartial,
}: {
  categories: string[];
  onClose: () => void;
  onSaved: (message: string) => void;
  onManageCategories: () => void;
  /** some queued entries were saved and some were not: the modal stays open for the rest */
  onPartial?: (message: string) => void;
}) {
  const [kind, setKind] = useState<Kind>("OTHER");
  const otherCats = categories.filter((c) => !FIXED.has(c));
  const [category, setCategory] = useState(otherCats[0] || "অন্যান্য খরচ");
  const [date, setDate] = useState(() => toDateInput());
  const [amount, setAmount] = useState("");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [method, setMethod] = useState("নগদ");
  const [reference, setReference] = useState("");
  const [paidTo, setPaidTo] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const catOf = (k: Kind, c: string) => (k === "RENT" ? "মাসিক মিল ভাড়া" : k === "ELECTRIC" ? "বিদ্যুৎ বিল" : k === "LABOR" ? "লেবার খরচ" : c);
  const descOf = (m: string, r: string, n: string) => [m !== "নগদ" ? `মাধ্যম: ${m}` : "", r ? `ভাউচার/রেফ: ${r}` : "", n].filter(Boolean).join(" | ");
  const queued = queue.length > 0;
  const picked = queue.filter((q) => q.checked);
  const pickedTotal = picked.reduce((s, q) => s + (Number(q.amount) || 0), 0);

  /** Puts the entry being typed into the list; the date and payment method stay for the next one. */
  function addToQueue() {
    setErr(null);
    if (!(Number(amount) > 0)) return setErr("টাকার পরিমাণ ০ এর চেয়ে বেশি হতে হবে।");
    setQueue((q) => [...q, { key: nextKey, kind, category, date, amount, method, reference, paidTo, notes, checked: true }]);
    setNextKey((k) => k + 1);
    setAmount("");
    setReference("");
    setPaidTo("");
    setNotes("");
  }

  /** Edit = the row goes back into the form (an entry already being typed is put in the list first, not lost). */
  function editQueued(item: QueueItem) {
    setErr(null);
    setQueue((q) => {
      const rest = q.filter((x) => x.key !== item.key);
      return Number(amount) > 0 ? [...rest, { key: nextKey, kind, category, date, amount, method, reference, paidTo, notes, checked: true }] : rest;
    });
    if (Number(amount) > 0) setNextKey((k) => k + 1);
    setKind(item.kind);
    setCategory(item.category);
    setDate(item.date);
    setAmount(item.amount);
    setMethod(item.method);
    setReference(item.reference);
    setPaidTo(item.paidTo);
    setNotes(item.notes);
  }

  async function saveSelected() {
    if (busy) return;
    setErr(null);
    if (Number(amount) > 0) return setErr("ফর্মে লেখা এন্ট্রিটি এখনো তালিকায় যোগ হয়নি। আগে \"+ তালিকায় যোগ করুন\" চাপুন।");
    if (picked.length === 0) return setErr("সংরক্ষণের জন্য অন্তত একটি এন্ট্রি চেক করুন।");
    setBusy(true);
    try {
      const r = await createRentedMillExpensesBatchAction(picked.map((q) => ({ category: catOf(q.kind, q.category), date: q.date, amount: q.amount, paidTo: q.paidTo, description: descOf(q.method, q.reference, q.notes) })));
      if (r.results.length !== picked.length) return setErr(r.message);
      const failed = new Map<number, string>();
      picked.forEach((q, i) => {
        if (!r.results[i].ok) failed.set(q.key, r.results[i].message);
      });
      if (failed.size === 0) return onSaved(r.message);
      // saved rows leave the list; the ones with a problem stay, each with its own message
      const savedKeys = new Set(picked.filter((q) => !failed.has(q.key)).map((q) => q.key));
      setQueue((q) => q.filter((x) => !savedKeys.has(x.key)).map((x) => (failed.has(x.key) ? { ...x, error: failed.get(x.key) } : x)));
      setErr(r.message);
      if (savedKeys.size > 0) onPartial?.(r.message);
    } catch {
      setErr("সংরক্ষণ করা যায়নি, ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (queued) return; // with a list the entries are saved from the list
    setErr(null);
    setBusy(true);
    try {
      const amt = Number(amount) || 0;
      if (amt <= 0) throw new Error("টাকার পরিমাণ ০ এর চেয়ে বেশি হতে হবে।");
      const cat = catOf(kind, category);
      const desc = descOf(method, reference, notes);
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
              <MoneyInput value={amount} onValueChange={setAmount} required={!queued} className={`${ctrl} text-base font-bold text-rose-800`} placeholder="০" />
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

          <button type="button" onClick={addToQueue} disabled={busy} className="w-full rounded-xl border-2 border-dashed border-rose-300 px-4 py-2.5 text-sm font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-50">
            + তালিকায় যোগ করুন
          </button>

          {queued && (
            <div className="overflow-hidden rounded-xl border border-rose-200">
              <div className="flex items-center justify-between bg-rose-50 px-3 py-2">
                <span className="text-sm font-bold text-rose-900">📋 জমা হওয়া তালিকা ({toBn(queue.length)}টি)</span>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-700">
                  <input type="checkbox" checked={queue.every((q) => q.checked)} onChange={(e) => setQueue((qs) => qs.map((q) => ({ ...q, checked: e.target.checked })))} className="h-4 w-4" />
                  সব বাছাই
                </label>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-rose-100 bg-white text-left font-bold text-slate-600">
                      <th className="w-9 px-2 py-1.5" />
                      <th className="px-2 py-1.5">খাত</th>
                      <th className="px-2 py-1.5">তারিখ</th>
                      <th className="px-2 py-1.5">প্রদত্ত ব্যক্তি</th>
                      <th className="px-2 py-1.5">মাধ্যম</th>
                      <th className="px-2 py-1.5 text-right">পরিমাণ</th>
                      <th className="px-2 py-1.5">নোট</th>
                      <th className="px-2 py-1.5 text-center">একশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-50">
                    {queue.map((q) => (
                      <Fragment key={q.key}>
                        <tr className={q.checked ? "" : "opacity-50"}>
                          <td className="px-2 py-1.5 text-center"><input type="checkbox" checked={q.checked} onChange={(e) => setQueue((qs) => qs.map((x) => (x.key === q.key ? { ...x, checked: e.target.checked } : x)))} className="h-4 w-4" aria-label="সংরক্ষণের জন্য বাছাই" /></td>
                          <td className="px-2 py-1.5 font-semibold">{catOf(q.kind, q.category)}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">{q.date}</td>
                          <td className="px-2 py-1.5">{q.paidTo || "—"}</td>
                          <td className="px-2 py-1.5">{q.method}</td>
                          <td className="px-2 py-1.5 text-right font-bold text-rose-800">{formatMoney(Number(q.amount))}</td>
                          <td className="px-2 py-1.5 text-slate-600">{[q.reference, q.notes].filter(Boolean).join(" | ") || "—"}</td>
                          <td className="whitespace-nowrap px-2 py-1.5 text-center">
                            <button type="button" onClick={() => editQueued(q)} className="rounded-md border border-rule px-2 py-1 text-xs font-bold text-ink-700 hover:bg-ink-50">✏️ এডিট</button>{" "}
                            <button type="button" onClick={() => setQueue((qs) => qs.filter((x) => x.key !== q.key))} className="rounded-md border border-red-200 px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-50">🗑️ মুছুন</button>
                          </td>
                        </tr>
                        {q.error && (
                          <tr><td colSpan={8} className="bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700">⚠️ {q.error}</td></tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-rose-200 bg-rose-50 px-3 py-2.5" aria-live="polite">
                <span className="text-sm font-bold text-rose-900">বাছাই করা {toBn(picked.length)}টি এন্ট্রি</span>
                <span className="text-xl font-extrabold text-rose-800">{formatMoney(pickedTotal)}</span>
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-rule bg-gray-50 px-4 py-3 sm:px-6">
          <button type="button" onClick={onClose} className="btn-outline text-xs" disabled={busy}>বাতিল</button>
          {queued ? (
            <button type="button" onClick={saveSelected} disabled={busy || picked.length === 0} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50">
              {busy ? "সংরক্ষণ হচ্ছে..." : `নির্বাচিতগুলো সংরক্ষণ করুন (${toBn(picked.length)}টি)`}
            </button>
          ) : (
            <button type="submit" disabled={busy} className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50">
              {busy ? "সংরক্ষণ হচ্ছে..." : "খরচ সংরক্ষণ করুন"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
