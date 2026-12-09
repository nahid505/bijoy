import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { hrAccess, listEmployees, outstandingAdvances } from "@/server/services/rented-mill-hr";
import { RentedMillTabs, ReportPrintHeader } from "../../rented-mill-ui";
import { CYCLE_LABEL, KIND_LABEL, type PayCycle } from "@/lib/rented-mill-hr-calc";
import { toBn } from "@/lib/format";
import { EmployeesClient, type EmployeeRow } from "./employees-client";

export const metadata: Metadata = { title: "কর্মী ও লেবার প্রোফাইল - ভাড়া অটো মিল" };

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const a = await hrAccess();
  if (!a.view) redirect("/forbidden?module=RENTED_MILL");
  const sp = await searchParams;
  const kind = sp.kind === "STAFF" || sp.kind === "LABOR" ? sp.kind : "";

  const [all, adv] = await Promise.all([listEmployees(), outstandingAdvances()]);
  const rows: EmployeeRow[] = all
    .filter((e) => !kind || e.kind === kind)
    .map((e) => ({
      id: e.id,
      name: e.name,
      phone: e.phone ?? "",
      designation: e.designation ?? "",
      kind: e.kind as "STAFF" | "LABOR",
      payCycle: e.payCycle as PayCycle,
      wageRate: e.wageRate,
      otRate: e.otRate,
      joinDate: e.joinDate.toISOString().slice(0, 10),
      notes: e.notes ?? "",
      isActive: e.isActive,
      advance: adv.get(e.id)?.total ?? 0,
    }));
  const count = (k: string) => all.filter((e) => e.kind === k && e.isActive).length;
  const tab = (href: string, label: string, active: boolean) => (
    <Link href={href} className={`rounded-lg px-3 py-2 text-sm font-bold ${active ? "bg-brand-600 text-white" : "bg-ink-50 text-ink-700 hover:bg-ink-100"}`}>
      {label}
    </Link>
  );

  return (
    <div className="space-y-6">
      <RentedMillTabs role={a.role} />
      <div className="no-print flex flex-col gap-3 border-b border-rule pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">কর্মী ও লেবার প্রোফাইল</h1>
          <p className="mt-1 text-sm text-slate-500">
            {a.settings.millName} · নিয়মিত কর্মী {toBn(count("STAFF"))} জন · দৈনিক লেবার {toBn(count("LABOR"))} জন
          </p>
        </div>
      </div>
      <div className="no-print flex flex-wrap gap-2">
        {tab("/rented-mill/hr/employees", "সবাই", !kind)}
        {tab("/rented-mill/hr/employees?kind=STAFF", `${KIND_LABEL.STAFF}`, kind === "STAFF")}
        {tab("/rented-mill/hr/employees?kind=LABOR", `${KIND_LABEL.LABOR}`, kind === "LABOR")}
      </div>
      <ReportPrintHeader millName={a.settings.millName} millAddress={a.settings.millAddress} title="কর্মী ও লেবার তালিকা" subTitle={kind ? KIND_LABEL[kind] : "সকল কর্মী ও লেবার"} />
      <EmployeesClient rows={rows} canEdit={a.canAttendance} canAdvance={a.canPay} cycleLabels={CYCLE_LABEL} />
    </div>
  );
}
