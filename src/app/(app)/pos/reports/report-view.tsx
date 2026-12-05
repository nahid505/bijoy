import { formatMoney, formatQty } from "@/lib/format";
import { EmptyState, StatCard, TableWrap } from "@/components/ui";
import type { PosPeriodReport } from "@/server/services/pos";

/** The body shared by the daily and the monthly report: sales, cash, purchases, production, profit. */
export function ReportView({ r, currency, period }: { r: PosPeriodReport; currency: string; period: "day" | "month" }) {
  const m = (n: number) => formatMoney(n, currency);
  const label = period === "day" ? "আজকের" : "এই মাসের";
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={`${label} মোট বিক্রি`} value={m(r.sales.total)} hint={`${r.sales.count}টি বিল`} tone="green" />
        <StatCard label="নিট বিক্রি (রিটার্ন বাদে)" value={m(r.netSales)} hint={r.returns.count ? `রিটার্ন ${m(r.returns.total)}` : undefined} />
        <StatCard label="মোট ক্রয়" value={m(r.purchases.total)} hint={`${r.purchases.count}টি ক্রয়`} tone="blue" />
        <StatCard label="উৎপাদন খরচ" value={m(r.production.cost)} hint={`${r.production.count}টি উৎপাদন`} tone="amber" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel">
          <h3 className="border-b p-3 font-bold">বিক্রি</h3>
          <table className="table">
            <tbody>
              <tr><td>মোট মূল্য (ডিসকাউন্টের আগে)</td><td className="num">{m(r.sales.gross)}</td></tr>
              <tr><td>ডিসকাউন্ট</td><td className="num">− {m(r.sales.discount)}</td></tr>
              <tr><td>ভ্যাট</td><td className="num">+ {m(r.sales.vat)}</td></tr>
              <tr className="font-semibold"><td>মোট বিক্রি</td><td className="num">{m(r.sales.total)}</td></tr>
              <tr><td>রিটার্ন / এক্সচেঞ্জ</td><td className="num">− {m(r.returns.total)}</td></tr>
              <tr className="font-bold"><td>নিট বিক্রি</td><td className="num">{m(r.netSales)}</td></tr>
              <tr><td className="pt-3 text-slate-500">আদায়: নগদ</td><td className="num pt-3">{m(r.paid.cash)}</td></tr>
              <tr><td className="text-slate-500">আদায়: ব্যাংক</td><td className="num">{m(r.paid.bank)}</td></tr>
              <tr><td className="text-slate-500">আদায়: মোবাইল</td><td className="num">{m(r.paid.mobile)}</td></tr>
              <tr><td className="text-slate-500">এক্সচেঞ্জ ক্রেডিট</td><td className="num">{m(r.paid.exchange)}</td></tr>
              <tr><td className="text-slate-500">বাকি</td><td className="num">{m(r.sales.due)}</td></tr>
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h3 className="border-b p-3 font-bold">ক্যাশ বাক্স</h3>
          <table className="table">
            <tbody>
              <tr><td>শুরুর ক্যাশ</td><td className="num">{m(r.cash.opening)}</td></tr>
              <tr><td>+ নগদ বিক্রি আদায়</td><td className="num">{m(r.paid.cash)}</td></tr>
              <tr><td>+ মূল ক্যাশ থেকে নেওয়া</td><td className="num">{m(r.transferIn)}</td></tr>
              <tr><td>− নগদ রিটার্ন ফেরত</td><td className="num">{m(r.returns.cash)}</td></tr>
              <tr><td>− ক্রয়ে নগদ পরিশোধ</td><td className="num">{m(r.purchases.paid)}</td></tr>
              <tr><td>− সরবরাহকারীকে পরিশোধ</td><td className="num">{m(r.supplierPayments)}</td></tr>
              <tr><td>− খরচ</td><td className="num">{m(r.expenses)}</td></tr>
              <tr><td>− মূল ক্যাশে জমা</td><td className="num">{m(r.transferOut)}</td></tr>
              <tr className="font-bold"><td>শেষ ক্যাশ</td><td className="num">{m(r.cash.closing)}</td></tr>
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h3 className="border-b p-3 font-bold">ক্রয়</h3>
          <table className="table">
            <tbody>
              <tr><td>মোট ক্রয়</td><td className="num">{m(r.purchases.total)}</td></tr>
              <tr><td>নগদ পরিশোধ</td><td className="num">{m(r.purchases.paid)}</td></tr>
              <tr><td>বাকি (সরবরাহকারীর কাছে)</td><td className="num">{m(r.purchases.due)}</td></tr>
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h3 className="border-b p-3 font-bold">উৎপাদন</h3>
          {r.production.rows.length === 0 ? <EmptyState message="কোনো উৎপাদন নেই" /> : (
            <TableWrap>
              <table className="table">
                <thead><tr><th>পণ্য</th><th className="num">পরিমাণ</th><th className="num">খরচ</th></tr></thead>
                <tbody>
                  {r.production.rows.map((x) => <tr key={x.name}><td>{x.name}</td><td className="num">{formatQty(x.quantity)}</td><td className="num">{m(x.cost)}</td></tr>)}
                  <tr className="font-bold"><td colSpan={2}>মোট উৎপাদন খরচ</td><td className="num">{m(r.production.cost)}</td></tr>
                </tbody>
              </table>
            </TableWrap>
          )}
        </section>

        <section className="panel">
          <h3 className="border-b p-3 font-bold">লাভ (আনুমানিক)</h3>
          <table className="table">
            <tbody>
              <tr><td>নিট বিক্রি</td><td className="num">{m(r.netSales)}</td></tr>
              <tr><td>− বিক্রীত পণ্যের খরচ (গড় ক্রয়/উৎপাদন দরে)</td><td className="num">{m(r.cogs)}</td></tr>
              <tr className="font-semibold"><td>মোট লাভ</td><td className="num">{m(r.grossProfit)}</td></tr>
              <tr><td>− খরচ (ক্যাশ বাক্স থেকে)</td><td className="num">{m(r.expenses)}</td></tr>
              <tr className="font-bold"><td>নিট লাভ</td><td className={`num ${r.grossProfit - r.expenses < 0 ? "text-red-600" : ""}`}>{m(r.grossProfit - r.expenses)}</td></tr>
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h3 className="border-b p-3 font-bold">সেলসম্যান অনুযায়ী</h3>
          {r.bySalesman.length === 0 ? <EmptyState message="কোনো বিক্রি নেই" /> : (
            <TableWrap>
              <table className="table">
                <thead><tr><th>সেলসম্যান</th><th className="num">বিল</th><th className="num">বিক্রি</th></tr></thead>
                <tbody>{r.bySalesman.map((x) => <tr key={x.name}><td>{x.name}</td><td className="num">{x.count}</td><td className="num">{m(x.total)}</td></tr>)}</tbody>
              </table>
            </TableWrap>
          )}
        </section>
      </div>

      <section className="panel">
        <h3 className="border-b p-3 font-bold">সবচেয়ে বেশি বিক্রি হওয়া পণ্য</h3>
        {r.topProducts.length === 0 ? <EmptyState message="কোনো বিক্রি নেই" /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><th>পণ্য</th><th className="num">পরিমাণ</th><th className="num">বিক্রি</th></tr></thead>
              <tbody>{r.topProducts.map((x) => <tr key={x.name}><td>{x.name}</td><td className="num">{formatQty(x.quantity)}</td><td className="num">{m(x.amount)}</td></tr>)}</tbody>
            </table>
          </TableWrap>
        )}
      </section>
    </div>
  );
}
