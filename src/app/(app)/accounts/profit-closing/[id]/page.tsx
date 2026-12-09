import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDate, formatMoney } from "@/lib/format";
import { PrintButton } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getClosing, MODE_LABEL, type ShareMode } from "@/server/services/profit-closing";
import { ReopenButton } from "../client";

export const metadata: Metadata = { title: "ক্লোজিং স্টেটমেন্ট ও সেটেলমেন্ট স্লিপ" };
export const dynamic = "force-dynamic";

export default async function ClosingSlipPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("accounts:manage");
  const { id } = await params;
  const d = await getClosing(ctx.business.id, id);
  if (!d) notFound();
  const { closing: c, payAccounts, business } = d;
  const cur = ctx.business.currencySymbol;
  const m = (n: unknown) => formatMoney(Number(n), cur);
  const profit = Number(c.netProfit);
  const tr = (l: string, v: unknown, bold = false) => <tr className={bold ? "font-bold" : ""}><td className="border border-black px-2 py-1">{l}</td><td className="border border-black px-2 py-1 text-right tabular-nums">{m(v)}</td></tr>;

  return (
    <div className="mx-auto max-w-3xl bg-white p-4 font-sans text-black">
      <style>{`@page { size: A4 portrait; margin: 15mm; } @media print { .no-print { display: none !important; } }`}</style>
      <div className="no-print mb-4 flex flex-wrap items-center gap-3 border-b pb-3">
        <PrintButton label="প্রিন্ট / PDF" className="btn-primary" />
        <Link prefetch={false} href="/accounts/profit-closing" className="btn-secondary">← তালিকা</Link>
        {c.status === "CLOSED" && d.isLatest && ctx.user.isSuperAdmin && <ReopenButton id={c.id} />}
      </div>
      <div className="text-center">
        <h1 className="text-xl font-bold">{business.name}</h1>
        {business.address && <p className="text-sm">{business.address}</p>}
        <h2 className="mt-3 text-lg font-bold underline">ক্লোজিং স্টেটমেন্ট ও সেটেলমেন্ট স্লিপ</h2>
        <p className="text-sm">{c.closingNo} · পিরিয়ড: {formatDate(c.fromDate)} – {formatDate(c.toDate)}</p>
        {c.status !== "CLOSED" && <p className="mt-1 font-bold text-red-700">এই ক্লোজিং রি-ওপেন করা হয়েছে ({c.reopenNote})</p>}
      </div>
      <table className="mt-5 w-full border-collapse text-sm"><tbody>
        {tr("মোট বিক্রয় (নিট)", c.totalSales)}
        {tr("মোট আয়", c.totalIncome, true)}
        {tr("মোট ক্রয় (নিট)", c.totalPurchase)}
        {tr("মোট খরচ", c.totalExpense, true)}
        {tr("ওপেনিং স্টক মূল্য", c.openingStock)}
        {tr("ক্লোজিং স্টক মূল্য", c.closingStock)}
        {tr(profit >= 0 ? "নিট লাভ" : "নিট ক্ষতি", Math.abs(profit), true)}
      </tbody></table>
      <h3 className="mt-6 font-bold">মালিক/পার্টনারদের মধ্যে বণ্টন</h3>
      <table className="mt-1 w-full border-collapse text-sm">
        <thead><tr>{["নাম", "শেয়ার", profit >= 0 ? "লাভের অংশ" : "ক্ষতির অংশ", "বণ্টনের ধরন", "হিসাব"].map((h) => <th key={h} className="border border-black bg-slate-100 px-2 py-1 text-left">{h}</th>)}</tr></thead>
        <tbody>{c.shares.map((s) => (
          <tr key={s.id}>
            <td className="border border-black px-2 py-1">{s.partnerName}</td>
            <td className="border border-black px-2 py-1">{Number(s.sharePercent)}%</td>
            <td className="border border-black px-2 py-1 text-right tabular-nums">{m(Math.abs(Number(s.amount)))}</td>
            <td className="border border-black px-2 py-1">{MODE_LABEL[s.mode as ShareMode] ?? s.mode}</td>
            <td className="border border-black px-2 py-1">{s.payAccountId ? payAccounts.get(s.payAccountId) ?? "" : ""}</td>
          </tr>
        ))}</tbody>
      </table>
      {c.note && <p className="mt-3 text-sm">মন্তব্য: {c.note}</p>}
      <p className="mt-2 text-xs">ক্লোজ করার তারিখ: {formatDate(c.closedAt)} — এই তারিখ পর্যন্ত লেনদেন লক করা হয়েছে; কোনো লেনদেন মুছে ফেলা হয়নি।</p>
      <div className="mt-20 grid grid-cols-3 gap-8 text-center text-sm">
        {["প্রস্তুতকারক", "হিসাবরক্ষক", "মালিক/পার্টনারের স্বাক্ষর"].map((s) => <div key={s} className="border-t border-black pt-1">{s}</div>)}
      </div>
    </div>
  );
}
