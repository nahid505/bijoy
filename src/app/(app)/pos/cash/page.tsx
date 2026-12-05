import type { Metadata } from "next";
import { prisma, num } from "@/lib/db";
import { formatDateTime, formatMoney, toDateInput } from "@/lib/format";
import { EmptyState, FilterBar, FilterField, PageHeader, StatCard, TableWrap } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { bdDayRange, cashBalance } from "@/server/services/pos";
import { PosNav } from "../pos-nav";
import { ExpenseForm, TransferForm } from "./cash-forms";

export const metadata: Metadata = { title: "POS ক্যাশ বুক" };
const TYPE: Record<string, string> = {
  SALE_CASH: "বিক্রয় (নগদ)", REFUND_CASH: "রিটার্ন ফেরত", PURCHASE_PAYMENT: "ক্রয় পরিশোধ", SUPPLIER_PAYMENT: "সরবরাহকারীকে পরিশোধ",
  EXPENSE: "খরচ", TRANSFER_IN: "মূল ক্যাশ থেকে নেওয়া", TRANSFER_OUT: "মূল ক্যাশে জমা", ADJUST: "সমন্বয়",
};

export default async function PosCashPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:manage");
  const p = await readParams(searchParams);
  const biz = ctx.business.id;
  const cur = ctx.business.currencySymbol;
  const m = (n: number) => formatMoney(n, cur);
  const ok = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const today = toDateInput();
  const from = ok(p.from) ? p.from! : today.slice(0, 8) + "01";
  const to = ok(p.to) ? p.to! : today;
  const range = { gte: bdDayRange(from).gte, lt: bdDayRange(to).lt };
  const [accounts, balance, opening, entries] = await Promise.all([
    prisma.account.findMany({ where: { businessId: biz, kind: { in: ["CASH", "BANK"] }, isActive: true, NOT: { systemKey: "GENERAL_POS_CASH" } }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    cashBalance(prisma, biz),
    cashBalance(prisma, biz, range.gte),
    prisma.posCashEntry.findMany({ where: { businessId: biz, createdAt: range }, orderBy: { createdAt: "asc" }, take: 2000 }),
  ]);
  let run = opening;
  const rows = entries.map((e) => ({ e, run: (run = Math.round((run + num(e.amount)) * 100) / 100) }));
  const inTotal = entries.filter((e) => num(e.amount) > 0).reduce((s, e) => s + num(e.amount), 0);
  const outTotal = entries.filter((e) => num(e.amount) < 0).reduce((s, e) => s - num(e.amount), 0);
  return (
    <>
      <PageHeader title="POS ক্যাশ বুক" description="সুপারশপের নিজস্ব ক্যাশ বাক্স। নগদ বিক্রয় জমা হয়; ক্রয়, খরচ ও পরিশোধ কাটা যায়; মূল ক্যাশ থেকে নেওয়া/জমা দেওয়া যায়।" className="mb-3" />
      <PosNav />
      <div className="mb-4 grid gap-2 sm:grid-cols-4">
        <StatCard label="এখন ক্যাশ বাক্সে" value={m(balance)} tone="green" />
        <StatCard label={`শুরুতে (${from})`} value={m(opening)} />
        <StatCard label="এই সময়ে জমা" value={m(inTotal)} tone="blue" />
        <StatCard label="এই সময়ে খরচ/বের" value={m(outTotal)} tone="amber" />
      </div>
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <div className="card p-4"><TransferForm accounts={accounts} today={today} /></div>
        <div className="card p-4"><ExpenseForm /></div>
      </div>
      <section className="panel">
        <FilterBar action="/pos/cash">
          <FilterField label="থেকে"><input type="date" name="from" defaultValue={from} className="input w-40" /></FilterField>
          <FilterField label="পর্যন্ত"><input type="date" name="to" defaultValue={to} className="input w-40" /></FilterField>
        </FilterBar>
        {rows.length === 0 ? <EmptyState message="এই সময়ে কোনো ক্যাশ লেনদেন নেই" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>সময়</th><th>ধরন</th><th>বিবরণ</th><th className="num">জমা</th><th className="num">বের</th><th className="num">ব্যালান্স</th></tr></thead>
              <tbody>
                <tr className="bg-slate-50"><td colSpan={5} className="font-semibold">শুরুর ব্যালান্স</td><td className="num font-semibold">{m(opening)}</td></tr>
                {rows.map(({ e, run: r }) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                    <td>{TYPE[e.type] ?? e.type}</td>
                    <td>{[e.head, e.narration].filter(Boolean).join(" — ")}</td>
                    <td className="num text-emerald-700">{num(e.amount) > 0 ? m(num(e.amount)) : ""}</td>
                    <td className="num text-red-600">{num(e.amount) < 0 ? m(-num(e.amount)) : ""}</td>
                    <td className="num font-semibold">{m(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>
    </>
  );
}
