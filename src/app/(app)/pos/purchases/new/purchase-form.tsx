"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { NumericField } from "@/components/numeric-field";
import { useToast } from "@/components/toaster";
import { formatMoney } from "@/lib/format";
import { savePosPurchaseAction } from "@/server/actions/pos";

export interface PurchaseProduct {
  id: string;
  name: string;
  unit: string;
  packSize: number;
  costPrice: number;
  trackBatch: boolean;
}
interface Line {
  key: number;
  productId: string;
  quantity: number | "";
  pack: boolean;
  unitCost: number | "";
  batchNo: string;
  expiryDay: string;
}

let seq = 1;
const blank = (): Line => ({ key: seq++, productId: "", quantity: "", pack: false, unitCost: "", batchNo: "", expiryDay: "" });
const n = (v: number | "") => (v === "" ? 0 : v);

export function PurchaseForm({ products, suppliers, today, currency, cashBalance }: { products: PurchaseProduct[]; suppliers: { id: string; name: string }[]; today: string; currency: string; cashBalance: number }) {
  const router = useRouter();
  const toast = useToast();
  const [day, setDay] = useState(today);
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [discount, setDiscount] = useState<number | "">("");
  const [paid, setPaid] = useState<number | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const pm = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const subtotal = lines.reduce((s, l) => s + Math.round(n(l.quantity) * n(l.unitCost) * 100) / 100, 0);
  const total = Math.max(0, Math.round((subtotal - n(discount)) * 100) / 100);
  const due = Math.round((total - n(paid)) * 100) / 100;
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  async function submit() {
    setBusy(true);
    const r = await savePosPurchaseAction({
      day,
      supplierId: supplierId || null,
      invoiceNo: invoiceNo || undefined,
      lines: lines.filter((l) => l.productId).map((l) => ({ productId: l.productId, quantity: n(l.quantity), pack: l.pack, unitCost: n(l.unitCost), batchNo: l.batchNo || undefined, expiryDay: l.expiryDay || undefined })),
      discount: n(discount),
      paid: n(paid),
      note: note || undefined,
    });
    setBusy(false);
    if (!r.ok) return toast(r.message, "error");
    toast(`ক্রয় ${r.data.purchaseNo} সংরক্ষিত হয়েছে`, "success");
    router.push("/pos/purchases");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="card grid gap-3 p-4 sm:grid-cols-4">
        <label className="block"><span className="label">তারিখ</span><input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="input w-full" /></label>
        <label className="block"><span className="label">সরবরাহকারী</span>
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="input w-full">
            <option value="">— নগদ / সরবরাহকারী ছাড়া —</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="block"><span className="label">চালান / মেমো নং</span><input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} className="input w-full" maxLength={60} /></label>
        <label className="block"><span className="label">নোট</span><input value={note} onChange={(e) => setNote(e.target.value)} className="input w-full" maxLength={300} /></label>
      </div>

      <div className="panel overflow-x-auto">
        <table className="table">
          <thead><tr><th>পণ্য</th><th className="num">পরিমাণ</th><th>একক</th><th className="num">দর</th><th>ব্যাচ</th><th>মেয়াদ</th><th className="num">মোট</th><th /></tr></thead>
          <tbody>
            {lines.map((l) => {
              const p = pm.get(l.productId);
              return (
                <tr key={l.key}>
                  <td>
                    <select value={l.productId} onChange={(e) => { const q = pm.get(e.target.value); set(l.key, { productId: e.target.value, unitCost: q && q.costPrice > 0 ? q.costPrice : l.unitCost }); }} className="input w-56">
                      <option value="">— পণ্য —</option>
                      {products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </td>
                  <td><NumericField value={l.quantity} onValueChange={(v) => set(l.key, { quantity: v })} className="input w-24 text-right" aria-label="পরিমাণ" /></td>
                  <td>
                    <select value={l.pack ? "pack" : "unit"} onChange={(e) => set(l.key, { pack: e.target.value === "pack" })} className="input w-28" disabled={!p}>
                      <option value="unit">{p?.unit ?? "একক"}</option>
                      {p && p.packSize > 1 && <option value="pack">প্যাক (×{p.packSize})</option>}
                    </select>
                  </td>
                  <td><NumericField value={l.unitCost} onValueChange={(v) => set(l.key, { unitCost: v })} className="input w-24 text-right" aria-label="দর" /></td>
                  <td><input value={l.batchNo} onChange={(e) => set(l.key, { batchNo: e.target.value })} className={`input w-28 ${p?.trackBatch && !l.batchNo ? "ring-1 ring-amber-400" : ""}`} placeholder={p?.trackBatch ? "আবশ্যক" : "ঐচ্ছিক"} maxLength={60} /></td>
                  <td><input type="date" value={l.expiryDay} onChange={(e) => set(l.key, { expiryDay: e.target.value })} className={`input w-36 ${p?.trackBatch && !l.expiryDay ? "ring-1 ring-amber-400" : ""}`} /></td>
                  <td className="num font-semibold">{formatMoney(Math.round(n(l.quantity) * n(l.unitCost) * 100) / 100, currency)}</td>
                  <td><button type="button" className="btn-secondary btn-sm" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))} aria-label="সারি মুছুন">✕</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="p-3"><button type="button" className="btn-secondary btn-sm" onClick={() => setLines((ls) => [...ls, blank()])}>+ আরেকটি পণ্য</button></div>
      </div>

      <div className="card grid gap-3 p-4 sm:grid-cols-5">
        <div><span className="label">মোট</span><p className="text-lg font-bold">{formatMoney(subtotal, currency)}</p></div>
        <label className="block"><span className="label">ছাড়</span><NumericField value={discount} onValueChange={setDiscount} className="input w-full text-right" /></label>
        <div><span className="label">বিল</span><p className="text-lg font-bold">{formatMoney(total, currency)}</p></div>
        <label className="block"><span className="label">এখন নগদ পরিশোধ (POS ক্যাশ: {formatMoney(cashBalance, currency)})</span><NumericField value={paid} onValueChange={setPaid} className="input w-full text-right" /></label>
        <div><span className="label">বাকি থাকবে</span><p className={`text-lg font-bold ${due > 0 ? "text-red-600" : ""}`}>{formatMoney(Math.max(due, 0), currency)}</p></div>
      </div>
      <button type="button" className="btn-primary" disabled={busy || !lines.some((l) => l.productId)} onClick={submit}>{busy ? "সংরক্ষণ হচ্ছে…" : "ক্রয় সংরক্ষণ করুন"}</button>
    </div>
  );
}
