import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hrAccess } from "@/server/services/rented-mill-hr";
import { AutoPrint, PrintButton } from "../../../../rented-mill-ui";
import { PaySlip } from "../../pay-slip";

export default async function SlipPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  const a = await hrAccess();
  if (!a.view) redirect("/forbidden?module=RENTED_MILL");
  const { id } = await params;
  const sp = await searchParams;
  const p = await prisma.rentedMillPayroll.findUnique({ where: { id }, include: { employee: true } });
  if (!p) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {sp.print === "true" && <AutoPrint />}
      <div className="no-print flex justify-end"><PrintButton label="প্রিন্ট করুন" /></div>
      <PaySlip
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
    </div>
  );
}
