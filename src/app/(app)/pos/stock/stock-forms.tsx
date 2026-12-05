"use client";

import { useMemo, useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { NumericField } from "@/components/numeric-field";
import { adjustPosStockAction } from "@/server/actions/pos";

export interface StockProduct {
  id: string;
  name: string;
  barcode: string | null;
  code: string | null;
  unit: string;
  trackBatch: boolean;
}
export interface StockBatch {
  id: string;
  productId: string;
  batchNo: string;
  expiry: string | null;
  qty: number;
}

/** Product box: type a name, code or scan a barcode; resolves to a product id. */
function ProductPick({ products, onPick, listId }: { products: StockProduct[]; onPick: (p: StockProduct | null) => void; listId: string }) {
  const [text, setText] = useState("");
  const label = (p: StockProduct) => `${p.name}${p.barcode ? ` — ${p.barcode}` : p.code ? ` — ${p.code}` : ""}`;
  const find = (v: string) => {
    const s = v.trim().toLowerCase();
    return products.find((p) => label(p).toLowerCase() === s) ?? products.find((p) => p.barcode?.toLowerCase() === s || p.code?.toLowerCase() === s) ?? null;
  };
  return (
    <>
      <input
        list={listId}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onPick(find(e.target.value));
        }}
        className="input w-full"
        placeholder="পণ্যের নাম বা বারকোড"
        autoComplete="off"
      />
      <datalist id={listId}>
        {products.map((p) => (
          <option key={p.id} value={label(p)} />
        ))}
      </datalist>
    </>
  );
}

export function AdjustForm({ products, batches }: { products: StockProduct[]; batches: StockBatch[] }) {
  const [p, setP] = useState<StockProduct | null>(null);
  const [delta, setDelta] = useState<number | "">("");
  const lots = useMemo(() => (p ? batches.filter((b) => b.productId === p.id) : []), [p, batches]);
  return (
    <ActionForm action={adjustPosStockAction} className="space-y-3">
      <h3 className="font-bold">স্টক সমন্বয় (নষ্ট / গণনার পার্থক্য)</h3>
      <Field label="পণ্য" name="productId">
        <ProductPick products={products} onPick={setP} listId="pos-adj-products" />
        <input type="hidden" name="productId" value={p?.id ?? ""} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="পরিমাণ (+ বাড়ে / − কমে)" name="delta">
          <NumericField id="delta" value={delta} onValueChange={setDelta} className="input w-full text-right" placeholder="যেমন: -3" />
          <input type="hidden" name="delta" value={delta === "" ? "" : delta} />
        </Field>
        {lots.length > 0 && (
          <Field label="ব্যাচ" name="batchId">
            <select id="batchId" name="batchId" className="input w-full" defaultValue="">
              <option value="">— নির্দিষ্ট নয় —</option>
              {lots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNo} (আছে {b.qty}{b.expiry ? `, মেয়াদ ${b.expiry}` : ""})
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <Field label="কারণ *" name="note">
        <input id="note" name="note" className="input w-full" maxLength={200} />
      </Field>
      <SubmitButton disabled={!p}>সমন্বয় করুন</SubmitButton>
    </ActionForm>
  );
}
