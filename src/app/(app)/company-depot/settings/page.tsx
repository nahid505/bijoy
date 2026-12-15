import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { requirePermission } from "@/server/auth";
import { COMPANY_DEPOT_ACCESS } from "@/lib/permissions";
import { resolveCash } from "@/server/services/company-depot-ledger";
import { CdTabs } from "../company-depot-ui";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "ক্যাশ ও হিসাবরক্ষক নির্ধারণ — ডিপো কমিশন ও ব্যয় হিসাব" };

export default async function CompanyDepotSettingsPage() {
  const ctx = await requirePermission(COMPANY_DEPOT_ACCESS.view);
  if (!ctx.isOwner && !ctx.user.isSuperAdmin) redirect("/forbidden");
  const businessId = ctx.business.id;
  const [cashes, members, current] = await Promise.all([
    prisma.account.findMany({ where: { businessId, kind: "CASH", isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.membership.findMany({ where: { businessId }, select: { userId: true, user: { select: { name: true, email: true, isSuperAdmin: true } }, role: { select: { name: true, isSystem: true } } }, orderBy: { createdAt: "asc" } }),
    resolveCash(prisma, businessId, null).catch(() => null),
  ]);
  const sums = await prisma.journalEntry.groupBy({ by: ["accountId"], where: { businessId, accountId: { in: cashes.map((c) => c.id) } }, _sum: { debit: true, credit: true } });
  const bal = (id: string) => {
    const s = sums.find((x) => x.accountId === id);
    return Number(s?._sum.debit ?? 0) - Number(s?._sum.credit ?? 0);
  };
  const assigned = current ? await prisma.userPaymentAccount.findMany({ where: { businessId, accountId: current.id }, select: { userId: true } }) : [];
  const counts = await prisma.userPaymentAccount.groupBy({ by: ["userId"], where: { businessId }, _count: { _all: true } });
  const list = members
    .filter((m) => !m.role.isSystem && !m.user.isSuperAdmin)
    .map((m) => {
      const has = assigned.some((a) => a.userId === m.userId);
      const total = counts.find((c) => c.userId === m.userId)?._count._all ?? 0;
      return { userId: m.userId, name: m.user.name, email: m.user.email ?? "", roleName: m.role.name, otherCash: Math.max(0, total - (has ? 1 : 0)) };
    });
  return (
    <div className="space-y-5">
      <CdTabs active="/company-depot/settings" ctx={ctx} />
      <div>
        <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">ক্যাশ ও হিসাবরক্ষক নির্ধারণ</h1>
        <p className="mt-0.5 text-sm text-slate-500">কোন ক্যাশ অ্যাকাউন্টে ডিপো কমিশনের হিসাব চলবে এবং কোন হিসাবরক্ষক তা পরিচালনা করবেন — শুধু মালিক ও Super Admin এটি বদলাতে পারেন।</p>
      </div>
      <SettingsForm
        cashOptions={cashes.map((c) => ({ id: c.id, name: c.name, balance: formatMoney(bal(c.id)) }))}
        members={list}
        initialCash={current?.id ?? ""}
        initialUsers={list.filter((m) => assigned.some((a) => a.userId === m.userId)).map((m) => m.userId)}
      />
    </div>
  );
}
