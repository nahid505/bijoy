import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hrAccess, payrollSheet } from "@/server/services/rented-mill-hr";
import { AutoPrint, RentedMillTabs, ReportPrintHeader } from "../../rented-mill-ui";
import { ReportToolbar } from "../../report-toolbar";
import { dayBounds, isDay, monthRange, parseDayRange, todayDhaka, addDays } from "@/lib/rented-mill-range";
import { CYCLE_LABEL, isCycle, type PayCycle } from "@/lib/rented-mill-hr-calc";
import { getBengaliDateLabel, toBn } from "@/lib/format";
import { PayrollSheet, PayrollHistory } from "./payroll-client";

export const metadata: Metadata = { title: "বেতন ও মজুরি - ভাড়া অটো মিল" };

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<{ cycle?: string; from?: string; to?: string; print?: string }>;
}) {
  const a = await hrAccess();
  if (!a.view) redirect("/forbidden?module=RENTED_MILL");
  const sp = await searchParams;
  const cycle: PayCycle = isCycle(sp.cycle) ? sp.cycle : "DAILY";
  const today = todayDhaka();
  const fallback = cycle === "MONTHLY" ? monthRange(today) : cycle === "WEEKLY" ? { from: addDays(today, -6), to: today } : { from: today, to: today };
  const range = parseDayRange(isDay(sp.from) || isDay(sp.to) ? sp : {}, fallback);
  const { start, end } = dayBounds(range);
  const rangeLabel = range.isSingle
    ? getBengaliDateLabel(start)
    : `${getBengaliDateLabel(start)} থেকে ${getBengaliDateLabel(end)} (${toBn(range.days)} দিন)`;

  const sheet = await payrollSheet(cycle, range.from, range.to);
  const employees = await prisma.rentedMillEmployee.findMany({ where: { payCycle: cycle }, select: { id: true } });
  const history = await prisma.rentedMillPayroll.findMany({
    where: { cycle, employeeId: { in: employees.map((e) => e.id) }, periodFrom: { lte: end }, periodTo: { gte: start } },
    include: { employee: { select: { name: true, designation: true } } },
    orderBy: { createdAt: "desc" },
  });

  const tabHref = (c: PayCycle) => `/rented-mill/hr/payroll?cycle=${c}`;
  const exportRows: (string | number)[][] = [
    ["ক্রম", "নাম", "পদবি", "উপস্থিত", "অর্ধদিবস", "ছুটি", "অনুপস্থিত", "পেইড দিন", "OT ঘণ্টা", "মোট বেতন/মজুরি", "বকেয়া অগ্রিম"],
    ...sheet.map((r, i) => [i + 1, r.name, r.designation ?? "", r.present, r.half, r.leave, r.absent, r.paidDays, r.otHours, r.gross, r.advanceOutstanding]),
    ["", "সর্বমোট", "", "", "", "", "", "", "", sheet.reduce((s, r) => s + r.gross, 0), sheet.reduce((s, r) => s + r.advanceOutstanding, 0)],
  ];

  return (
    <div className="space-y-6">
      {sp.print === "true" && <AutoPrint />}
      <RentedMillTabs role={a.role} />
      <div className="no-print border-b border-rule pb-4">
        <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">বেতন ও মজুরি ব্যবস্থাপনা</h1>
        <p className="mt-1 text-sm text-slate-500">
          {a.settings.millName} · {CYCLE_LABEL[cycle]} · সময়কাল: <b>{rangeLabel}</b>
        </p>
      </div>

      <div className="no-print flex flex-wrap gap-2">
        {(["DAILY", "WEEKLY", "MONTHLY"] as PayCycle[]).map((c) => (
          <Link key={c} href={tabHref(c)} className={`rounded-lg px-3 py-2 text-sm font-bold ${cycle === c ? "bg-brand-600 text-white" : "bg-ink-50 text-ink-700 hover:bg-ink-100"}`}>
            {c === "DAILY" ? "দৈনিক হাজিরা (লেবার)" : c === "WEEKLY" ? "৭ দিনের বেতন" : "১ মাসের বেতন"}
          </Link>
        ))}
      </div>

      <ReportToolbar
        basePath="/rented-mill/hr/payroll"
        from={range.from}
        to={range.to}
        extra={{ cycle }}
        title={`${CYCLE_LABEL[cycle]} — বেতন/মজুরি শিট`}
        rangeLabel={rangeLabel}
        millName={a.settings.millName}
        millAddress={a.settings.millAddress}
        fileName={`payroll-${cycle.toLowerCase()}`}
        sheets={[{ name: "বেতন শিট", rows: exportRows }]}
      >
        {history.length > 0 && (
          <Link href={`/rented-mill/hr/payroll/slips?cycle=${cycle}&from=${range.from}&to=${range.to}`} className="inline-flex items-center gap-1.5 rounded-lg border border-rule bg-white px-3 py-2 text-sm font-semibold text-ink-900 shadow-2xs hover:bg-ink-50" target="_blank">
            🧾 সব পে-স্লিপ
          </Link>
        )}
      </ReportToolbar>

      <ReportPrintHeader millName={a.settings.millName} millAddress={a.settings.millAddress} title={`${CYCLE_LABEL[cycle]} — বেতন/মজুরি শিট`} subTitle={`সময়কাল: ${rangeLabel}`} />

      <PayrollSheet cycle={cycle} from={range.from} to={range.to} rows={sheet} canPay={a.canPay} />

      <h2 className="no-print text-lg font-bold text-ink-900">এই সময়ের পরিশোধ ও পে-স্লিপ</h2>
      <PayrollHistory
        canApprove={a.canApprove}
        rows={history.map((h) => ({
          id: h.id,
          payrollNo: h.payrollNo,
          name: h.employee.name,
          from: h.periodFrom.toISOString().slice(0, 10),
          to: h.periodTo.toISOString().slice(0, 10),
          gross: h.grossAmount,
          advance: h.advanceDeducted,
          net: h.netAmount,
          status: h.status,
          paidDate: h.paidDate.toISOString().slice(0, 10),
        }))}
      />
    </div>
  );
}
