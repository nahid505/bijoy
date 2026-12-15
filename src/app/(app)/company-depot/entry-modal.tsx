"use client";

// ডিপো কমিশন ও ব্যয় হিসাব: add / edit modal for a commission or an expense entry, the two add buttons and the row actions.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { NumericField } from "@/components/numeric-field";
import { toDateInput } from "@/lib/format";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from "@/lib/company-depot";
import {
  deleteCompanyDepotCommissionAction,
  approveCompanyDepotEntryAction,
  deleteCompanyDepotExpenseAction,
  companyDepotFormOptionsAction,
  rejectCompanyDepotEntryAction,
  saveCompanyDepotCommissionAction,
  saveCompanyDepotExpenseAction,
} from "@/server/actions/company-depot";

export type EntryKind = "commission" | "expense";

export interface EntryInitial {
  id: string;
  day: string;
  amount: number;
  method: string;
  bankAccountId?: string;
  note: string;
  /** commission only */
  reference?: string;
  /** expense only */
  category?: string;
}

const ctrl = "input w-full min-w-0";

export function EntryModal({ kind, initial, onClose }: { kind: EntryKind; initial?: EntryInitial; onClose: () => void }) {
  const router = useRouter();
  const isCommission = kind === "commission";
  const [date, setDate] = useState(initial?.day ?? toDateInput());
  const [amount, setAmount] = useState<number | "">(initial?.amount ?? "");
  const [method, setMethod] = useState(initial?.method ?? "CASH");
  const [bankAccountId, setBankAccountId] = useState(initial?.bankAccountId ?? "");
  const [banks, setBanks] = useState<{ id: string; name: string }[] | null>(null);
  const [cashName, setCashName] = useState<string | null>(null);
  const [category, setCategory] = useState(initial?.category ?? EXPENSE_CATEGORIES[0].key);
  const [reference, setReference] = useState(initial?.reference ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // which cash ledger the entry will use, and the bank ledgers this member may pick from
  useEffect(() => {
    companyDepotFormOptionsAction().then((o) => {
      setBanks(o.banks);
      setCashName(o.cash?.name ?? null);
      setBankAccountId((cur) => (cur && o.banks.some((x) => x.id === cur) ? cur : (o.banks[0]?.id ?? "")));
    }).catch(() => setBanks([]));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr(null);
    if (typeof amount !== "number" || amount <= 0) return setErr("টাকার পরিমাণ ০ এর চেয়ে বেশি হতে হবে।");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("date", date);
      fd.set("amount", String(amount));
      fd.set("method", method);
      if (method === "BANK") fd.set("bankAccountId", bankAccountId);
      fd.set("note", note);
      if (isCommission) fd.set("reference", reference);
      else fd.set("category", category);
      const r = isCommission ? await saveCompanyDepotCommissionAction(initial?.id ?? null, fd) : await saveCompanyDepotExpenseAction(initial?.id ?? null, fd);
      if (!r.ok) {
        setErr(r.message);
        return;
      }
      router.refresh();
      onClose();
      if (r.pending) window.alert(r.message);
    } catch {
      setErr("সংরক্ষণ করা যায়নি, ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  }

  const tone = isCommission ? { title: "text-emerald-900", ring: "border-emerald-600 bg-emerald-50 text-emerald-900", btn: "bg-emerald-600 hover:bg-emerald-700", amt: "text-emerald-800" } : { title: "text-rose-900", ring: "border-rose-600 bg-rose-50 text-rose-900", btn: "bg-rose-600 hover:bg-rose-700", amt: "text-rose-800" };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
      <form onSubmit={submit} className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:max-h-[90vh]">
        <div className="flex shrink-0 items-center justify-between border-b border-rule px-4 py-3 sm:px-6 sm:py-4">
          <h3 className={`text-lg font-bold ${tone.title}`}>
            {isCommission ? "💰" : "💸"} {initial ? (isCommission ? "কমিশন এন্ট্রি সংশোধন" : "ব্যয় এন্ট্রি সংশোধন") : isCommission ? "কমিশন যোগ করুন" : "ব্যয় যোগ করুন"}
          </h3>
          <button type="button" onClick={onClose} className="shrink-0 text-xl font-bold text-ink-400 hover:text-ink-700" aria-label="বন্ধ করুন">✕</button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 text-sm sm:px-6 sm:text-base">
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">{isCommission ? "অনুমোদনের পর এই টাকা মূল ব্যবসার ক্যাশ/ব্যাংকে যোগ হবে।" : "অনুমোদনের পর এই টাকা মূল ব্যবসার ক্যাশ/ব্যাংক থেকে কমবে।"} অনুমোদনের আগে ক্যাশে কোনো পরিবর্তন হয় না।</p>
          {err && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">⚠️ {err}</div>}

          {!isCommission && (
            <div>
              <label className="mb-1 block font-semibold text-ink-700">খরচের খাত *</label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {EXPENSE_CATEGORIES.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setCategory(c.key)}
                    className={`rounded-lg border px-3 py-2.5 text-left text-sm font-bold transition ${category === c.key ? tone.ring : "border-slate-200 bg-white text-ink-700 hover:bg-slate-50"}`}
                  >
                    {c.icon} {c.label}
                    <span className="block text-xs font-medium text-slate-500">{c.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="mb-1 block font-semibold text-ink-700">তারিখ *</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={ctrl} required />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block font-semibold text-ink-700">টাকার পরিমাণ (৳) *</label>
              <NumericField min="0.01" value={amount} onValueChange={setAmount} required className={`${ctrl} text-lg font-bold ${tone.amt}`} placeholder="০" />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-ink-700">{isCommission ? "কমিশন যেভাবে পাওয়া গেছে" : "যেভাবে পরিশোধ করা হয়েছে"} *</label>
            <div className="flex gap-2">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMethod(m.key)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-sm font-bold transition ${method === m.key ? tone.ring : "border-slate-200 bg-white text-ink-700 hover:bg-slate-50"}`}
                >
                  {m.key === "CASH" ? "💵" : "🏦"} {m.label}{m.key === "CASH" && cashName ? ` (${cashName})` : ""}
                </button>
              ))}
            </div>
          </div>

          {method === "BANK" && (
            <div>
              <label className="mb-1 block font-semibold text-ink-700">ব্যাংক হিসাব *</label>
              {banks && banks.length === 0 ? (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm font-semibold text-amber-900">কোনো ব্যাংক হিসাব নেই। হিসাব → হিসাবের তালিকা থেকে একটি ব্যাংক হিসাব খুলুন, অথবা ‘ক্যাশ’ বাছাই করুন।</p>
              ) : (
                <select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} className={ctrl} disabled={!banks}>
                  {!banks && <option>লোড হচ্ছে…</option>}
                  {banks?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              )}
            </div>
          )}

          {isCommission && (
            <div>
              <label className="mb-1 block font-semibold text-ink-700">রেফারেন্স / বিল / পিরিয়ড নোট</label>
              <input value={reference} onChange={(e) => setReference(e.target.value)} className={ctrl} maxLength={200} placeholder="যেমন: নভেম্বর ২০২৬ এর কমিশন বিল" />
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-ink-700">নোট</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} className={ctrl} maxLength={500} placeholder={isCommission ? "অতিরিক্ত কিছু লেখার থাকলে" : "যেমন: ট্রাকের ডিজেল, ড্রাইভারের ট্রিপ ভাতা"} />
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-rule bg-gray-50 px-4 py-3 sm:px-6">
          <button type="button" onClick={onClose} className="btn-outline" disabled={busy}>বাতিল</button>
          <button type="submit" disabled={busy} className={`rounded-lg px-5 py-2.5 text-sm font-bold text-white shadow-xs disabled:opacity-50 ${tone.btn}`}>
            {busy ? "সংরক্ষণ হচ্ছে…" : initial ? "সংশোধন সংরক্ষণ করুন" : "সংরক্ষণ করুন"}
          </button>
        </div>
      </form>
    </div>
  );
}

/** "+ কমিশন যোগ করুন" / "+ ব্যয় যোগ করুন" (only those the role may enter). */
export function AddButtons({ kinds, size = "lg" }: { kinds: EntryKind[]; size?: "lg" | "sm" }) {
  const [open, setOpen] = useState<EntryKind | null>(null);
  const pad = size === "lg" ? "px-5 py-3 text-base" : "px-3.5 py-2 text-sm";
  return (
    <>
      {kinds.includes("commission") && (
        <button type="button" onClick={() => setOpen("commission")} className={`rounded-xl bg-emerald-600 font-bold text-white shadow-xs hover:bg-emerald-700 ${pad}`}>
          + কমিশন যোগ করুন
        </button>
      )}
      {kinds.includes("expense") && (
        <button type="button" onClick={() => setOpen("expense")} className={`rounded-xl bg-rose-600 font-bold text-white shadow-xs hover:bg-rose-700 ${pad}`}>
          + ব্যয় যোগ করুন
        </button>
      )}
      {open && <EntryModal kind={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Edit and delete of one list row (company_depot:manage). */
export function RowActions({ kind, entry }: { kind: EntryKind; entry: EntryInitial }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (busy) return;
    if (!window.confirm(`এই ${kind === "commission" ? "কমিশন" : "ব্যয়"} এন্ট্রিটি মুছে ফেলবেন? এটি আর ফেরানো যাবে না।`)) return;
    setBusy(true);
    try {
      const r = kind === "commission" ? await deleteCompanyDepotCommissionAction(entry.id) : await deleteCompanyDepotExpenseAction(entry.id);
      if (!r.ok) window.alert(r.message);
      else router.refresh();
    } catch {
      window.alert("মুছে ফেলা যায়নি, আবার চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center justify-center gap-1.5">
      <button type="button" onClick={() => setEditing(true)} className="rounded-md border border-rule px-2 py-1 text-xs font-bold text-ink-700 hover:bg-ink-50" title="সংশোধন করুন">✏️ সংশোধন</button>
      <button type="button" onClick={remove} disabled={busy} className="rounded-md border border-red-200 px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50" title="মুছে ফেলুন">🗑️ মুছুন</button>
      {editing && <EntryModal kind={kind} initial={entry} onClose={() => setEditing(false)} />}
    </div>
  );
}

/** Approve / reject of one waiting entry (company_depot:approve). */
export function ReviewActions({ kind, id }: { kind: EntryKind; id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(decision: "approve" | "reject") {
    if (busy) return;
    let reason = "";
    if (decision === "approve") {
      if (!window.confirm("এই লেনদেন অনুমোদন করলে এটি মূল কমিশন/ব্যয় ও লাভ-ক্ষতির হিসাবে যোগ হবে। অনুমোদন করবেন?")) return;
    } else {
      const r = window.prompt("বাতিলের কারণ লিখুন (ঐচ্ছিক)। হিসাবরক্ষক এটি দেখে সংশোধন করে আবার পাঠাতে পারবেন।", "");
      if (r === null) return;
      reason = r;
    }
    setBusy(true);
    try {
      const res = decision === "approve" ? await approveCompanyDepotEntryAction(kind, id) : await rejectCompanyDepotEntryAction(kind, id, reason);
      if (!res.ok) window.alert(res.message);
      router.refresh();
    } catch {
      window.alert("সম্পন্ন করা যায়নি, আবার চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center justify-center gap-1.5">
      <button type="button" onClick={() => run("approve")} disabled={busy} className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">✔ অনুমোদন করুন</button>
      <button type="button" onClick={() => run("reject")} disabled={busy} className="rounded-md border border-red-300 bg-white px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">✖ বাতিল করুন</button>
    </div>
  );
}
