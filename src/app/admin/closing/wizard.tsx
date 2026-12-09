"use client";

import { useState, useTransition } from "react";
import { formatMoney } from "@/lib/format";
import { closingConfirmPrintAction, closingPreviewAction, closingPrepareAction, closingRunAction } from "@/server/actions/closing";
import type { ClosingPreview } from "@/server/services/closing";

const STEPS = ["কোম্পানি ও তারিখ", "প্রিভিউ ও যাচাই", "Excel ও প্রিন্ট", "চূড়ান্ত নিশ্চিতকরণ"];

export function ClosingWizard({ companies }: { companies: { id: string; name: string; lockDate: string | null }[] }) {
  const [step, setStep] = useState(1);
  const [businessId, setBusinessId] = useState(companies[0]?.id ?? "");
  const [cutoff, setCutoff] = useState("");
  const [preview, setPreview] = useState<ClosingPreview | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [excelDone, setExcelDone] = useState(false);
  const [printOk, setPrintOk] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const money = (n: number) => formatMoney(n, preview?.currency ?? "৳");

  const run = (fn: () => Promise<void>) => { setError(null); start(async () => { try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "ত্রুটি"); } }); };

  const toPreview = () => run(async () => {
    const r = await closingPreviewAction(businessId, cutoff);
    if (!r.ok) return setError(r.error);
    setPreview(r.preview); setStep(2);
  });
  const toExport = () => run(async () => {
    const r = await closingPrepareAction(businessId, cutoff);
    if (!r.ok) return setError(r.error);
    setClosingId(r.id); setExcelDone(false); setPrintOk(false); setStep(3);
  });
  const download = () => run(async () => {
    const res = await fetch(`/api/admin/closing/${closingId}/excel`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Excel তৈরি হয়নি");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `closing-${cutoff}.xlsx`; a.click();
    URL.revokeObjectURL(a.href);
    setExcelDone(true); setPrintOk(false);
  });
  const toConfirm = () => run(async () => {
    const r = await closingConfirmPrintAction(closingId!);
    if (!r.ok) return setError(r.error);
    setStep(4);
  });
  const finish = () => run(async () => {
    const r = await closingRunAction(closingId!, phrase);
    if (!r.ok) return setError(r.error);
    setDone(r.message);
  });

  if (done) return <div className="panel p-6"><p className="font-bold text-green-700">{done}</p><button className="btn-secondary mt-4" onClick={() => location.reload()}>নতুন সমাপনী</button></div>;
  const phraseNeeded = `CLOSE ${cutoff}`;

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap gap-2 text-sm">
        {STEPS.map((s, i) => <li key={s} className={`rounded px-3 py-1 ${step === i + 1 ? "bg-ink-900 text-white" : "bg-slate-100 text-slate-600"}`}>{i + 1}. {s}</li>)}
      </ol>
      {error && <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {step === 1 && (
        <section className="panel space-y-3 p-4">
          <label className="block text-sm font-semibold">কোম্পানি
            <select className="input mt-1" value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}{c.lockDate ? ` (লক: ${c.lockDate})` : ""}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold">ক্লোজিং তারিখ (এই তারিখ সহ পুরনো সব লেনদেন)
            <input type="date" className="input mt-1" value={cutoff} onChange={(e) => setCutoff(e.target.value)} />
          </label>
          <button className="btn-primary" disabled={!businessId || !cutoff || busy} onClick={toPreview}>পরবর্তী ধাপ →</button>
        </section>
      )}

      {step === 2 && preview && (
        <section className="space-y-4">
          <div className="panel p-4 text-sm">
            <h2 className="mb-2 font-bold">{preview.businessName} — {preview.periodFrom} থেকে {preview.cutoff}</h2>
            <p>মোছা হবে: ভাউচার {preview.counts.vouchers}, জার্নাল লাইন {preview.counts.journalEntries}, স্টক মুভমেন্ট {preview.counts.stockMovements}, স্টক ট্রান্সফার {preview.counts.stockTransfers}, POS বিক্রয় {preview.counts.posSales}, POS ক্রয় {preview.counts.posPurchases}, শিফট {preview.counts.posShifts}।</p>
            {preview.counts.retainedVouchers > 0 && <p className="mt-1 text-amber-700">{preview.counts.retainedVouchers}টি ভাউচার (বেতন/অগ্রিম/ব্যাংক রেকর্ডে যুক্ত) মোছা হবে না, থেকে যাবে।</p>}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel p-4 text-sm"><h3 className="mb-2 font-bold">ক্যাশ ও ব্যাংক জের</h3>
              {preview.cashBank.map((a) => <div key={a.id} className="flex justify-between border-b py-1"><span>{a.name}</span><b>{money(a.balance)}</b></div>)}
              {preview.cashBank.length === 0 && <p>কোনো জের নেই</p>}
              <div className="flex justify-between py-1"><span>POS ক্যাশ বাক্স</span><b>{money(preview.pos.cashBox)}</b></div>
            </div>
            <div className="panel p-4 text-sm"><h3 className="mb-2 font-bold">পাওনা / দেনা</h3>
              <div className="flex justify-between border-b py-1"><span>কাস্টমার ({preview.parties.customers.count}) — পাওনা</span><b>{money(preview.parties.customers.receivable)}</b></div>
              <div className="flex justify-between border-b py-1"><span>সরবরাহকারী ({preview.parties.suppliers.count}) — দেনা</span><b>{money(preview.parties.suppliers.payable)}</b></div>
              <div className="flex justify-between py-1"><span>POS সরবরাহকারী দেনা</span><b>{money(preview.pos.supplierDue)}</b></div>
            </div>
            <div className="panel p-4 text-sm lg:col-span-2"><h3 className="mb-2 font-bold">মজুদ (থেকে যাবে)</h3>
              {preview.godownStock.map((g) => <div key={g.warehouse} className="flex justify-between border-b py-1"><span>{g.warehouse} ({g.products} পণ্য)</span><b>{money(g.value)}</b></div>)}
              <div className="flex justify-between py-1"><span>POS মজুদ ({preview.pos.stockProducts} পণ্য)</span><b>{money(preview.pos.stockValue)}</b></div>
            </div>
          </div>
          {preview.blockers.map((b) => <p key={b} role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">{b}</p>)}
          <div className="flex gap-2"><button className="btn-secondary" onClick={() => setStep(1)}>← পিছনে</button><button className="btn-primary" disabled={preview.blockers.length > 0 || busy} onClick={toExport}>পরবর্তী ধাপ →</button></div>
        </section>
      )}

      {step === 3 && (
        <section className="panel space-y-4 p-4 text-sm">
          <div><button className="btn-primary" disabled={busy} onClick={download}>① Excel (.xlsx) ডাউনলোড করুন (বাধ্যতামূলক)</button>{excelDone && <span className="ml-3 text-green-700">✔ ডাউনলোড হয়েছে</span>}</div>
          <div><a className="btn-secondary" href={`/admin/closing/print/${closingId}`} target="_blank" rel="noreferrer">② বই আকারে প্রিন্ট / PDF সংরক্ষণ করুন</a></div>
          <label className="flex items-center gap-2"><input type="checkbox" checked={printOk} disabled={!excelDone} onChange={(e) => setPrintOk(e.target.checked)} /> আমি বই-স্টাইল প্রিন্ট / PDF সংরক্ষণ করেছি</label>
          <div className="flex gap-2"><button className="btn-secondary" onClick={() => setStep(2)}>← পিছনে</button><button className="btn-primary" disabled={!excelDone || !printOk || busy} onClick={toConfirm}>পরবর্তী ধাপ →</button></div>
        </section>
      )}

      {step === 4 && (
        <section className="panel space-y-3 p-4 text-sm">
          <p className="font-bold text-red-700">সতর্কতা: {cutoff} পর্যন্ত সব পুরনো লেনদেন সার্ভার থেকে স্থায়ীভাবে মুছে যাবে। এটি ফেরানো যাবে না।</p>
          <p>চালিয়ে যেতে হুবহু লিখুন: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-bold">{phraseNeeded}</code></p>
          <input className="input" value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" />
          <div className="flex gap-2"><button className="btn-secondary" onClick={() => setStep(3)}>← পিছনে</button><button className="btn-danger" disabled={phrase.trim() !== phraseNeeded || busy} onClick={finish}>হিসাব সমাপনী সম্পন্ন করুন</button></div>
        </section>
      )}
    </div>
  );
}
