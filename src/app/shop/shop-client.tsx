"use client";

import { useMemo, useState } from "react";
import { MAX_CART_LINES, MAX_QUANTITY, PAY_METHODS, PAY_METHOD_LABELS, waNumber, type PayMethod } from "@/lib/store";
import { formatMoney } from "@/lib/format";
import { placeOrderAction, sendInquiryAction } from "@/server/actions/shop";
import type { PublicProduct, PublicStore } from "@/server/services/online-store";

export function ShopClient({ store, products }: { store: Omit<PublicStore, "businessId">; products: PublicProduct[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [panel, setPanel] = useState<"cart" | "talk" | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", address: "", note: "", paymentMethod: "COD" as PayMethod });
  const [talk, setTalk] = useState({ name: "", phone: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ orderNo: string; total: number } | null>(null);
  const [sent, setSent] = useState(false);

  const money = (n: number) => formatMoney(n, store.currency);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const categories = useMemo(() => [...new Set(products.map((p) => p.category).filter((c): c is string => !!c))].sort(), [products]);
  const q = query.trim().toLowerCase();
  const shown = products.filter((p) => (!category || p.category === category) && (!q || p.name.toLowerCase().includes(q)));
  const lines = Object.entries(cart).flatMap(([id, quantity]) => (byId.has(id) ? [{ p: byId.get(id)!, quantity }] : []));
  const total = lines.reduce((s, l) => s + Math.round(l.p.price * l.quantity * 100) / 100, 0);

  const setQty = (id: string, quantity: number) =>
    setCart((c) => {
      const next = { ...c };
      if (quantity <= 0) delete next[id];
      else if (id in c || Object.keys(c).length < MAX_CART_LINES) next[id] = Math.min(quantity, MAX_QUANTITY, byId.get(id)?.stock ?? 0);
      if (next[id] !== undefined && next[id] <= 0) delete next[id];
      return next;
    });
  const open = (which: "cart" | "talk") => {
    setError(null);
    setSent(false);
    setPanel(which);
  };

  const order = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await placeOrderAction({ ...form, items: lines.map((l) => ({ productId: l.p.id, quantity: l.quantity })) }).catch(() => ({ ok: false as const, message: "ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন" }));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setDone(r.data);
    setCart({});
  };
  const message = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await sendInquiryAction(talk).catch(() => ({ ok: false as const, message: "ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন" }));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setSent(true);
    setTalk({ name: talk.name, phone: talk.phone, message: "" });
  };

  const payNumber = form.paymentMethod === "BKASH" ? store.bkashNumber : form.paymentMethod === "NAGAD" ? store.nagadNumber : null;

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-3 py-3">
          {store.logo && <img src={store.logo} alt="" className="h-10 w-10 rounded-lg object-cover" />}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold text-ink-900">{store.name}</h1>
            {store.address && <p className="truncate text-xs text-slate-500">{store.address}</p>}
          </div>
          <button type="button" className="btn-primary h-11 shrink-0" onClick={() => open("cart")}>
            🛒 কার্ট{lines.length > 0 && ` (${lines.length})`}
          </button>
        </div>
        <div className="mx-auto max-w-6xl space-y-2 px-3 pb-3">
          <input className="input h-11 w-full" placeholder="পণ্য খুঁজুন..." aria-label="পণ্য খুঁজুন" value={query} onChange={(e) => setQuery(e.target.value)} />
          {categories.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {["", ...categories].map((c) => (
                <button key={c} type="button" onClick={() => setCategory(c)} className={`shrink-0 rounded-full border px-3 py-1 text-sm ${category === c ? "border-brand-600 bg-brand-600 font-semibold text-white" : "border-slate-300 bg-white text-slate-700"}`}>
                  {c || "সব পণ্য"}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 py-4">
        {store.intro && <p className="mb-4 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">{store.intro}</p>}
        {shown.length === 0 && <p className="py-16 text-center text-slate-500">কোনো পণ্য পাওয়া যায়নি</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((p) => (
            <li key={p.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
              {p.image ? (
                <img src={p.image} alt={p.name} loading="lazy" className="aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center bg-slate-100 text-4xl" aria-hidden>📦</div>
              )}
              <div className="flex flex-1 flex-col p-2.5">
                {p.category && <p className="text-[11px] text-slate-400">{p.category}</p>}
                <p className="text-sm font-semibold text-ink-900">{p.name}</p>
                <p className="mt-1 text-base font-bold text-brand-700">
                  {money(p.price)} <span className="text-xs font-normal text-slate-500">/ {p.unit}</span>
                </p>
                {p.stock <= 0 && <p className="text-xs font-bold text-red-600">স্টক শেষ</p>}
                <div className="mt-auto pt-2">
                  {cart[p.id] ? (
                    <div className="flex items-center justify-between">
                      <button type="button" className="btn-secondary h-9 w-9 text-lg" aria-label="কমান" onClick={() => setQty(p.id, cart[p.id] - 1)}>−</button>
                      <span className="font-bold tabular-nums">{cart[p.id]}</span>
                      <button type="button" className="btn-secondary h-9 w-9 text-lg" aria-label="বাড়ান" onClick={() => setQty(p.id, cart[p.id] + 1)}>+</button>
                    </div>
                  ) : (
                    <button type="button" className="btn-secondary h-9 w-full disabled:cursor-not-allowed disabled:opacity-50" disabled={p.stock <= 0} onClick={() => { setDone(null); setQty(p.id, 1); }}>কার্টে যোগ করুন</button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </main>

      <div className="fixed bottom-4 right-3 z-20 flex flex-col items-end gap-2">
        {store.whatsapp && (
          <a className="rounded-full bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-lg" href={`https://wa.me/${waNumber(store.whatsapp)}`} target="_blank" rel="noreferrer">WhatsApp</a>
        )}
        {store.phone && <a className="rounded-full bg-sky-600 px-4 py-3 text-sm font-bold text-white shadow-lg" href={`tel:${store.phone}`}>📞 কল করুন</a>}
        <button type="button" className="rounded-full bg-ink-900 px-4 py-3 text-sm font-bold text-white shadow-lg" onClick={() => open("talk")}>💬 আমার সাথে কথা বলুন</button>
      </div>
      {lines.length > 0 && !panel && (
        <button type="button" className="fixed bottom-4 left-3 z-20 rounded-full bg-brand-600 px-4 py-3 text-sm font-bold text-white shadow-lg" onClick={() => open("cart")}>
          অর্ডার করুন · {money(total)}
        </button>
      )}

      {panel && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={panel === "cart" ? "কার্ট ও অর্ডার" : "আমার সাথে কথা বলুন"}>
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 sm:rounded-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold">{panel === "cart" ? "আপনার অর্ডার" : "আমার সাথে কথা বলুন"}</h2>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setPanel(null)}>বন্ধ করুন</button>
            </div>

            {panel === "cart" && done && (
              <div className="rounded-lg bg-emerald-50 p-4 text-center text-emerald-800" role="status">
                <p className="text-lg font-bold">✓ অর্ডার পাওয়া গেছে</p>
                <p className="mt-1 text-sm">অর্ডার নম্বর: <b translate="no">{done.orderNo}</b> · মোট {money(done.total)}</p>
                <p className="mt-1 text-sm">নিশ্চিত করতে আমরা আপনাকে ফোন করব।</p>
              </div>
            )}
            {panel === "cart" && !done && lines.length === 0 && <p className="py-8 text-center text-slate-500">কার্ট খালি</p>}
            {panel === "cart" && !done && lines.length > 0 && (
              <form onSubmit={order} className="space-y-3">
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {lines.map(({ p, quantity }) => (
                    <li key={p.id} className="flex items-center gap-2 p-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{p.name}</p>
                        <p className="text-xs text-slate-500">{money(p.price)} / {p.unit}</p>
                      </div>
                      <button type="button" className="btn-secondary h-8 w-8" aria-label="কমান" onClick={() => setQty(p.id, quantity - 1)}>−</button>
                      <span className="w-8 text-center font-bold tabular-nums">{quantity}</span>
                      <button type="button" className="btn-secondary h-8 w-8" aria-label="বাড়ান" onClick={() => setQty(p.id, quantity + 1)}>+</button>
                    </li>
                  ))}
                </ul>
                <p className="flex justify-between text-base font-bold"><span>মোট</span><span className="tabular-nums">{money(total)}</span></p>
                <input className="input w-full" required minLength={2} maxLength={100} placeholder="আপনার নাম *" aria-label="আপনার নাম" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <input className="input w-full" required type="tel" inputMode="tel" placeholder="মোবাইল নম্বর * (01XXXXXXXXX)" aria-label="মোবাইল নম্বর" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                <textarea className="input w-full" required minLength={5} maxLength={400} rows={2} placeholder="সম্পূর্ণ ঠিকানা *" aria-label="ঠিকানা" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                <input className="input w-full" maxLength={400} placeholder="বিশেষ কিছু বলার থাকলে (ঐচ্ছিক)" aria-label="নোট" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                <fieldset className="space-y-1">
                  <legend className="mb-1 text-sm font-semibold">পেমেন্ট পদ্ধতি</legend>
                  {PAY_METHODS.map((m) => (
                    <label key={m} className="flex items-center gap-2 text-sm">
                      <input type="radio" name="pay" checked={form.paymentMethod === m} onChange={() => setForm({ ...form, paymentMethod: m })} />
                      {PAY_METHOD_LABELS[m]}
                    </label>
                  ))}
                  {payNumber && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">টাকা পাঠান: <b translate="no">{payNumber}</b></p>}
                </fieldset>
                {error && <p className="rounded-lg bg-red-50 p-2 text-sm font-semibold text-red-700" role="alert">{error}</p>}
                <button type="submit" className="btn-primary h-11 w-full font-bold" disabled={busy}>{busy ? "পাঠানো হচ্ছে..." : "অর্ডার দিন"}</button>
              </form>
            )}

            {panel === "talk" && (
              <form onSubmit={message} className="space-y-3">
                <input className="input w-full" required minLength={2} maxLength={100} placeholder="আপনার নাম *" aria-label="আপনার নাম" value={talk.name} onChange={(e) => setTalk({ ...talk, name: e.target.value })} />
                <input className="input w-full" required type="tel" inputMode="tel" placeholder="মোবাইল নম্বর *" aria-label="মোবাইল নম্বর" value={talk.phone} onChange={(e) => setTalk({ ...talk, phone: e.target.value })} />
                <textarea className="input w-full" required minLength={3} maxLength={1000} rows={4} placeholder="আপনার বার্তা *" aria-label="বার্তা" value={talk.message} onChange={(e) => setTalk({ ...talk, message: e.target.value })} />
                {error && <p className="rounded-lg bg-red-50 p-2 text-sm font-semibold text-red-700" role="alert">{error}</p>}
                {sent && <p className="rounded-lg bg-emerald-50 p-2 text-sm font-semibold text-emerald-800" role="status">✓ বার্তা পৌঁছেছে — আমরা যোগাযোগ করব</p>}
                <button type="submit" className="btn-primary h-11 w-full font-bold" disabled={busy}>{busy ? "পাঠানো হচ্ছে..." : "বার্তা পাঠান"}</button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
