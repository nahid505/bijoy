"use client";

import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { NumericField } from "@/components/numeric-field";
import { savePosProductAction } from "@/server/actions/pos";

export interface ProductDraft {
  id: string | null;
  name: string;
  code: string;
  barcode: string;
  category: string;
  kind: "PURCHASED" | "PRODUCED" | "RAW";
  unit: string;
  packSize: number;
  costPrice: number;
  salePrice: number;
  wholesalePrice: number;
  minStock: number;
  trackBatch: boolean;
  isActive: boolean;
}

export const EMPTY_PRODUCT: ProductDraft = {
  id: null, name: "", code: "", barcode: "", category: "", kind: "PURCHASED", unit: "পিস", packSize: 1, costPrice: 0, salePrice: 0, wholesalePrice: 0, minStock: 0, trackBatch: false, isActive: true,
};

const randomBarcode = () => "20" + Array.from({ length: 10 }, () => Math.floor(Math.random() * 10)).join("");

/** Create / edit a POS product (the POS has its own product list — nothing here touches the main products). */
export function ProductForm({ draft, cancelHref }: { draft: ProductDraft; cancelHref?: string }) {
  const [kind, setKind] = useState(draft.kind);
  const [barcode, setBarcode] = useState(draft.barcode);
  const [pack, setPack] = useState<number | "">(draft.packSize);
  const [cost, setCost] = useState<number | "">(draft.id ? draft.costPrice : "");
  const [sale, setSale] = useState<number | "">(draft.id ? draft.salePrice : "");
  const [whole, setWhole] = useState<number | "">(draft.id ? draft.wholesalePrice : "");
  const [min, setMin] = useState<number | "">(draft.id ? draft.minStock : "");
  const [open, setOpen] = useState<number | "">("");
  const editing = !!draft.id;
  return (
    <ActionForm action={savePosProductAction.bind(null, draft.id)} className="space-y-3">
      <h3 className="font-bold">{editing ? "পণ্য সম্পাদনা" : "নতুন পণ্য"}</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="নাম *" name="name" className="sm:col-span-2">
          <input id="name" name="name" defaultValue={draft.name} className="input w-full" maxLength={160} />
        </Field>
        <Field label="ধরন" name="kind" hint="কেনা: সরবরাহকারী থেকে। তৈরি: মিষ্টি, দই ইত্যাদি — উৎপাদন এন্ট্রিতে বাড়ে। কাঁচামাল: শুধু উৎপাদনে লাগে, কাউন্টারে বিক্রি হয় না।">
          <select id="kind" name="kind" className="input w-full" value={kind} onChange={(e) => setKind(e.target.value as ProductDraft["kind"])}>
            <option value="PURCHASED">কেনা পণ্য</option>
            <option value="PRODUCED">নিজেরা তৈরি পণ্য</option>
            <option value="RAW">কাঁচামাল</option>
          </select>
        </Field>
        <Field label="কোড" name="code"><input id="code" name="code" defaultValue={draft.code} className="input w-full" maxLength={60} /></Field>
        <Field label="বারকোড" name="barcode">
          <div className="flex gap-1">
            <input id="barcode" name="barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} className="input w-full" maxLength={60} />
            <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => setBarcode(randomBarcode())}>তৈরি</button>
          </div>
        </Field>
        <Field label="ক্যাটাগরি" name="category"><input id="category" name="category" defaultValue={draft.category} className="input w-full" maxLength={80} placeholder="যেমন: মিষ্টি, দই, বিস্কুট" /></Field>
        <Field label="একক" name="unit"><input id="unit" name="unit" defaultValue={draft.unit} className="input w-full" maxLength={20} placeholder="পিস / কেজি / লিটার" /></Field>
        <Field label="প্যাক সাইজ (১ প্যাকে কত একক)" name="packSize"><NumericField id="packSize" name="packSize" value={pack} onValueChange={setPack} className="input w-full text-right" /></Field>
        <Field label="ন্যূনতম স্টক (সতর্কতা)" name="minStock"><NumericField id="minStock" name="minStock" value={min} onValueChange={setMin} className="input w-full text-right" /></Field>
        <Field label={editing ? "গড় ক্রয়দর (ক্রয়/উৎপাদনে বদলায়)" : "ক্রয়দর (প্রাথমিক)"} name="costPrice">
          {editing ? <input className="input w-full bg-slate-50 text-right" readOnly value={String(cost)} /> : <NumericField id="costPrice" name="costPrice" value={cost} onValueChange={setCost} className="input w-full text-right" />}
          {editing && <input type="hidden" name="costPrice" value={String(cost)} />}
        </Field>
        <Field label="খুচরা বিক্রয়মূল্য" name="salePrice"><NumericField id="salePrice" name="salePrice" value={sale} onValueChange={setSale} className="input w-full text-right" /></Field>
        <Field label="পাইকারি মূল্য (ঐচ্ছিক)" name="wholesalePrice"><NumericField id="wholesalePrice" name="wholesalePrice" value={whole} onValueChange={setWhole} className="input w-full text-right" /></Field>
        {!editing && <Field label="প্রারম্ভিক স্টক" name="openingStock" hint="ব্যাচ ট্র্যাকিং পণ্যে ক্রয় দিয়ে তুলুন"><NumericField id="openingStock" name="openingStock" value={open} onValueChange={setOpen} className="input w-full text-right" /></Field>}
      </div>
      <div className="flex flex-wrap items-center gap-5 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="trackBatch" defaultChecked={draft.trackBatch} /> ব্যাচ ও মেয়াদ ট্র্যাক করুন (মিষ্টি, দই ইত্যাদি)</label>
        {editing && <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={draft.isActive} /> সক্রিয়</label>}
      </div>
      <div className="flex gap-2">
        <SubmitButton>{editing ? "হালনাগাদ করুন" : "পণ্য যোগ করুন"}</SubmitButton>
        {cancelHref && <a href={cancelHref} className="btn-secondary">বাতিল</a>}
      </div>
    </ActionForm>
  );
}
