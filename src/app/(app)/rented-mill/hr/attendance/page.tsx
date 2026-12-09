import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hrAccess } from "@/server/services/rented-mill-hr";
import { AutoPrint, RentedMillTabs, ReportPrintHeader } from "../../rented-mill-ui";
import { ReportToolbar } from "../../report-toolbar";
import { dayBounds, parseDayRange } from "@/lib/rented-mill-range";
import { ATT_STATUS_LABEL, KIND_LABEL, isStatus } from "@/lib/rented-mill-hr-calc";
import { getBengaliDateLabel, toBn } from "@/lib/format";
import { AttendanceEntry, type EntryRow } from "./attendance-client";

export const metadata: Metadata = { title: "হাজিরা খাতা - ভাড়া অটো মিল" };

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; date?: string; kind?: string; print?: string }>;
}) {
  const a = await hrAccess();
  if (!a.view) redirect("/forbidden?module=RENTED_MILL");
  const sp = await searchParams;
  const range = parseDayRange(sp);
  const { start, end } = dayBounds(range);
  const kind = sp.kind === "STAFF" || sp.kind === "LABOR" ? sp.kind : "";
  const rangeLabel = range.isSingle
    ? getBengaliDateLabel(start)
    : `${getBengaliDateLabel(start)} থেকে ${getBengaliDateLabel(end)} (${toBn(range.days)} দিন)`;

  const employees = await prisma.rentedMillEmployee.findMany({
    where: { ...(kind ? { kind } : {}), OR: [{ isActive: true }, { attendances: { some: { date: { gte: start, lte: end } } } }] },
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  });
  const att = await prisma.rentedMillAttendance.findMany({
    where: { employeeId: { in: employees.map((e) => e.id) }, date: { gte: start, lte: end } },
    orderBy: { date: "asc" },
  });

  const href = (k: string) => {
    const p = new URLSearchParams({ from: range.from, to: range.to });
    if (k) p.set("kind", k);
    return `/rented-mill/hr/attendance?${p}`;
  };
  const tab = (k: string, label: string) => (
    <Link href={href(k)} className={`rounded-lg px-3 py-2 text-sm font-bold ${kind === k ? "bg-brand-600 text-white" : "bg-ink-50 text-ink-700 hover:bg-ink-100"}`}>
      {label}
    </Link>
  );

  const dayRows: EntryRow[] = employees
    .filter((e) => e.isActive || att.some((x) => x.employeeId === e.id))
    .map((e) => {
      const mine = att.find((x) => x.employeeId === e.id);
      return {
        employeeId: e.id,
        name: e.name,
        designation: e.designation ?? "",
        kind: e.kind as "STAFF" | "LABOR",
        payCycle: e.payCycle as "DAILY" | "WEEKLY" | "MONTHLY",
        wageRate: e.wageRate,
        otRate: e.otRate,
        status: mine && isStatus(mine.status) ? mine.status : null,
        otHours: mine?.otHours ?? 0,
        workNote: mine?.workNote ?? "",
        dayWage: mine?.dayWage ?? 0,
        paid: !!mine?.payrollId,
      };
    });

  // read-only register: one line per person; for a single day it is the saved state, for a range the counts
  const summary = employees.map((e) => {
    const mine = att.filter((x) => x.employeeId === e.id);
    const c = (s: string) => mine.filter((x) => x.status === s).length;
    return {
      e,
      p: c("PRESENT"),
      h: c("HALF"),
      l: c("LEAVE"),
      ab: c("ABSENT"),
      ot: mine.reduce((s, x) => s + x.otHours, 0),
      wage: mine.reduce((s, x) => s + x.dayWage, 0),
      note: range.isSingle ? (mine[0]?.workNote ?? "") : "",
      status: range.isSingle && mine[0] && isStatus(mine[0].status) ? ATT_STATUS_LABEL[mine[0].status] : "",
    };
  });
  const exportRows: (string | number)[][] = range.isSingle
    ? [
        ["ক্রম", "নাম", "ধরন", "অবস্থা", "OT ঘণ্টা", "মজুরি (দৈনিক)", "কাজের বিবরণ"],
        ...summary.map((s, i) => [i + 1, s.e.name, KIND_LABEL[s.e.kind as "STAFF" | "LABOR"], s.status || "—", s.ot, s.wage, s.note]),
      ]
    : [
        ["ক্রম", "নাম", "ধরন", "উপস্থিত", "অর্ধদিবস", "ছুটি", "অনুপস্থিত", "OT ঘণ্টা", "মজুরি (দৈনিক)"],
        ...summary.map((s, i) => [i + 1, s.e.name, KIND_LABEL[s.e.kind as "STAFF" | "LABOR"], s.p, s.h, s.l, s.ab, s.ot, s.wage]),
      ];

  return (
    <div className="space-y-6">
      {sp.print === "true" && <AutoPrint />}
      <RentedMillTabs role={a.role} />
      <div className="no-print border-b border-rule pb-4">
        <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">হাজিরা খাতা</h1>
        <p className="mt-1 text-sm text-slate-500">
          {a.settings.millName} · {range.isSingle ? "তারিখ" : "সময়কাল"}: <b>{rangeLabel}</b>
        </p>
      </div>

      <ReportToolbar
        basePath="/rented-mill/hr/attendance"
        from={range.from}
        to={range.to}
        extra={kind ? { kind } : {}}
        title="হাজিরা খাতা"
        rangeLabel={rangeLabel}
        millName={a.settings.millName}
        millAddress={a.settings.millAddress}
        fileName="attendance"
        sheets={[{ name: "হাজিরা খাতা", rows: exportRows }]}
      />

      <div className="no-print flex flex-wrap gap-2">
        {tab("", "সবাই")}
        {tab("STAFF", KIND_LABEL.STAFF)}
        {tab("LABOR", KIND_LABEL.LABOR)}
      </div>

      <ReportPrintHeader millName={a.settings.millName} millAddress={a.settings.millAddress} title="হাজিরা খাতা" subTitle={`${range.isSingle ? "তারিখ" : "সময়কাল"}: ${rangeLabel}${kind ? ` · ${KIND_LABEL[kind]}` : ""}`} />

      {range.isSingle && <AttendanceEntry day={range.from} rows={dayRows} canEdit={a.canAttendance} canPay={a.canPay} />}

      <div className={`${range.isSingle ? "hidden print:block" : ""} overflow-x-auto rounded-xl border border-rule bg-white print:border-black`}>
        <table className="w-full min-w-[640px] text-left text-sm print:text-[11px] rented-mill-report-table">
          <thead>
            <tr className="border-b border-rule bg-slate-100 font-bold text-slate-800 print:bg-slate-200">
              <th className="px-3 py-2.5">ক্রম</th>
              <th className="px-3 py-2.5">নাম</th>
              <th className="px-3 py-2.5">ধরন</th>
              {range.isSingle ? (
                <>
                  <th className="px-3 py-2.5">অবস্থা</th>
                  <th className="px-3 py-2.5 text-right">OT ঘণ্টা</th>
                  <th className="px-3 py-2.5 text-right">মজুরি (দৈনিক)</th>
                  <th className="px-3 py-2.5">কাজের বিবরণ</th>
                  <th className="hidden px-3 py-2.5 print:table-cell">স্বাক্ষর</th>
                </>
              ) : (
                <>
                  <th className="px-3 py-2.5 text-right">উপস্থিত</th>
                  <th className="px-3 py-2.5 text-right">অর্ধদিবস</th>
                  <th className="px-3 py-2.5 text-right">ছুটি</th>
                  <th className="px-3 py-2.5 text-right">অনুপস্থিত</th>
                  <th className="px-3 py-2.5 text-right">OT ঘণ্টা</th>
                  <th className="px-3 py-2.5 text-right">মজুরি (দৈনিক)</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {summary.length === 0 && (
              <tr><td colSpan={9} className="py-10 text-center text-slate-400">কোনো কর্মী বা লেবার নেই।</td></tr>
            )}
            {summary.map((s, i) => (
              <tr key={s.e.id}>
                <td className="px-3 py-2">{toBn(i + 1)}</td>
                <td className="px-3 py-2 font-bold">{s.e.name}</td>
                <td className="px-3 py-2">{KIND_LABEL[s.e.kind as "STAFF" | "LABOR"]}</td>
                {range.isSingle ? (
                  <>
                    <td className="px-3 py-2">{s.status || "—"}</td>
                    <td className="px-3 py-2 text-right">{toBn(s.ot)}</td>
                    <td className="px-3 py-2 text-right">{s.wage ? `৳${toBn(s.wage)}` : "—"}</td>
                    <td className="px-3 py-2">{s.note || "—"}</td>
                    <td className="hidden px-3 py-2 print:table-cell"></td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-2 text-right">{toBn(s.p)}</td>
                    <td className="px-3 py-2 text-right">{toBn(s.h)}</td>
                    <td className="px-3 py-2 text-right">{toBn(s.l)}</td>
                    <td className="px-3 py-2 text-right">{toBn(s.ab)}</td>
                    <td className="px-3 py-2 text-right">{toBn(s.ot)}</td>
                    <td className="px-3 py-2 text-right">{s.wage ? `৳${toBn(s.wage)}` : "—"}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!range.isSingle && (
        <p className="no-print text-xs text-slate-500">
          হাজিরা এন্ট্রি করতে শুরু ও শেষের তারিখ একই দিন দিন (বা <b>আগের/পরের দিন</b> বাটন ব্যবহার করুন)।
        </p>
      )}
    </div>
  );
}
