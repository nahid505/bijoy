import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { withBypassTenantCheck } from "@/lib/tenant-isolation";
import { requireSuperAdmin } from "@/server/super-admin";
import { ClosingWizard } from "./wizard";

export const metadata: Metadata = { title: "হিসাব সমাপনী — সুপার অ্যাডমিন" };
export const dynamic = "force-dynamic";

export default async function ClosingPage() {
  await requireSuperAdmin();
  const [companies, history] = await Promise.all([
    prisma.business.findMany({ select: { id: true, name: true, lockDate: true }, orderBy: { name: "asc" } }),
    withBypassTenantCheck(async () => await prisma.periodClosing.findMany({ where: { status: "COMPLETED" }, orderBy: { completedAt: "desc" }, take: 10 })),
  ]);
  const nameOf = new Map(companies.map((c) => [c.id, c.name]));
  return (
    <>
      <PageHeader title="হিসাব সমাপনী ও আর্কাইভ" description="নির্দিষ্ট তারিখ পর্যন্ত লেনদেন Excel ও বই-স্টাইল প্রিন্টে সংরক্ষণ করে সার্ভার থেকে সরানো হয়; শুধু জের ও মজুদ থাকে" />
      <ClosingWizard companies={companies.map((c) => ({ id: c.id, name: c.name, lockDate: c.lockDate ? c.lockDate.toISOString().slice(0, 10) : null }))} />
      {history.length > 0 && (
        <section className="panel mt-6">
          <div className="panel-head"><h2 className="panel-title">সম্পন্ন সমাপনী</h2></div>
          <ul className="divide-y p-2 text-sm">
            {history.map((h) => <li key={h.id} className="px-2 py-1.5">{nameOf.get(h.businessId) ?? h.businessId} — {h.cutoffDate.toISOString().slice(0, 10)} পর্যন্ত ({h.completedAt?.toISOString().slice(0, 10)})</li>)}
          </ul>
        </section>
      )}
    </>
  );
}
