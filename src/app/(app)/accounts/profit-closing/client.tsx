"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatMoney } from "@/lib/format";
import { profitCloseAction, profitPreviewAction, profitReopenAction, savePartnersAction } from "@/server/actions/profit-closing";
import type { ProfitPreview, ShareMode } from "@/server/services/profit-closing";

const MODES: { v: ShareMode; l: string }[] = [
  { v: "PAYOUT", l: "নগদ/ব্যাংকে বুঝিয়ে দেওয়া" },
  { v: "CAPITAL", l: "মূলধনে যোগ" },
  { v: "CARRY", l: "পরবর্তী পিরিয়ডে জের" },
];

export function ClosingForm({ defaultFrom, payAccounts }: { defaultFrom: string; payAccounts: { id: string; name: string }[] }) {
  const router = useRouter();
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState("");
  const [p, setP] = useState<ProfitPreview | null>(null);
  const [mode, setMode] = useState<Record<string, ShareMode>>({});
  const [acc, setAcc] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const money = (n: number) => formatMoney(n, p?.currency ?? "৳");

  const preview = () => { setErr(null); start(async () => {
    const r = await profitPreviewAction(from, to);
    if (!r.ok) { setP(null); return setErr(r.error); }
    setP(r.preview);
    setMode(Object.fromEntries(r.preview.shares.map((s) => [s.partnerId, s.amount > 0 ? "CAPITAL" : "CARRY"])));
    setAcc(Object.fromEntries(r.preview.shares.map((s) => [s.partnerId, payAccounts[0]?.id ?? ""])));
  }); };
  const close = () => {
    if (!p || !confirm(`${p.from} থেকে ${p.to} পিরিয়ড ক্লোজ হবে এবং ${p.to} পর্যন্ত লেনদেন লক হবে। চালিয়ে যাবেন?`)) return;
    setErr(null);
    start(async () => {
      const r = await profitCloseAction({ from: p.from, to: p.to, note, shares: p.shares.map((s) => ({ partnerId: s.partnerId, mode: mode[s.partnerId], payAccountId: mode[s.partnerId] === "PAYOUT" ? acc[s.partnerId] : null })) });
      if (!r.ok) return setErr(r.error);
      router.push(`/accounts/profit-closing/${r.id}`);
    });
  };
  const row = (label: string, v: number, bold = false) => <tr className={bold ? "font-bold" : ""}><td className="border-b px-2 py-1">{label}</td><td className="border-b px-2 py-1 text-right tabular-nums">{money(v)}</td></tr>;

  return (
    <section className="panel space-y-4 p-4 text-sm">
      <h2 className="panel-title">নতুন ক্লোজিং — লাভ-ক্ষতি প্রিভিউ</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="font-semibold">শুরু<input type="date" className="input mt-1" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="font-semibold">শেষ<input type="date" className="input mt-1" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="btn-primary" disabled={!from || !to || busy} onClick={preview}>প্রিভিউ দেখুন</button>
      </div>
      {err && <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-red-700">{err}</p>}
      {p && (
        <>
          <table className="w-full max-w-xl"><tbody>
            {row("মোট বিক্রয় (নিট)", p.totalSales)}
            {row("অন্যান্য আয়", p.otherIncome)}
            {row("মোট আয়", p.totalIncome, true)}
            {row("মোট ক্রয় (নিট)", p.totalPurchase)}
            {row("সরাসরি খরচ (পণ্যের খরচ ইত্যাদি)", p.directExpenses)}
            {row("অন্যান্য খরচ", p.otherExpenses)}
            {row("মোট খরচ", p.totalExpense, true)}
            {row("ওপেনিং স্টক মূল্য", p.openingStock)}
            {row("ক্লোজিং স্টক মূল্য", p.closingStock)}
            {p.carriedIn !== 0 && row("আগের পিরিয়ড থেকে জের (মালিকের নামে)", p.carriedIn)}
            {row(p.netProfit >= 0 ? "নিট লাভ" : "নিট ক্ষতি", Math.abs(p.netProfit), true)}
          </tbody></table>
          {p.blockers.map((b) => <p key={b} role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-red-700">{b}</p>)}
          <div className="overflow-x-auto"><table className="w-full">
            <thead><tr className="border-b text-left"><th className="p-2">মালিক/পার্টনার</th><th className="p-2 text-right">শেয়ার</th><th className="p-2 text-right">{p.netProfit >= 0 ? "লাভের অংশ" : "ক্ষতির অংশ"}</th><th className="p-2">বণ্টন</th><th className="p-2">হিসাব</th></tr></thead>
            <tbody>{p.shares.map((s) => (
              <tr key={s.partnerId} className="border-b">
                <td className="p-2">{s.name}</td><td className="p-2 text-right">{s.sharePercent}%</td><td className="p-2 text-right tabular-nums">{money(Math.abs(s.amount))}</td>
                <td className="p-2"><select className="input" value={mode[s.partnerId]} onChange={(e) => setMode({ ...mode, [s.partnerId]: e.target.value as ShareMode })}>{MODES.filter((m) => m.v !== "PAYOUT" || s.amount > 0).map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}</select></td>
                <td className="p-2">{mode[s.partnerId] === "PAYOUT" && <select className="input" value={acc[s.partnerId]} onChange={(e) => setAcc({ ...acc, [s.partnerId]: e.target.value })}>{payAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <label className="block font-semibold">মন্তব্য (ঐচ্ছিক)<input className="input mt-1 w-full" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button className="btn-primary" disabled={busy || p.blockers.length > 0} onClick={close}>হিসাব ক্লোজ করুন ও বণ্টন সম্পন্ন করুন</button>
        </>
      )}
    </section>
  );
}

export function PartnerEditor({ partners }: { partners: { id: string; name: string; sharePercent: number }[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<{ id?: string; name: string; sharePercent: string }[]>(partners.map((x) => ({ ...x, sharePercent: String(x.sharePercent) })));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const total = rows.reduce((s, r) => s + (Number(r.sharePercent) || 0), 0);
  const save = () => start(async () => {
    const r = await savePartnersAction(rows.map((x) => ({ id: x.id, name: x.name, sharePercent: Number(x.sharePercent) })));
    setMsg(r.ok ? { ok: true, text: "সংরক্ষিত" } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  });
  return (
    <section className="panel space-y-3 p-4 text-sm">
      <h2 className="panel-title">মালিক / পার্টনার ও লাভের শেয়ার</h2>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input className="input" placeholder="নাম" value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <input className="input w-24" inputMode="decimal" value={r.sharePercent} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, sharePercent: e.target.value } : x)))} /> %
          {rows.length > 1 && <button className="btn-secondary" onClick={() => setRows(rows.filter((_, j) => j !== i))}>বাদ</button>}
        </div>
      ))}
      <div className="flex items-center gap-3">
        <button className="btn-secondary" onClick={() => setRows([...rows, { name: "", sharePercent: "" }])}>+ পার্টনার যোগ</button>
        <span className={Math.abs(total - 100) < 0.001 ? "text-green-700" : "text-red-700"}>মোট {total}%</span>
        <button className="btn-primary" disabled={busy} onClick={save}>সংরক্ষণ</button>
        {msg && <span className={msg.ok ? "text-green-700" : "text-red-700"}>{msg.text}</span>}
      </div>
    </section>
  );
}

export function ReopenButton({ id }: { id: string }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const go = () => {
    const note = prompt("রি-ওপেনের কারণ লিখুন (সেটেলমেন্ট ভাউচার মুছে যাবে এবং তারিখ আবার খুলে যাবে):");
    if (!note) return;
    start(async () => { const r = await profitReopenAction(id, note); if (!r.ok) setErr(r.error); else router.refresh(); });
  };
  return <span><button className="btn-secondary" disabled={busy} onClick={go}>রি-ওপেন (সুপার অ্যাডমিন)</button>{err && <span className="ml-2 text-red-700">{err}</span>}</span>;
}
