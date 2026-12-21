import "server-only";
import { prisma, num } from "@/lib/db";
import { cashScopeWhere, liveEntryIds } from "./company-depot-ledger";
import { entryDay, EXPENSE_CATEGORIES, netResult, rangeFilter } from "@/lib/company-depot";

// ডিপো কমিশন ও ব্যয় হিসাব — queries. The main books are the truth: an entry counts only while its general-book voucher
// (sourceKey company-depot:<kind>:<id>) still exists, so deleting that voucher in the main books drops the entry from every total at once.
// Every query carries businessId (the tenant guard refuses a query without it).

export interface CommissionRow {
  id: string;
  day: string;
  amount: number;
  method: string;
  bankAccountId: string;
  reference: string;
  note: string;
  createdByName: string;
  status: string;
}

export interface ExpenseRow {
  id: string;
  day: string;
  category: string;
  amount: number;
  method: string;
  bankAccountId: string;
  note: string;
  createdByName: string;
  status: string;
}

/** scope = a restricted member's assigned cash / bank account ids (null = every account): only entries settled through those are visible. */
export async function listCommissions(businessId: string, from: string, to: string, scope: string[] | null = null): Promise<CommissionRow[]> {
  const rows = await prisma.companyDepotCommission.findMany({
    where: { businessId, id: { in: await liveEntryIds(businessId, "commission") }, date: rangeFilter(from, to), ...cashScopeWhere(scope) },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    take: 5000,
  });
  return rows.map((r) => ({ id: r.id, day: entryDay(r.date), amount: num(r.amount), method: r.method, bankAccountId: r.bankAccountId ?? "", reference: r.reference ?? "", note: r.note ?? "", createdByName: r.createdByName, status: r.status }));
}

export async function listExpenses(businessId: string, from: string, to: string, category?: string, scope: string[] | null = null): Promise<ExpenseRow[]> {
  const rows = await prisma.companyDepotExpense.findMany({
    where: { businessId, id: { in: await liveEntryIds(businessId, "expense") }, date: rangeFilter(from, to), ...(category ? { category } : {}), ...cashScopeWhere(scope) },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    take: 5000,
  });
  return rows.map((r) => ({ id: r.id, day: entryDay(r.date), category: r.category, amount: num(r.amount), method: r.method, bankAccountId: r.bankAccountId ?? "", note: r.note ?? "", createdByName: r.createdByName, status: r.status }));
}

export interface PeriodSummary {
  commission: number;
  commissionCount: number;
  expense: number;
  expenseCount: number;
  /** every category, also those without an entry (0) */
  byCategory: { key: string; label: string; icon: string; amount: number; count: number }[];
  net: number;
  kind: "profit" | "loss" | "even";
  resultLabel: string;
}

/** Commission vs expenses of a from–to range. */
export async function periodSummary(businessId: string, from: string, to: string, scope: string[] | null = null): Promise<PeriodSummary> {
  const date = rangeFilter(from, to);
  const [cIds, eIds] = await Promise.all([liveEntryIds(businessId, "commission"), liveEntryIds(businessId, "expense")]);
  const [commission, expenses] = await Promise.all([
    prisma.companyDepotCommission.aggregate({ where: { businessId, id: { in: cIds }, date, ...cashScopeWhere(scope) }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.companyDepotExpense.groupBy({ by: ["category"], where: { businessId, id: { in: eIds }, date, ...cashScopeWhere(scope) }, _sum: { amount: true }, _count: { _all: true } }),
  ]);
  const byCategory = EXPENSE_CATEGORIES.map((c) => {
    const g = expenses.find((e) => e.category === c.key);
    return { key: c.key as string, label: c.label as string, icon: c.icon as string, amount: num(g?._sum.amount), count: g?._count._all ?? 0 };
  });
  // entries of a category this version does not know (never written by the app) still count towards the total
  const unknown = expenses.filter((e) => !EXPENSE_CATEGORIES.some((c) => c.key === e.category));
  for (const g of unknown) byCategory.push({ key: g.category, label: g.category, icon: "•", amount: num(g._sum.amount), count: g._count._all });
  const expense = byCategory.reduce((s, c) => s + c.amount, 0);
  const commissionTotal = num(commission._sum.amount);
  const r = netResult(commissionTotal, expense);
  return {
    commission: commissionTotal,
    commissionCount: commission._count._all,
    expense: Math.round(expense * 100) / 100,
    expenseCount: byCategory.reduce((s, c) => s + c.count, 0),
    byCategory,
    net: r.net,
    kind: r.kind,
    resultLabel: r.label,
  };
}
