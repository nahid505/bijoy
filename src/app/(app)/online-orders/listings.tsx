"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { saveListingAction } from "@/server/actions/online-orders";

export interface Listing {
  id: string;
  name: string;
  unit: string;
  isPublic: boolean;
  price: number | null;
  stock: number;
}

function Row({ p }: { p: Listing }) {
  return (
    // the key makes the inputs take the saved values after each save
    <ActionForm key={`${p.isPublic}-${p.price}-${p.stock}`} action={saveListingAction} className="flex flex-wrap items-end gap-3 py-2">
      <input type="hidden" name="productId" value={p.id} />
      <input type="hidden" name="publicStockWas" value={p.stock} />
      <div className="min-w-[10rem] flex-1">
        <p className="text-sm font-semibold">{p.name}</p>
        <p className="text-xs text-slate-500">{p.unit}{p.isPublic && p.stock <= 0 ? <b className="text-red-600"> · স্টক শেষ</b> : null}</p>
      </div>
      <label className="flex h-10 items-center gap-1.5 text-xs">
        <input type="checkbox" name="isPublic" defaultChecked={p.isPublic} />
        পাবলিক পেজে দেখান
      </label>
      <label className="text-xs">
        পাবলিক রেট
        <input name="publicPrice" type="text" inputMode="decimal" data-numeric defaultValue={p.price ?? ""} className="input-num mt-1 w-28" />
      </label>
      <label className="text-xs">
        পাবলিক স্টক
        <input name="publicStock" type="text" inputMode="decimal" data-numeric defaultValue={p.stock} className="input-num mt-1 w-28" />
      </label>
      <SubmitButton>সংরক্ষণ</SubmitButton>
    </ActionForm>
  );
}

/** Online rate and quantity of the store's products, editable in place; any other product can be added. */
export function StoreListings({ products }: { products: Listing[] }) {
  const [adding, setAdding] = useState("");
  const listed = products.filter((p) => p.isPublic);
  const others = products.filter((p) => !p.isPublic);
  const picked = others.find((p) => p.id === adding);
  return (
    <section className="panel mt-4 p-4">
      <h2 className="text-sm font-semibold text-ink-800">অনলাইন স্টোরের পণ্য ({listed.length})</h2>
      <p className="mb-2 text-xs text-slate-500">এই রেট ও স্টক শুধু পাবলিক পেজের জন্য — মূল হিসাবের দর বা গুদামের স্টক বদলায় না।</p>
      <div className="divide-y divide-rule">
        {listed.map((p) => <Row key={p.id} p={p} />)}
      </div>
      {others.length > 0 && (
        <div className="mt-3 border-t border-rule pt-3">
          <label className="text-sm">
            পণ্য যোগ করুন
            <select className="input mt-1 w-full max-w-sm" value={adding} onChange={(e) => setAdding(e.target.value)}>
              <option value="">— পণ্য বাছাই করুন —</option>
              {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {picked && <Row key={picked.id} p={{ ...picked, isPublic: true }} />}
        </div>
      )}
    </section>
  );
}
