import type { Metadata } from "next";
import { prisma, num } from "@/lib/db";
import { formatDate, formatDateTime, formatMoney, toDateInput } from "@/lib/format";
import { Badge, EmptyState, PageHeader, StatCard, TableWrap } from "@/components/ui";
import { can, requirePermission } from "@/server/auth";
import { getOpenShift, shiftTotals } from "@/server/services/pos";
import { PosNav } from "../pos-nav";
import { CloseShiftForm } from "./shift-forms";

export const metadata: Metadata = { title: "POS শিফট" };

export default async function PosShiftsPage() {
  const ctx = await requirePermission("pos:sell");
  const biz = ctx.business.id;
  const cur = ctx.business.currencySymbol;
  const m = (n: number) => formatMoney(n, cur);
  const seeAll = can(ctx, ["pos:manage", "pos:reports"]); // a salesman sees only his own shifts

  const since = new Date(Date.now() - 14 * 86_400_000);
  const mine = seeAll ? {} : { openedById: ctx.user.id };
  const [open, shifts, sales14, pays14, rets14] = await Promise.all([
    getOpenShift(biz, ctx.user.id),
    prisma.posShift.findMany({ where: { businessId: biz, ...mine }, orderBy: { openedAt: "desc" }, take: 30 }),
    seeAll ? prisma.posSale.findMany({ where: { businessId: biz, createdAt: { gte: since } }, select: { createdAt: true, total: true, discount: true, dueAmount: true }, take: 20000 }) : Promise.resolve([]),
    seeAll ? prisma.posPayment.findMany({ where: { sale: { businessId: biz, createdAt: { gte: since } } }, select: { method: true, amount: true, sale: { select: { createdAt: true } } }, take: 60000 }) : Promise.resolve([]),
    seeAll ? prisma.posReturn.findMany({ where: { businessId: biz, createdAt: { gte: since } }, select: { createdAt: true, refundMethod: true, totalAmount: true }, take: 20000 }) : Promise.resolve([]),
  ]);
  const openTotals = open ? await shiftTotals(biz, open) : null;
  const totals = new Map(await Promise.all(shifts.map(async (s) => [s.id, await shiftTotals(biz, s)] as const)));

  // day-wise summary (Bangladesh calendar days)
  type Day = { sales: number; total: number; discount: number; cash: number; bank: number; mobile: number; due: number; refunds: number };
  const days = new Map<string, Day>();
  const d = (t: Date) => {
    const k = toDateInput(t);
    if (!days.has(k)) days.set(k, { sales: 0, total: 0, discount: 0, cash: 0, bank: 0, mobile: 0, due: 0, refunds: 0 });
    return days.get(k)!;
  };
  for (const s of sales14) { const x = d(s.createdAt); x.sales++; x.total += num(s.total); x.discount += num(s.discount); x.due += num(s.dueAmount); }
  for (const pm of pays14) { const x = d(pm.sale.createdAt); if (pm.method === "CASH") x.cash += num(pm.amount); else if (pm.method === "BANK") x.bank += num(pm.amount); else if (pm.method === "MOBILE") x.mobile += num(pm.amount); }
  for (const r of rets14) { if (r.refundMethod !== "EXCHANGE") d(r.createdAt).refunds += num(r.totalAmount); }
  const dayRows = [...days.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));

  return (
    <>
      <PageHeader title="শিফট" description="কাউন্টারের শিফট — শুরুর ক্যাশ, বিক্রয়, ড্রয়ারে থাকার কথা ও গণনার পার্থক্য। POS-এর মোট ক্যাশ দেখতে 'ক্যাশ বুক' পাতা।" className="mb-3" />
      <PosNav />

      {open && openTotals ? (
        <section className="mb-5 grid gap-4 lg:grid-cols-2">
          <div className="card space-y-2 p-4">
            <h3 className="font-bold">আপনার চালু শিফট {open.shiftNo}</h3>
            <p className="text-xs text-slate-500">শুরু: {formatDateTime(open.openedAt)}</p>
            <div className="grid grid-cols-2 gap-2">
              <StatCard label="বিল সংখ্যা" value={String(openTotals.salesCount)} />
              <StatCard label="মোট বিক্রয়" value={m(openTotals.salesTotal)} tone="green" />
              <StatCard label="নগদ আদায়" value={m(openTotals.paid.CASH)} />
              <StatCard label="ব্যাংক + মোবাইল" value={m(openTotals.paid.BANK + openTotals.paid.MOBILE)} />
              <StatCard label="নগদ রিটার্ন" value={m(openTotals.refunds.CASH)} tone="amber" />
              <StatCard label="বাকি" value={m(openTotals.paid.DUE)} tone="red" />
            </div>
            <p className="text-sm">শুরুর ক্যাশ {m(num(open.openingCash))} + নগদ আদায় − নগদ রিটার্ন = <b>ড্রয়ারে থাকার কথা {m(openTotals.expectedCash)}</b></p>
          </div>
          <div className="card p-4">
            <h3 className="mb-3 font-bold">শিফট বন্ধ করুন</h3>
            <CloseShiftForm shiftId={open.id} expected={openTotals.expectedCash} currency={cur} />
          </div>
        </section>
      ) : (
        <p className="mb-5 rounded-md bg-slate-50 p-3 text-sm text-slate-600">আপনার কোনো শিফট চালু নেই — কাউন্টার পাতা থেকে শিফট চালু করুন।</p>
      )}

      {seeAll && (
        <section className="panel mb-5">
          <h3 className="border-b p-3 font-bold">দিনভিত্তিক সারসংক্ষেপ (গত ১৪ দিন)</h3>
          {dayRows.length === 0 ? <EmptyState message="কোনো বিক্রয় নেই" /> : (
            <TableWrap>
              <table className="table">
                <thead><tr><th>তারিখ</th><th className="num">বিল</th><th className="num">বিক্রয়</th><th className="num">ডিসকাউন্ট</th><th className="num">নগদ</th><th className="num">ব্যাংক</th><th className="num">মোবাইল</th><th className="num">বাকি</th><th className="num">রিটার্ন (টাকা)</th></tr></thead>
                <tbody>
                  {dayRows.map(([k, x]) => (
                    <tr key={k}><td>{formatDate(new Date(`${k}T00:00:00Z`))}</td><td className="num">{x.sales}</td><td className="num font-semibold">{m(x.total)}</td><td className="num">{m(x.discount)}</td><td className="num">{m(x.cash)}</td><td className="num">{m(x.bank)}</td><td className="num">{m(x.mobile)}</td><td className="num">{m(x.due)}</td><td className="num">{m(x.refunds)}</td></tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </section>
      )}

      <section className="panel">
        <h3 className="border-b p-3 font-bold">শিফট তালিকা</h3>
        {shifts.length === 0 ? <EmptyState message="এখনও কোনো শিফট নেই" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>শিফট</th><th>সেলসম্যান</th><th>শুরু</th><th>শেষ</th><th className="num">বিক্রয়</th><th className="num">থাকার কথা</th><th className="num">গণনা</th><th className="num">পার্থক্য</th><th>অবস্থা</th></tr></thead>
              <tbody>
                {shifts.map((s) => {
                  const t = totals.get(s.id)!;
                  const diff = s.countedCash != null ? num(s.countedCash) - num(s.expectedCash) : null;
                  return (
                    <tr key={s.id}>
                      <td className="font-semibold">{s.shiftNo}</td>
                      <td>{s.openedByName}</td>
                      <td className="whitespace-nowrap">{formatDateTime(s.openedAt)}</td>
                      <td className="whitespace-nowrap">{s.closedAt ? formatDateTime(s.closedAt) : "—"}</td>
                      <td className="num">{m(t.salesTotal)}</td>
                      <td className="num">{m(s.status === "CLOSED" ? num(s.expectedCash) : t.expectedCash)}</td>
                      <td className="num">{s.countedCash != null ? m(num(s.countedCash)) : "—"}</td>
                      <td className={`num ${diff && diff < 0 ? "text-red-600" : diff && diff > 0 ? "text-amber-600" : ""}`}>{diff != null ? m(diff) : "—"}</td>
                      <td>{s.status === "OPEN" ? <Badge tone="green">চালু</Badge> : <Badge>বন্ধ</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>
    </>
  );
}
