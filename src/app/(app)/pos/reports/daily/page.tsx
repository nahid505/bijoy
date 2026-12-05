import type { Metadata } from "next";
import { formatDate, toDateInput } from "@/lib/format";
import { FilterBar, FilterField, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { bdDayRange, periodReport } from "@/server/services/pos";
import { PosNav } from "../../pos-nav";
import { ReportView } from "../report-view";

export const metadata: Metadata = { title: "POS দৈনিক রিপোর্ট" };

export default async function PosDailyReportPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:reports");
  const p = await readParams(searchParams);
  const day = p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && !Number.isNaN(Date.parse(`${p.date}T00:00:00Z`)) ? p.date : toDateInput();
  const report = await periodReport(ctx.business.id, bdDayRange(day));
  return (
    <>
      <PageHeader title="দৈনিক রিপোর্ট" description={`${formatDate(new Date(`${day}T00:00:00Z`))} — মোট বিক্রি, ক্যাশ, ক্রয় ও উৎপাদন`} className="mb-3" actions={<PrintButton />} />
      <PosNav />
      <FilterBar action="/pos/reports/daily">
        <FilterField label="তারিখ"><input type="date" name="date" defaultValue={day} className="input w-44" /></FilterField>
      </FilterBar>
      <div className="mt-4"><ReportView r={report} currency={ctx.business.currencySymbol} period="day" /></div>
    </>
  );
}
