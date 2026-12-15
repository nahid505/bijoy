"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveCompanyDepotSettingsAction } from "@/server/actions/company-depot";

export interface CashOption { id: string; name: string; balance: string }
export interface MemberOption { userId: string; name: string; email: string; roleName: string; otherCash: number }

export function SettingsForm({ cashOptions, members, initialCash, initialUsers }: { cashOptions: CashOption[]; members: MemberOption[]; initialCash: string; initialUsers: string[] }) {
  const router = useRouter();
  const [cash, setCash] = useState(initialCash);
  const [users, setUsers] = useState<string[]>(initialUsers);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) => setUsers((u) => (u.includes(id) ? u.filter((x) => x !== id) : [...u, id]));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setMsg(null);
    if (!cash) return setMsg({ ok: false, text: "একটি ক্যাশ অ্যাকাউন্ট বাছাই করুন।" });
    setBusy(true);
    try {
      const r = await saveCompanyDepotSettingsAction(cash, users);
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) router.refresh();
    } catch {
      setMsg({ ok: false, text: "সংরক্ষণ করা যায়নি, আবার চেষ্টা করুন।" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-6 text-base">
      {msg && <div className={`rounded-xl border p-3 text-sm font-bold ${msg.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{msg.ok ? "✔" : "⚠️"} {msg.text}</div>}

      <section className="rounded-2xl border border-rule bg-white p-4 shadow-2xs sm:p-5">
        <h2 className="text-lg font-bold text-ink-900">১. ডিপো কমিশনের ক্যাশ অ্যাকাউন্ট</h2>
        <p className="mt-1 text-sm text-slate-600">অনুমোদিত কমিশন ও ব্যয় (মাধ্যম ‘ক্যাশ’) এই ক্যাশে যোগ ও বিয়োগ হবে। এটিই ডিফল্ট ও অনুমোদিত ক্যাশ।</p>
        <div className="mt-3 grid gap-2">
          {cashOptions.map((c) => (
            <label key={c.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 ${cash === c.id ? "border-brand-600 bg-brand-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <span className="flex items-center gap-3">
                <input type="radio" name="cash" checked={cash === c.id} onChange={() => setCash(c.id)} className="h-5 w-5" />
                <span className="font-bold text-ink-900">{c.name}</span>
              </span>
              <span className="text-sm font-bold text-slate-600">বর্তমান ব্যালেন্স: {c.balance}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-rule bg-white p-4 shadow-2xs sm:p-5">
        <h2 className="text-lg font-bold text-ink-900">২. এই ক্যাশ যে হিসাবরক্ষক পরিচালনা করবেন</h2>
        <p className="mt-1 text-sm text-slate-600">নির্ধারিত হিসাবরক্ষক সিস্টেমে শুধু এই ক্যাশ অ্যাকাউন্টটিই দেখবেন (ডিপো ড্যাশবোর্ড, এন্ট্রি, অপেক্ষমান লেনদেন, ডেইলী জমা-খরচ ইত্যাদি)। তাঁর এন্ট্রি ‘অপেক্ষমান’ থাকবে, আপনি অনুমোদন করলে ক্যাশে যোগ হবে।</p>
        <div className="mt-3 grid gap-2">
          {members.length === 0 ? (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">মালিক ছাড়া কোনো সদস্য নেই। আগে ব্যবহারকারী ও রোল তৈরি করুন।</p>
          ) : (
            members.map((m) => (
              <label key={m.userId} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 ${users.includes(m.userId) ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                <input type="checkbox" checked={users.includes(m.userId)} onChange={() => toggle(m.userId)} className="h-5 w-5" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-ink-900">{m.name} <span className="text-xs font-semibold text-slate-500">· {m.roleName}</span></span>
                  <span className="block truncate text-xs text-slate-500">{m.email}</span>
                  {m.otherCash > 0 && <span className="block text-xs font-semibold text-amber-700">এই ব্যবহারকারীর আরও {m.otherCash}টি ক্যাশ/ব্যাংক নির্ধারিত আছে — সেগুলোও দেখতে পাবেন।</span>}
                </span>
              </label>
            ))
          )}
        </div>
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs font-semibold text-amber-900">সতর্কতা: কাউকে তালিকা থেকে বাদ দিলে এবং তাঁর আর কোনো ক্যাশ নির্ধারিত না থাকলে তিনি আবার সব ক্যাশ অ্যাকাউন্ট দেখতে পাবেন।</p>
      </section>

      <button type="submit" disabled={busy} className="rounded-xl bg-brand-600 px-6 py-3 text-base font-bold text-white shadow-xs hover:bg-brand-700 disabled:opacity-50">{busy ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</button>
    </form>
  );
}
