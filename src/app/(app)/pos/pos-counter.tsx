"use client";

// High-speed supermarket counter. Everything typed here stays in this screen until "save": the bill goes to
// savePosSaleAction, which writes POS-only tables (never the main vouchers / stock).
//   F2 search/scan box   F8 or Ctrl+Enter pay + save + print   Esc (twice) clear the cart
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NumericField } from "@/components/numeric-field";
import { useToast } from "@/components/toaster";
import { BarcodeScannerModal, BarcodeScannerView, feedback, type ScanResult } from "@/components/barcode-scanner-modal";
import { formatMoney, formatQty } from "@/lib/format";
import { savePosSaleAction } from "@/server/actions/pos";

export interface PosProduct {
  id: string;
  name: string;
  code: string | null;
  barcode: string | null;
  unit: string;
  packSize: number;
  retail: number;
  wholesale: number;
  stock: number;
  trackBatch: boolean;
  /** nearest expiry (ISO date) among sellable lots, tracked products only */
  expiry: string | null;
}

interface Line {
  key: number;
  productId: string;
  qty: number | "";
  pack: boolean;
  discount: number | "";
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const n0 = (v: number | "") => (v === "" ? 0 : v);

export function PosCounter({
  products,
  currency,
  defaultVat,
  shiftNo,
  cashier,
}: {
  products: PosProduct[];
  currency: string;
  defaultVat: number;
  shiftNo: string;
  cashier: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const searchRef = useRef<HTMLInputElement>(null);
  const keySeq = useRef(1);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const byCode = useMemo(() => {
    const m = new Map<string, PosProduct>();
    for (const p of products) {
      if (p.code) m.set(p.code.toLowerCase(), p);
      if (p.barcode) m.set(p.barcode.toLowerCase(), p);
    }
    return m;
  }, [products]);

  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [cart, setCart] = useState<Line[]>([]);
  const [priceMode, setPriceMode] = useState<"retail" | "wholesale">("retail");
  const [billDiscount, setBillDiscount] = useState<number | "">("");
  const [vat, setVat] = useState<number | "">(defaultVat);
  const [received, setReceived] = useState<number | "">("");
  const [bank, setBank] = useState<number | "">("");
  const [mobile, setMobile] = useState<number | "">("");
  const [exchange, setExchange] = useState<number | "">("");
  const [exchangeRef, setExchangeRef] = useState("");
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [clearArmed, setClearArmed] = useState(false);
  const [size, setSize] = useState<"80" | "a4">("80");

  useEffect(() => {
    searchRef.current?.focus();
    try {
      const s = localStorage.getItem("pos.receiptSize");
      if (s === "a4" || s === "80") setSize(s);
    } catch {
      /* ignore */
    }
  }, []);

  const focusSearch = useCallback(() => {
    const el = searchRef.current;
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  // ── totals ─────────────────────────────────────────────────────────────────────────────────
  const priceOf = useCallback((p: PosProduct) => (priceMode === "wholesale" && p.wholesale > 0 ? p.wholesale : p.retail), [priceMode]);
  const rows = cart.map((l) => {
    const p = byId.get(l.productId);
    const base = n0(l.qty) * (l.pack && p ? p.packSize : 1);
    const price = p ? priceOf(p) : 0;
    const gross = r2(base * price);
    const disc = Math.min(n0(l.discount), gross);
    return { l, p, base, price, gross, disc, total: r2(gross - disc) };
  });
  const subtotal = r2(rows.reduce((s, r) => s + r.total, 0));
  const billDisc = Math.min(n0(billDiscount), subtotal);
  const vatAmount = r2(((subtotal - billDisc) * n0(vat)) / 100);
  const total = r2(subtotal - billDisc + vatAmount);
  const others = r2(n0(bank) + n0(mobile) + n0(exchange));
  const remaining = r2(Math.max(0, total - others));
  const cashApplied = received === "" ? remaining : r2(Math.min(n0(received), remaining));
  const tendered = received === "" ? cashApplied : n0(received);
  const change = r2(Math.max(0, tendered - cashApplied));
  const due = r2(Math.max(0, remaining - cashApplied));
  const overpaid = others > total + 0.005;
  const lineCount = rows.length;
  const itemCount = rows.reduce((s, r) => s + n0(r.l.qty), 0);

  // ── cart ───────────────────────────────────────────────────────────────────────────────────
  const addProduct = useCallback(
    (p: PosProduct) => {
      setCart((c) => {
        const i = c.findIndex((l) => l.productId === p.id && !l.pack);
        if (i >= 0) return c.map((l, j) => (j === i ? { ...l, qty: n0(l.qty) + 1 } : l));
        return [...c, { key: keySeq.current++, productId: p.id, qty: 1, pack: false, discount: "" }];
      });
      setQ("");
      setActive(0);
      setClearArmed(false);
      focusSearch();
    },
    [focusSearch],
  );

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const out: PosProduct[] = [];
    for (const p of products) {
      if (p.name.toLowerCase().includes(s) || p.code?.toLowerCase().includes(s) || p.barcode?.toLowerCase().includes(s)) {
        out.push(p);
        if (out.length >= 8) break;
      }
    }
    return out;
  }, [q, products]);

  const [scanning, setScanning] = useState(false);
  // mobile scan mode: the camera sits at the top of the page and the cart updates live underneath
  const [mobileScan, setMobileScan] = useState(false);
  const [scanLive, setScanLive] = useState(true);
  const [continuous, setContinuous] = useState(true);
  const [lastScan, setLastScan] = useState<ScanResult | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  /** A code read by the camera: exact barcode / code only; the camera stays open for the next item. */
  const addScanned = async (raw: string): Promise<ScanResult> => {
    const p = byCode.get(raw.trim().toLowerCase());
    if (!p) {
      const r = { ok: false, message: `এই বারকোডের কোনো পণ্য পাওয়া যায়নি: ${raw.trim()}` };
      setLastScan(r);
      return r;
    }
    addProduct(p);
    toast(`${p.name} যোগ হয়েছে`, "success");
    const r = { ok: true, message: `${p.name} যোগ হয়েছে` };
    setLastScan(r);
    setFlash(p.id);
    setTimeout(() => setFlash((f) => (f === p.id ? null : f)), 1200);
    if (!continuous) setTimeout(() => setScanLive(false), 600);
    return r;
  };
  const openCamera = () => {
    if (window.matchMedia("(max-width: 767px)").matches) {
      setLastScan(null);
      setScanLive(true);
      setMobileScan(true);
      // bring the camera to the top of the screen (the stat cards above are tall on a phone)
      setTimeout(() => document.getElementById("pos-scan-top")?.scrollIntoView({ block: "start" }), 80);
    } else setScanning(true);
  };
  const closeMobileScan = () => {
    setMobileScan(false);
    focusSearch();
  };
  const checkout = () => {
    setMobileScan(false);
    setTimeout(() => document.getElementById("pos-payment")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const onSearchEnter = () => {
    const s = q.trim();
    if (!s) return;
    const exact = byCode.get(s.toLowerCase());
    if (exact) {
      feedback(true);
      toast(`${exact.name} যোগ হয়েছে`, "success");
      return addProduct(exact);
    }
    if (matches.length) return addProduct(matches[Math.min(active, matches.length - 1)]);
    feedback(false);
    toast("এই বারকোডের কোনো পণ্য পাওয়া যায়নি", "error");
    setQ("");
    focusSearch();
  };

  const patch = (key: number, p: Partial<Line>) => setCart((c) => c.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const remove = (key: number) => {
    setCart((c) => c.filter((l) => l.key !== key));
    focusSearch();
  };

  const reset = useCallback(() => {
    setCart([]);
    setBillDiscount("");
    setReceived("");
    setBank("");
    setMobile("");
    setExchange("");
    setExchangeRef("");
    setCustName("");
    setCustPhone("");
    setNote("");
    setClearArmed(false);
    focusSearch();
  }, [focusSearch]);

  // ── save ───────────────────────────────────────────────────────────────────────────────────
  const save = useCallback(
    async (print: boolean) => {
      if (saving) return;
      if (!cart.length) return toast("কার্ট খালি", "error");
      if (overpaid) return toast("ব্যাংক/মোবাইল/এক্সচেঞ্জের যোগফল বিলের মোটের বেশি", "error");
      if (due > 0.005 && !custName.trim()) return toast("বাকি রাখতে কাস্টমারের নাম দিন", "error");
      setSaving(true);
      const payments = [
        ...(cashApplied > 0 ? [{ method: "CASH" as const, amount: cashApplied }] : []),
        ...(n0(bank) > 0 ? [{ method: "BANK" as const, amount: n0(bank) }] : []),
        ...(n0(mobile) > 0 ? [{ method: "MOBILE" as const, amount: n0(mobile) }] : []),
        ...(n0(exchange) > 0 ? [{ method: "EXCHANGE" as const, amount: n0(exchange), reference: exchangeRef.trim() }] : []),
      ];
      const res = await savePosSaleAction({
        lines: cart.map((l) => ({ productId: l.productId, quantity: n0(l.qty), pack: l.pack, discount: n0(l.discount) })),
        priceMode,
        discount: billDisc,
        vatPercent: n0(vat),
        payments,
        cashTendered: tendered,
        customerName: custName.trim() || undefined,
        customerPhone: custPhone.trim() || undefined,
        note: note.trim() || undefined,
      });
      if (!res.ok) {
        setSaving(false);
        toast(res.message, "error");
        return;
      }
      toast(`বিল ${res.data.billNo} সংরক্ষিত`, "success");
      if (print) {
        router.push(`/pos/receipt/${res.data.id}?auto=1&size=${size}`);
      } else {
        reset();
        setSaving(false);
        router.refresh();
      }
    },
    [saving, cart, overpaid, due, custName, cashApplied, bank, mobile, exchange, exchangeRef, priceMode, billDisc, vat, tendered, custPhone, note, toast, router, size, reset],
  );

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        focusSearch();
      } else if (e.key === "F8" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        void save(true);
      } else if (e.key === "Escape") {
        if (q) {
          setQ("");
          return;
        }
        if (!cart.length) return;
        if (clearArmed) reset();
        else {
          setClearArmed(true);
          window.setTimeout(() => setClearArmed(false), 3000);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusSearch, save, q, cart.length, clearArmed, reset]);

  const money = (n: number) => formatMoney(n, currency);
  const cellInput = "input h-9 w-full px-2 text-right text-sm tabular-nums";

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section className={`card p-3 ${mobileScan ? "pb-24" : ""}`}>
        {mobileScan && (
          <div id="pos-scan-top" className="sticky top-0 z-30 -mx-3 -mt-3 mb-3 rounded-t-xl border-b border-slate-200 bg-white p-2 shadow-sm">
            {scanLive ? (
              <BarcodeScannerView onScan={addScanned} cooldownMs={1500} height={240} showStatus={false} />
            ) : (
              <div className="flex h-[240px] items-center justify-center rounded-lg bg-slate-100">
                <button type="button" className="btn-primary" onClick={() => setScanLive(true)}>📷 পরের পণ্য স্ক্যান করুন</button>
              </div>
            )}
            <div className="mt-2 flex items-center gap-2">
              <p className={`min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-sm font-semibold ${lastScan ? (lastScan.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800") : "bg-slate-50 text-slate-500"}`} role="status">
                {lastScan ? `${lastScan.ok ? "✓" : "⚠"} ${lastScan.message}` : "বারকোড ক্যামেরার সামনে ধরুন"}
              </p>
              <label className="flex shrink-0 items-center gap-1 text-xs text-slate-600">
                <input type="checkbox" checked={continuous} onChange={(e) => { setContinuous(e.target.checked); if (e.target.checked) setScanLive(true); }} />
                একটানা
              </label>
              <button type="button" className="btn-secondary btn-sm shrink-0" onClick={closeMobileScan}>বন্ধ করুন</button>
            </div>
          </div>
        )}
        <div className="relative flex items-center gap-2">
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                onSearchEnter();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, Math.max(matches.length - 1, 0)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              }
            }}
            autoComplete="off"
            inputMode="search"
            className="input h-12 min-w-0 flex-1 text-lg"
            placeholder="বারকোড স্ক্যান করুন বা পণ্যের নাম / কোড লিখুন (F2)"
            aria-label="পণ্য খুঁজুন"
          />
          <button type="button" className="btn-secondary h-12 shrink-0 whitespace-nowrap px-3 font-semibold" onClick={openCamera} aria-label="ক্যামেরা দিয়ে স্ক্যান">
            📷 ক্যামেরা
          </button>
          {q.trim() && matches.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-md border border-slate-200 bg-white shadow-lg" role="listbox">
              {matches.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => addProduct(p)}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${i === active ? "bg-brand-50" : "hover:bg-slate-50"}`}
                  >
                    <span className="min-w-0 truncate font-medium">{p.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {p.barcode ?? p.code ?? ""} · স্টক {formatQty(p.stock)} · {money(priceOf(p))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {scanning && <BarcodeScannerModal cooldownMs={1500} onScan={addScanned} onClose={() => { setScanning(false); focusSearch(); }} />}

        {mobileScan && (
          <ul className="mt-3 space-y-2">
            {rows.length === 0 && <li className="py-8 text-center text-sm text-slate-400">কার্ট খালি — পণ্য স্ক্যান করুন</li>}
            {rows.map(({ l, p, price, total: lt }) => (
              <li key={l.key} className={`rounded-lg border p-2.5 transition ${flash === l.productId ? "border-emerald-400 bg-emerald-50 ring-2 ring-emerald-300" : "border-slate-200 bg-white"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{p?.name ?? "?"}</p>
                    <p className="text-xs text-slate-500">{money(l.pack && p ? price * p.packSize : price)}{l.pack ? " / প্যাক" : ""}</p>
                  </div>
                  <button type="button" onClick={() => remove(l.key)} className="shrink-0 px-1 text-slate-400 hover:text-red-600" aria-label="মুছুন">✕</button>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <button type="button" className="btn-secondary h-9 w-9 text-lg" aria-label="কমান" onClick={() => (n0(l.qty) <= 1 ? remove(l.key) : patch(l.key, { qty: n0(l.qty) - 1 }))}>−</button>
                    <span className="w-12 text-center text-base font-bold tabular-nums">{formatQty(n0(l.qty))}</span>
                    <button type="button" className="btn-secondary h-9 w-9 text-lg" aria-label="বাড়ান" onClick={() => patch(l.key, { qty: n0(l.qty) + 1 })}>+</button>
                  </div>
                  <span className="text-sm font-bold tabular-nums">{money(lt)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className={`mt-3 overflow-x-auto ${mobileScan ? "hidden" : ""}`}>
          <table className="table w-full min-w-[40rem] text-sm">
            <thead>
              <tr>
                <th>পণ্য</th>
                <th className="w-24 text-right">পরিমাণ</th>
                <th className="w-24">একক</th>
                <th className="w-24 text-right">দর</th>
                <th className="w-24 text-right">ডিসকাউন্ট</th>
                <th className="w-28 text-right">মোট</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    কার্ট খালি — পণ্য স্ক্যান করুন
                  </td>
                </tr>
              )}
              {rows.map(({ l, p, base, price, total: lt }) => (
                <tr key={l.key}>
                  <td>
                    <div className="font-medium">{p?.name ?? "?"}</div>
                    {p && (
                      <div className={`text-xs ${base > p.stock + 0.0005 ? "font-semibold text-red-600" : "text-slate-400"}`}>
                        {base > p.stock + 0.0005 ? `⚠ স্টক মাত্র ${formatQty(p.stock)}` : `স্টক ${formatQty(p.stock)}`}
                        {p.expiry ? ` · মেয়াদ ${p.expiry}` : ""}
                      </div>
                    )}
                  </td>
                  <td>
                    <NumericField value={l.qty} onValueChange={(v) => patch(l.key, { qty: v })} className={cellInput} aria-label="পরিমাণ" />
                  </td>
                  <td>
                    {p && p.packSize > 1 ? (
                      <select value={l.pack ? "pack" : "base"} onChange={(e) => patch(l.key, { pack: e.target.value === "pack" })} className="input h-9 w-full px-1 text-xs" aria-label="একক">
                        <option value="base">{p.unit}</option>
                        <option value="pack">প্যাক ({formatQty(p.packSize)})</option>
                      </select>
                    ) : (
                      <span className="text-xs text-slate-500">{p?.unit}</span>
                    )}
                  </td>
                  <td className="text-right tabular-nums">{money(l.pack && p ? price * p.packSize : price)}</td>
                  <td>
                    <NumericField value={l.discount} onValueChange={(v) => patch(l.key, { discount: v })} className={cellInput} placeholder="০" aria-label="ডিসকাউন্ট" />
                  </td>
                  <td className="text-right font-semibold tabular-nums">{money(lt)}</td>
                  <td>
                    <button type="button" onClick={() => remove(l.key)} className="text-slate-400 hover:text-red-600" aria-label="মুছুন" tabIndex={-1}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          শিফট {shiftNo} · ক্যাশিয়ার {cashier} · F2 সার্চ · F8 / Ctrl+Enter পেমেন্ট ও প্রিন্ট · Esc দুইবার কার্ট খালি
        </p>
      </section>

      {mobileScan && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-2px_8px_rgba(0,0,0,0.08)]">
          <div>
            <p className="text-xs text-slate-500">{lineCount} আইটেম · {formatQty(itemCount)} পিস</p>
            <p className="text-lg font-bold tabular-nums">{money(total)}</p>
          </div>
          <button type="button" className="btn-primary h-11 px-5 font-bold" onClick={checkout} disabled={!cart.length}>চেকআউট / পেমেন্ট</button>
        </div>
      )}

      <aside id="pos-payment" className="card h-fit space-y-3 p-4 xl:sticky xl:top-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-500">
            {lineCount} আইটেম · {formatQty(itemCount)} পিস
          </span>
          <select value={priceMode} onChange={(e) => setPriceMode(e.target.value as "retail" | "wholesale")} className="input h-8 w-28 px-1 text-xs" aria-label="দরের ধরন">
            <option value="retail">খুচরা দর</option>
            <option value="wholesale">পাইকারি দর</option>
          </select>
        </div>

        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-500">সাবটোটাল</dt>
            <dd className="tabular-nums">{money(subtotal)}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500">বিল ডিসকাউন্ট</dt>
            <dd className="w-28">
              <NumericField value={billDiscount} onValueChange={setBillDiscount} className={cellInput} placeholder="০" aria-label="বিল ডিসকাউন্ট" />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500">ভ্যাট %</dt>
            <dd className="w-28">
              <NumericField value={vat} onValueChange={setVat} className={cellInput} aria-label="ভ্যাট শতাংশ" />
            </dd>
          </div>
          {vatAmount > 0 && (
            <div className="flex justify-between">
              <dt className="text-slate-500">ভ্যাট</dt>
              <dd className="tabular-nums">{money(vatAmount)}</dd>
            </div>
          )}
        </dl>

        <div className="rounded-lg bg-brand-50 px-3 py-2 text-right">
          <div className="text-xs text-brand-700">সর্বমোট</div>
          <div className="text-3xl font-extrabold tabular-nums text-brand-900">{money(total)}</div>
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <label className="font-medium" htmlFor="pos-received">
              গৃহীত নগদ (Received)
            </label>
            <div className="w-32">
              <NumericField id="pos-received" value={received} onValueChange={setReceived} className={`${cellInput} font-bold`} placeholder={String(remaining)} />
            </div>
          </div>
          <div className="flex justify-between rounded-md bg-emerald-50 px-3 py-2">
            <span className="font-medium text-emerald-800">ফেরত টাকা (Change)</span>
            <span className="text-lg font-bold tabular-nums text-emerald-800">{money(change)}</span>
          </div>
          {due > 0.005 && (
            <div className="flex justify-between rounded-md bg-amber-50 px-3 py-2">
              <span className="font-medium text-amber-800">বাকি</span>
              <span className="text-lg font-bold tabular-nums text-amber-800">{money(due)}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-500">
              ব্যাংক / কার্ড
              <NumericField value={bank} onValueChange={setBank} className={cellInput} placeholder="০" />
            </label>
            <label className="text-xs text-slate-500">
              মোবাইল ব্যাংকিং
              <NumericField value={mobile} onValueChange={setMobile} className={cellInput} placeholder="০" />
            </label>
            <label className="text-xs text-slate-500">
              এক্সচেঞ্জ ক্রেডিট
              <NumericField value={exchange} onValueChange={setExchange} className={cellInput} placeholder="০" />
            </label>
            <label className="text-xs text-slate-500">
              রিটার্ন নং (RT-…)
              <input value={exchangeRef} onChange={(e) => setExchangeRef(e.target.value)} className="input h-9 w-full px-2 text-sm" disabled={n0(exchange) <= 0} />
            </label>
          </div>
          {overpaid && <p className="text-xs font-semibold text-red-600">ব্যাংক/মোবাইল/এক্সচেঞ্জের যোগফল বিলের মোটের বেশি</p>}
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
          <input value={custName} onChange={(e) => setCustName(e.target.value)} className="input h-9 px-2 text-sm" placeholder={due > 0.005 ? "কাস্টমারের নাম *" : "কাস্টমার (ঐচ্ছিক)"} aria-label="কাস্টমারের নাম" />
          <input value={custPhone} onChange={(e) => setCustPhone(e.target.value)} className="input h-9 px-2 text-sm" placeholder="মোবাইল" inputMode="tel" aria-label="মোবাইল" />
          <input value={note} onChange={(e) => setNote(e.target.value)} className="input col-span-2 h-9 px-2 text-sm" placeholder="নোট (ঐচ্ছিক)" aria-label="নোট" />
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          রিসিট:
          <select
            value={size}
            onChange={(e) => {
              const v = e.target.value === "a4" ? "a4" : "80";
              setSize(v);
              try {
                localStorage.setItem("pos.receiptSize", v);
              } catch {
                /* ignore */
              }
            }}
            className="input h-8 w-32 px-1 text-xs"
          >
            <option value="80">৮০ মিমি থার্মাল</option>
            <option value="a4">A4</option>
          </select>
        </div>

        <button type="button" onClick={() => void save(true)} disabled={saving || !cart.length} className="btn-primary h-12 w-full text-base">
          {saving ? "সংরক্ষণ হচ্ছে…" : "পেমেন্ট ও বিল সংরক্ষণ + প্রিন্ট (F8)"}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => void save(false)} disabled={saving || !cart.length} className="btn-secondary">
            প্রিন্ট ছাড়া সংরক্ষণ
          </button>
          <button type="button" onClick={() => (clearArmed ? reset() : setClearArmed(true))} disabled={!cart.length} className={clearArmed ? "btn-danger" : "btn-ghost"}>
            {clearArmed ? "নিশ্চিত? আবার চাপুন" : "কার্ট খালি (Esc)"}
          </button>
        </div>
      </aside>
    </div>
  );
}
