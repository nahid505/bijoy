"use client";

import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { NumericField } from "@/components/numeric-field";
import { payPosSupplierAction, savePosSupplierAction } from "@/server/actions/pos";

export interface SupplierDraft {
  id: string | null;
  name: string;
  phone: string;
  address: string;
  openingDue: number;
  isActive: boolean;
}
export const EMPTY_SUPPLIER: SupplierDraft = { id: null, name: "", phone: "", address: "", openingDue: 0, isActive: true };

export function SupplierForm({ draft, cancelHref }: { draft: SupplierDraft; cancelHref?: string }) {
  const [due, setDue] = useState<number | "">(draft.id ? draft.openingDue : "");
  const editing = !!draft.id;
  return (
    <ActionForm action={savePosSupplierAction.bind(null, draft.id)} className="space-y-3">
      <h3 className="font-bold">{editing ? "সরবরাহকারী সম্পাদনা" : "নতুন সরবরাহকারী (কোম্পানি)"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="নাম *" name="name"><input id="name" name="name" defaultValue={draft.name} className="input w-full" maxLength={160} /></Field>
        <Field label="ফোন" name="phone"><input id="phone" name="phone" defaultValue={draft.phone} className="input w-full" maxLength={30} /></Field>
        <Field label="ঠিকানা" name="address"><input id="address" name="address" defaultValue={draft.address} className="input w-full" maxLength={200} /></Field>
        <Field label="আগের বাকি (আমরা দেব)" name="openingDue"><NumericField id="openingDue" name="openingDue" value={due} onValueChange={setDue} className="input w-full text-right" /></Field>
      </div>
      {editing && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" defaultChecked={draft.isActive} /> সক্রিয়</label>}
      <div className="flex gap-2">
        <SubmitButton>{editing ? "হালনাগাদ করুন" : "যোগ করুন"}</SubmitButton>
        {cancelHref && <a href={cancelHref} className="btn-secondary">বাতিল</a>}
      </div>
    </ActionForm>
  );
}

export function PaySupplierForm({ suppliers }: { suppliers: { id: string; name: string; due: number }[] }) {
  const [amount, setAmount] = useState<number | "">("");
  return (
    <ActionForm action={payPosSupplierAction} className="space-y-3">
      <h3 className="font-bold">সরবরাহকারীকে পরিশোধ (POS ক্যাশ থেকে)</h3>
      <Field label="সরবরাহকারী" name="supplierId">
        <select id="supplierId" name="supplierId" className="input w-full" defaultValue="">
          <option value="" disabled>— নির্বাচন করুন —</option>
          {suppliers.filter((s) => s.due > 0).map((s) => <option key={s.id} value={s.id}>{s.name} (বাকি {s.due})</option>)}
        </select>
      </Field>
      <Field label="পরিমাণ" name="amount"><NumericField id="amount" name="amount" value={amount} onValueChange={setAmount} className="input w-full text-right" /></Field>
      <Field label="নোট" name="note"><input id="note" name="note" className="input w-full" maxLength={200} /></Field>
      <SubmitButton>পরিশোধ করুন</SubmitButton>
    </ActionForm>
  );
}
