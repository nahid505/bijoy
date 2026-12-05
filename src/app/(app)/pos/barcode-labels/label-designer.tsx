"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { NumericField } from "@/components/numeric-field";
import { useToast } from "@/components/toaster";
import { code128Svg } from "@/lib/code128";
import { formatMoney } from "@/lib/format";
import { generatePosBarcodeAction } from "@/server/actions/pos";

export interface LabelProduct {
  id: string;
  name: string;
  barcode: string | null;
  code: string | null;
  price: number;
}

const SIZES = {
  "50x30": { w: 50, h: 30, label: "৫০×৩০ মিমি স্টিকার রোল", roll: true },
  "40x25": { w: 40, h: 25, label: "৪০×২৫ মিমি স্টিকার রোল", roll: true },
  "38x25": { w: 38, h: 25, label: "৩৮×২৫ মিমি স্টিকার রোল", roll: true },
  a4: { w: 63, h: 38, label: "A4 শীট (৩ কলাম)", roll: false },
} as const;
type SizeKey = keyof typeof SIZES;

export function LabelDesigner({ products, currency }: { products: LabelProduct[]; currency: string }) {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [copies, setCopies] = useState<Record<string, number | "">>({});
  const [size, setSize] = useState<SizeKey>("50x30");
  const [showName, setShowName] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return products.filter((p) => !s || p.name.toLowerCase().includes(s) || p.barcode?.toLowerCase().includes(s) || p.code?.toLowerCase().includes(s)).slice(0, 80);
  }, [q, products]);
  const chosen = products.filter((p) => (Number(copies[p.id]) || 0) > 0);
  const labels = chosen.flatMap((p) => Array.from({ length: Math.min(Number(copies[p.id]) || 0, 500) }, () => p)).filter((p) => p.barcode);
  const cfg = SIZES[size];

  async function gen(p: LabelProduct) {
    setBusy(p.id);
    const r = await generatePosBarcodeAction(p.id);
    setBusy(null);
    if (!r.ok) return toast(r.message, "error");
    toast(`${p.name}: বারকোড ${r.data.barcode}`, "success");
    router.refresh();
  }

  const css = cfg.roll
    ? `@media print { @page { size: ${cfg.w}mm ${cfg.h}mm; margin: 0; } .lbl { width: ${cfg.w}mm; height: ${cfg.h}mm; break-after: page; page-break-after: always; } }`
    : `@media print { @page { size: A4 portrait; margin: 8mm; } #lbl-sheet { display: grid !important; grid-template-columns: repeat(3, ${cfg.w}mm); gap: 0; } .lbl { width: ${cfg.w}mm; height: ${cfg.h}mm; } }`;

  return (
    <div className="space-y-4">
      <style>{css + ` @media print { .lbl { font-size: 8pt !important; } }`}</style>
      <div className="no-print grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="card p-3">
          <input value={q} onChange={(e) => setQ(e.target.value)} className="input mb-3 w-full" placeholder="পণ্যের নাম বা বারকোড খুঁজুন" />
          <div className="max-h-[28rem] overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="p-1">পণ্য</th>
                  <th className="p-1">বারকোড</th>
                  <th className="w-24 p-1 text-right">কপি</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} className="border-t border-slate-100">
                    <td className="p-1 font-medium">{p.name}<span className="block text-xs text-slate-400">{formatMoney(p.price, currency)}</span></td>
                    <td className="p-1">
                      {p.barcode ? (
                        p.barcode
                      ) : (
                        <button type="button" disabled={busy === p.id} onClick={() => gen(p)} className="btn-ghost btn-sm">
                          {busy === p.id ? "…" : "বারকোড তৈরি করুন"}
                        </button>
                      )}
                    </td>
                    <td className="p-1">
                      <NumericField value={copies[p.id] ?? ""} onValueChange={(v) => setCopies((c) => ({ ...c, [p.id]: v }))} className="input h-8 w-full px-2 text-right" placeholder="০" disabled={!p.barcode} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="card h-fit space-y-3 p-4">
          <label className="block text-sm">
            লেবেলের আকার
            <select value={size} onChange={(e) => setSize(e.target.value as SizeKey)} className="input mt-1 w-full">
              {(Object.keys(SIZES) as SizeKey[]).map((k) => (
                <option key={k} value={k}>{SIZES[k].label}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} /> পণ্যের নাম দেখান</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} /> দাম দেখান</label>
          <p className="text-sm text-slate-600">মোট লেবেল: <b>{labels.length}</b></p>
          <button type="button" className="btn-primary w-full" disabled={!labels.length} onClick={() => window.print()}>🖨 লেবেল প্রিন্ট</button>
          <p className="text-xs text-slate-500">প্রিন্ট ডায়ালগে ‘Margins: None’ ও সঠিক পেপার সাইজ (থার্মাল প্রিন্টারের লেবেল) বেছে নিন।</p>
        </aside>
      </div>

      <div id="lbl-sheet" className="flex flex-wrap gap-2 print:gap-0">
        {labels.map((p, i) => (
          <div key={`${p.id}-${i}`} className="lbl flex flex-col items-center justify-center overflow-hidden border border-dashed border-slate-300 bg-white px-1 text-center text-black print:border-0" style={{ width: `${cfg.w}mm`, height: `${cfg.h}mm` }}>
            {showName && <div className="w-full truncate text-[9px] font-semibold leading-tight">{p.name}</div>}
            <div className="w-full" style={{ height: `${Math.round(cfg.h * 0.45)}mm` }} dangerouslySetInnerHTML={{ __html: code128Svg(p.barcode!, { height: 40 }).replace('height="40"', 'height="100%"') }} />
            <div className="text-[8px] leading-tight tracking-wider">{p.barcode}</div>
            {showPrice && <div className="text-[10px] font-bold leading-tight">{formatMoney(p.price, currency)}</div>}
          </div>
        ))}
      </div>
      {labels.length === 0 && <p className="no-print text-center text-sm text-slate-400">কপি সংখ্যা দিলে এখানে লেবেলের প্রিভিউ দেখা যাবে</p>}
    </div>
  );
}
