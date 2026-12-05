"use client";

import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { NumericField } from "@/components/numeric-field";
import { recordPosExpenseAction, transferPosCashAction } from "@/server/actions/pos";

export function TransferForm({ accounts, today }: { accounts: { id: string; name: string }[]; today: string }) {
  const [amount, setAmount] = useState<number | "">("");
  const [dir, setDir] = useState<"IN" | "OUT">("IN");
  return (
    <ActionForm action={transferPosCashAction} className="space-y-3">
      <h3 className="font-bold">মূল ক্যাশের সাথে লেনদেন</h3>
      <p className="text-xs text-slate-500">এটিই POS-এর একমাত্র সংযোগ — মূল হিসাবে একটি জার্নাল ভাউচার হয়: &lsquo;সুপারশপ POS ক্যাশ&rsquo; ↔ নির্বাচিত নগদ/ব্যাংক।</p>
      <div className="grid grid-cols-2 gap-2">
        <label className={`cursor-pointer rounded-md border p-2 text-center text-sm font-semibold ${dir === "IN" ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200"}`}>
          <input type="radio" name="direction" value="IN" checked={dir === "IN"} onChange={() => setDir("IN")} className="sr-only" /> মূল ক্যাশ থেকে নিন (POS-এ আসবে)
        </label>
        <label className={`cursor-pointer rounded-md border p-2 text-center text-sm font-semibold ${dir === "OUT" ? "border-amber-600 bg-amber-50 text-amber-800" : "border-slate-200"}`}>
          <input type="radio" name="direction" value="OUT" checked={dir === "OUT"} onChange={() => setDir("OUT")} className="sr-only" /> মূল ক্যাশে জমা দিন (POS থেকে যাবে)
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="মূল নগদ / ব্যাংক হিসাব" name="accountId">
          <select id="accountId" name="accountId" className="input w-full" defaultValue="">
            <option value="" disabled>— নির্বাচন করুন —</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        <Field label="পরিমাণ" name="amount"><NumericField id="amount" name="amount" value={amount} onValueChange={setAmount} className="input w-full text-right" /></Field>
        <Field label="তারিখ" name="day"><input id="day" name="day" type="date" defaultValue={today} className="input w-full" /></Field>
        <Field label="নোট" name="note"><input id="note" name="note" className="input w-full" maxLength={200} /></Field>
      </div>
      <SubmitButton>{dir === "IN" ? "মূল ক্যাশ থেকে নিন" : "মূল ক্যাশে জমা দিন"}</SubmitButton>
    </ActionForm>
  );
}

export function ExpenseForm() {
  const [amount, setAmount] = useState<number | "">("");
  return (
    <ActionForm action={recordPosExpenseAction} className="space-y-3">
      <h3 className="font-bold">POS খরচ (ক্যাশ বাক্স থেকে)</h3>
      <Field label="খাত" name="head"><input id="head" name="head" className="input w-full" maxLength={80} placeholder="যেমন: গ্যাস, বিদ্যুৎ, মজুরি, প্যাকেট" /></Field>
      <Field label="পরিমাণ" name="amount"><NumericField id="amount" name="amount" value={amount} onValueChange={setAmount} className="input w-full text-right" /></Field>
      <Field label="নোট" name="note"><input id="note" name="note" className="input w-full" maxLength={200} /></Field>
      <SubmitButton>খরচ লিখুন</SubmitButton>
    </ActionForm>
  );
}
