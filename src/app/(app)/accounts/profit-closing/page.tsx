import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { addDays, formatDate, formatMoney, toDateInput } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { listClosings, listPartners } from "@/server/services/profit-closing";
import { ClosingForm, PartnerEditor } from "./client";

export const metadata: Metadata = { title: "হিসাব ক্লোজ ও লাভ-ক্ষতি বণ্টন" };
export const dynamic = "force-dynamic";

export default async function ProfitClosingPage() {
  const ctx = await requirePermission("accounts:manage");
  const businessId = ctx.business.id;
  const [partners, closings, payAccounts, business] = await Promise.all([
    listPartners(businessId),
    listClosings(businessId),
    prisma.account.findMany({ where: { businessId, kind: { in: ["CASH", "BANK"] }, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { booksStartDate: true, lockDate: true } }),
  ]);
  const lastTo = closings.filter((c) => c.status === "CLOSED").map((c) => c.toDate).sort((a, b) => b.getTime() - a.getTime())[0];
  const defaultFrom = lastTo ? addDays(toDateInput(lastTo), 1) : toDateInput(business.booksStartDate);
  const cur = ctx.business.currencySymbol;
  return (
    <>
      <PageHeader title="হিসাব ক্লোজ ও লাভ-ক্ষতি বণ্টন" description="পিরিয়ডের লাভ-ক্ষতি নির্ণয়, মালিক/পার্টনারদের মধ্যে বণ্টন ও হ্যান্ডওভার। কোনো লেনদেন মোছা হয় না — শুধু তারিখ লক হয়।" crumbs={[{ label: "হিসাব" }, { label: "হিসাব ক্লোজ" }]} />
      <div className="space-y-5">
        <ClosingForm defaultFrom={defaultFrom} payAccounts={payAccounts} />
        <PartnerEditor partners={partners} />
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">ক্লোজিং তালিকা</h2></div>
          {closings.length === 0 ? <p className="p-4 text-sm text-slate-500">এখনো কোনো পিরিয়ড ক্লোজ হয়নি।</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="border-b text-left"><th className="p-2">নং</th><th className="p-2">পিরিয়ড</th><th className="p-2 text-right">নিট লাভ/(ক্ষতি)</th><th className="p-2">অবস্থা</th><th className="p-2" /></tr></thead>
              <tbody>
                {closings.map((c) => (
                  <tr key={c.id} className="border-b">
                    <td className="p-2 font-semibold">{c.closingNo}</td>
                    <td className="p-2">{formatDate(c.fromDate)} – {formatDate(c.toDate)}</td>
                    <td className="p-2 text-right tabular-nums">{formatMoney(Number(c.netProfit), cur)}</td>
                    <td className="p-2">{c.status === "CLOSED" ? "ক্লোজ" : "রি-ওপেন"}</td>
                    <td className="p-2"><Link prefetch={false} className="text-brand-700 underline" href={`/accounts/profit-closing/${c.id}`}>স্টেটমেন্ট / স্লিপ</Link></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>
      </div>
    </>
  );
}
