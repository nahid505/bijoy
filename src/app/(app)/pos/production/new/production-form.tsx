"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { NumericField } from "@/components/numeric-field";
import { useToast } from "@/components/toaster";
import { formatMoney } from "@/lib/format";
import { savePosProductionAction } from "@/server/actions/pos";

export interface ProdProduct {
  id: string;
  name: string;
  unit: string;
  kind: "PURCHASED" | "PRODUCED" | "RAW";
  stock: number;
  costPrice: number;
  trackBatch: boolean;
}
export interface Recipe {
  productId: string;
  yieldQty: number;
  lines: { productId: string; quantity: number }[];
}
interface In {
  key: number;
  productId: string;
  quantity: number | "";
}
let seq = 1;
const n = (v: number | "") => (v === "" ? 0 : v);

export function ProductionForm({ products, recipes, today, currency }: { products: ProdProduct[]; recipes: Recipe[]; today: string; currency: string }) {
  const router = useRouter();
  const toast = useToast();
  const [day, setDay] = useState(today);
  const [outId, setOutId] = useState("");
  const [qty, setQty] = useState<number | "">("");
  const [ins, setIns] = useState<In[]>([{ key: seq++, productId: "", quantity: "" }]);
  const [other, setOther] = useState<number | "">("");
  const [batchNo, setBatchNo] = useState("");
  const [expiryDay, setExpiryDay] = useState("");
  const [note, setNote] = useState("");
  const [saveRecipe, setSaveRecipe] = useState(true);
  const [busy, setBusy] = useState(false);
  const pm = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const out = pm.get(outId);
  const outputs = products.filter((p) => p.kind !== "RAW");
  const recipe = recipes.find((r) => r.productId === outId);

  const material = ins.reduce((s, l) => s + n(l.quantity) * (pm.get(l.productId)?.costPrice ?? 0), 0);
  const total = material + n(other);
  const unitCost = n(qty) > 0 ? total / n(qty) : 0;
  const setIn = (key: number, patch: Partial<In>) => setIns((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function useRecipe() {
    if (!recipe) return;
    const scale = n(qty) > 0 && recipe.yieldQty > 0 ? n(qty) / recipe.yieldQty : 1;
    setIns(recipe.lines.map((l) => ({ key: seq++, productId: l.productId, quantity: Math.round(l.quantity * scale * 1000) / 1000 })));
    if (qty === "") setQty(recipe.yieldQty);
  }

  async function submit() {
    setBusy(true);
    const r = await savePosProductionAction({
      day,
      productId: outId,
      quantity: n(qty),
      inputs: ins.filter((l) => l.productId).map((l) => ({ productId: l.productId, quantity: n(l.quantity) })),
      otherCost: n(other),
      batchNo: batchNo || undefined,
      expiryDay: expiryDay || undefined,
      note: note || undefined,
      saveRecipe,
    });
    setBusy(false);
    if (!r.ok) return toast(r.message, "error");
    toast(`উৎপাদন ${r.data.productionNo} সংরক্ষিত হয়েছে`, "success");
    router.push("/pos/production");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="card grid gap-3 p-4 sm:grid-cols-4">
        <label className="block"><span className="label">তারিখ</span><input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="input w-full" /></label>
        <label className="block"><span className="label">কী তৈরি হলো *</span>
          <select value={outId} onChange={(e) => setOutId(e.target.value)} className="input w-full">
            <option value="">— উৎপাদিত পণ্য —</option>
            {outputs.map((p) => <option key={p.id} value={p.id}>{p.name}{p.kind === "PRODUCED" ? "" : " (কেনা)"}</option>)}
          </select>
        </label>
        <label className="block"><span className="label">পরিমাণ{out ? ` (${out.unit})` : ""} *</span><NumericField value={qty} onValueChange={setQty} className="input w-full text-right" /></label>
        <label className="block"><span className="label">নোট</span><input value={note} onChange={(e) => setNote(e.target.value)} className="input w-full" maxLength={300} /></label>
        <label className="block"><span className="label">{out?.trackBatch ? "ব্যাচ নম্বর *" : "ব্যাচ নম্বর (ঐচ্ছিক)"}</span><input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} className="input w-full" maxLength={60} /></label>
        <label className="block"><span className="label">{out?.trackBatch ? "মেয়াদোত্তীর্ণ *" : "মেয়াদ (ঐচ্ছিক)"}</span><input type="date" value={expiryDay} onChange={(e) => setExpiryDay(e.target.value)} className="input w-full" /></label>
        <label className="block"><span className="label">অন্যান্য খরচ (গ্যাস, মজুরি)</span><NumericField value={other} onValueChange={setOther} className="input w-full text-right" /></label>
        {recipe && <div className="flex items-end"><button type="button" className="btn-secondary" onClick={useRecipe}>সংরক্ষিত রেসিপি ব্যবহার করুন</button></div>}
      </div>

      <div className="panel overflow-x-auto">
        <h3 className="border-b p-3 font-bold">ব্যবহৃত কাঁচামাল (স্টক থেকে কাটা হবে)</h3>
        <table className="table">
          <thead><tr><th>কাঁচামাল / পণ্য</th><th className="num">পরিমাণ</th><th className="num">স্টকে আছে</th><th className="num">দর</th><th className="num">খরচ</th><th /></tr></thead>
          <tbody>
            {ins.map((l) => {
              const p = pm.get(l.productId);
              const short = p && n(l.quantity) > p.stock;
              return (
                <tr key={l.key}>
                  <td>
                    <select value={l.productId} onChange={(e) => setIn(l.key, { productId: e.target.value })} className="input w-60">
                      <option value="">— নির্বাচন —</option>
                      {products.filter((x) => x.id !== outId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </td>
                  <td><NumericField value={l.quantity} onValueChange={(v) => setIn(l.key, { quantity: v })} className={`input w-28 text-right ${short ? "ring-1 ring-red-400" : ""}`} /> {p?.unit}</td>
                  <td className={`num ${short ? "text-red-600" : ""}`}>{p ? p.stock : "—"}</td>
                  <td className="num">{p ? formatMoney(p.costPrice, currency) : "—"}</td>
                  <td className="num font-semibold">{formatMoney(Math.round(n(l.quantity) * (p?.costPrice ?? 0) * 100) / 100, currency)}</td>
                  <td><button type="button" className="btn-secondary btn-sm" onClick={() => setIns((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))} aria-label="সারি মুছুন">✕</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="p-3"><button type="button" className="btn-secondary btn-sm" onClick={() => setIns((ls) => [...ls, { key: seq++, productId: "", quantity: "" }])}>+ আরেকটি কাঁচামাল</button></div>
      </div>

      <div className="card flex flex-wrap items-center gap-x-8 gap-y-2 p-4">
        <div><span className="label">কাঁচামালের খরচ</span><p className="text-lg font-bold">{formatMoney(material, currency)}</p></div>
        <div><span className="label">মোট উৎপাদন খরচ</span><p className="text-lg font-bold">{formatMoney(total, currency)}</p></div>
        <div><span className="label">প্রতি একক খরচ</span><p className="text-lg font-bold">{formatMoney(unitCost, currency)}</p></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={saveRecipe} onChange={(e) => setSaveRecipe(e.target.checked)} /> এটিকে রেসিপি হিসেবে সংরক্ষণ করুন</label>
      </div>
      <button type="button" className="btn-primary" disabled={busy || !outId || n(qty) <= 0 || !ins.some((l) => l.productId)} onClick={submit}>{busy ? "সংরক্ষণ হচ্ছে…" : "উৎপাদন সংরক্ষণ করুন"}</button>
    </div>
  );
}
