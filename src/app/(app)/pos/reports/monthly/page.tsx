import type { Metadata } from "next";
import { formatDate, formatMoney, toDateInput } from "@/lib/format";
import { EmptyState, FilterBar, FilterField, PageHeader, TableWrap } from "@/components/ui";
import { PrintButton } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { bdMonthRange, monthDays, periodReport } from "@/server/services/pos";
import { PosNav } from "../../pos-nav";
import { ReportView } from "../report-view";

export const metadata: Metadata = { title: "POS মাসিক রিপোর্ট" };

export default async function PosMonthlyReportPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:reports");
  const p = await readParams(searchParams);
  const month = p.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(p.month) ? p.month : toDateInput().slice(0, 7);
  const cur = ctx.business.currencySymbol;
  const m = (n: number) => formatMoney(n, cur);
  const [report, days] = await Promise.all([periodReport(ctx.business.id, bdMonthRange(month)), monthDays(ctx.business.id, month)]);
  const tot = days.reduce((t, d) => ({ bills: t.bills + d.bills, sales: t.sales + d.sales, returns: t.returns + d.returns, purchases: t.purchases + d.purchases, production: t.production + d.production, expenses: t.expenses + d.expenses }), { bills: 0, sales: 0, returns: 0, purchases: 0, production: 0, expenses: 0 });
  return (
    <>
      <PageHeader title="মাসিক রিপোর্ট" description={`${month} — মোট বিক্রি ও ক্রয়, দিনভিত্তিক হিসাব`} className="mb-3" actions={<PrintButton />} />
      <PosNav />
      <FilterBar action="/pos/reports/monthly">
        <FilterField label="মাস"><input type="month" name="month" defaultValue={month} className="input w-44" /></FilterField>
      </FilterBar>
      <div className="mt-4 space-y-4">
        <ReportView r={report} currency={cur} period="month" />
        <section className="panel">
          <h3 className="border-b p-3 font-bold">দিনভিত্তিক সারসংক্ষেপ</h3>
          {days.length === 0 ? <EmptyState message="এই মাসে কোনো লেনদেন নেই" /> : (
            <TableWrap>
              <table className="table">
                <thead><tr><th>তারিখ</th><th className="num">বিল</th><th className="num">বিক্রি</th><th className="num">রিটার্ন</th><th className="num">ক্রয়</th><th className="num">উৎপাদন খরচ</th><th className="num">খরচ</th><th className="num">ক্যাশ বাড়া/কমা</th></tr></thead>
                <tbody>
                  {days.map((d) => (
                    <tr key={d.day}>
                      <td className="whitespace-nowrap">{formatDate(new Date(`${d.day}T00:00:00Z`))}</td>
                      <td className="num">{d.bills}</td><td className="num font-semibold">{m(d.sales)}</td><td className="num">{m(d.returns)}</td><td className="num">{m(d.purchases)}</td><td className="num">{m(d.production)}</td><td className="num">{m(d.expenses)}</td>
                      <td className={`num ${d.cashNet < 0 ? "text-red-600" : ""}`}>{m(d.cashNet)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold"><td>মোট</td><td className="num">{tot.bills}</td><td className="num">{m(tot.sales)}</td><td className="num">{m(tot.returns)}</td><td className="num">{m(tot.purchases)}</td><td className="num">{m(tot.production)}</td><td className="num">{m(tot.expenses)}</td><td /></tr>
                </tbody>
              </table>
            </TableWrap>
          )}
        </section>
      </div>
    </>
  );
}
