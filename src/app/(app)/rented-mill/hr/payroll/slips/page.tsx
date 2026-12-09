import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hrAccess } from "@/server/services/rented-mill-hr";
import { AutoPrint, PrintButton } from "../../../rented-mill-ui";
import { dayBounds, parseDayRange } from "@/lib/rented-mill-range";
import { isCycle } from "@/lib/rented-mill-hr-calc";
import { PaySlip } from "../pay-slip";

export default async function SlipsPage({ searchParams }: { searchParams: Promise<{ cycle?: string; from?: string; to?: string; print?: string }> }) {
  const a = await hrAccess();
  if (!a.view) redirect("/forbidden?module=RENTED_MILL");
  const sp = await searchParams;
  const range = parseDayRange(sp);
  const { start, end } = dayBounds(range);
  const rows = await prisma.rentedMillPayroll.findMany({
    where: { ...(isCycle(sp.cycle) ? { cycle: sp.cycle } : {}), periodFrom: { lte: end }, periodTo: { gte: start } },
    include: { employee: true },
    orderBy: [{ employee: { name: "asc" } }],
  });
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {sp.print === "true" && <AutoPrint />}
      <div className="no-print flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-600">{rows.length} টি পে-স্লিপ</span>
        <PrintButton label="সব স্লিপ প্রিন্ট করুন" />
      </div>
      {rows.map((p) => (
        <PaySlip
          key={p.id}
          millName={a.settings.millName}
          millAddress={a.settings.millAddress}
          s={{
            payrollNo: p.payrollNo,
            name: p.employee.name,
            designation: p.employee.designation,
            phone: p.employee.phone,
            cycle: p.cycle,
            from: p.periodFrom.toISOString().slice(0, 10),
            to: p.periodTo.toISOString().slice(0, 10),
            paidDays: p.paidDays,
            otHours: p.otHours,
            gross: p.grossAmount,
            advance: p.advanceDeducted,
            net: p.netAmount,
            paidDate: p.paidDate.toISOString().slice(0, 10),
            status: p.status,
            notes: p.notes,
          }}
        />
      ))}
    </div>
  );
}
