"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NumericField } from "@/components/numeric-field";
import { useToast } from "@/components/toaster";
import { formatMoney, formatQty } from "@/lib/format";
import { savePosReturnAction } from "@/server/actions/pos";

export interface ReturnItem {
  id: string;
  name: string;
  batchNo: string | null;
  unit: string | null;
  sold: number;
  returned: number;
  unitNet: number;
}

export function ReturnForm({ saleId, billNo, ratio, paidLeft, items, currency, shiftOpen }: { saleId: string; billNo: string; ratio: number; paidLeft: number; items: ReturnItem[]; currency: string; shiftOpen: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [qty, setQty] = useState<Record<string, number | "">>({});
  const [kind, setKind] = useState<"RETURN" | "EXCHANGE">("RETURN");
  const [method, setMethod] = useState<"CASH" | "BANK" | "MOBILE">("CASH");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ returnNo: string; amount: number; kind: "RETURN" | "EXCHANGE" } | null>(null);

  const amount = Math.round(items.reduce((s, i) => s + (Number(qty[i.id]) || 0) * i.unitNet * ratio, 0) * 100) / 100;
  const payable = kind === "RETURN" ? Math.min(amount, paidLeft) : amount;

  async function submit() {
    const lines = items.map((i) => ({ saleItemId: i.id, quantity: Number(qty[i.id]) || 0 })).filter((l) => l.quantity > 0);
    if (!lines.length) return toast("ফেরতের পরিমাণ দিন", "error");
    setBusy(true);
    const res = await savePosReturnAction({ saleId, kind, refundMethod: method, lines, reason: reason.trim() || undefined });
    setBusy(false);
    if (!res.ok) return toast(res.message, "error");
    setDone({ returnNo: res.data.returnNo, amount: res.data.amount, kind: res.data.kind });
    toast(`${res.data.returnNo} সংরক্ষিত`, "success");
    router.refresh();
  }

  if (done) {
    return (
      <div className="card space-y-3 p-5">
        <h3 className="text-lg font-bold text-emerald-700">✔ {done.returnNo} সংরক্ষিত</h3>
        {done.kind === "RETURN" ? (
          <p>গ্রাহককে ফেরত দিন: <b>{formatMoney(done.amount, currency)}</b></p>
        ) : (
          <p>
            এক্সচেঞ্জ ক্রেডিট <b>{formatMoney(done.amount, currency)}</b> তৈরি হয়েছে। কাউন্টারে নতুন পণ্য বিক্রির সময় ‘এক্সচেঞ্জ ক্রেডিট’-এ এই টাকা ও রিটার্ন নং <b>{done.returnNo}</b> দিন।
          </p>
        )}
        <div className="flex gap-2">
          <Link prefetch={false} href="/pos" className="btn-primary">কাউন্টারে যান</Link>
          <Link prefetch={false} href="/pos/returns" className="btn-secondary">আরেকটি রিটার্ন</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="card space-y-4 p-4">
      <h3 className="font-bold">বিল {billNo} — ফেরতের পণ্য</h3>
      {!shiftOpen && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">রিটার্ন নিতে আগে কাউন্টার পাতা থেকে নিজের শিফট চালু করুন।</p>}
      <table className="table w-full text-sm">
        <thead><tr><th>পণ্য</th><th className="num">বিক্রি</th><th className="num">আগে ফেরত</th><th className="w-28 text-right">এবার ফেরত</th></tr></thead>
        <tbody>
          {items.map((i) => {
            const left = Math.round((i.sold - i.returned) * 1000) / 1000;
            return (
              <tr key={i.id}>
                <td>{i.name}{i.batchNo ? <span className="block text-xs text-slate-400">ব্যাচ {i.batchNo}</span> : null}</td>
                <td className="num">{formatQty(i.sold)} {i.unit}</td>
                <td className="num">{formatQty(i.returned)}</td>
                <td>
                  {left > 0 ? (
                    <NumericField value={qty[i.id] ?? ""} onValueChange={(v) => setQty((s) => ({ ...s, [i.id]: v }))} className="input h-9 w-full px-2 text-right" placeholder={`≤ ${formatQty(left)}`} />
                  ) : (
                    <span className="block text-right text-xs text-slate-400">সব ফেরত</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          ধরন
          <select value={kind} onChange={(e) => setKind(e.target.value as "RETURN" | "EXCHANGE")} className="input mt-1 w-full">
            <option value="RETURN">রিটার্ন (টাকা ফেরত)</option>
            <option value="EXCHANGE">এক্সচেঞ্জ (ক্রেডিট নিয়ে নতুন পণ্য)</option>
          </select>
        </label>
        {kind === "RETURN" && (
          <label className="text-sm">
            ফেরত মাধ্যম
            <select value={method} onChange={(e) => setMethod(e.target.value as "CASH" | "BANK" | "MOBILE")} className="input mt-1 w-full">
              <option value="CASH">নগদ (শিফটের ক্যাশ কমবে)</option>
              <option value="BANK">ব্যাংক / কার্ড</option>
              <option value="MOBILE">মোবাইল ব্যাংকিং</option>
            </select>
          </label>
        )}
        <label className="text-sm sm:col-span-3">
          কারণ
          <input value={reason} onChange={(e) => setReason(e.target.value)} className="input mt-1 w-full" maxLength={300} placeholder="যেমন: ত্রুটিপূর্ণ, ভুল পণ্য" />
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <div className="text-sm">
          {kind === "RETURN" ? "ফেরত দেওয়া হবে" : "এক্সচেঞ্জ ক্রেডিট"}: <b className="text-lg">{formatMoney(payable, currency)}</b>
          {kind === "RETURN" && amount > paidLeft + 0.005 && <span className="ml-2 text-xs text-amber-700">(বিলে পরিশোধিত {formatMoney(paidLeft, currency)} এর বেশি ফেরত হয় না — বাকি অংশ বাকি-তে ছিল)</span>}
        </div>
        <button type="button" onClick={submit} disabled={busy || !shiftOpen} className="btn-primary">{busy ? "সংরক্ষণ হচ্ছে…" : "রিটার্ন সংরক্ষণ করুন"}</button>
      </div>
    </div>
  );
}
