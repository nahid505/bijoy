import "server-only";
import { prisma, num } from "@/lib/db";
import { cashScopeWhere } from "./company-depot-ledger";
import { entryDay, EXPENSE_CATEGORIES, netResult, rangeFilter } from "@/lib/company-depot";

// ডিপো কমিশন ও ব্যয় হিসাব — queries. Lists and totals count APPROVED entries only; PENDING / REJECTED ones live in listPending. Every query carries businessId (the tenant guard refuses a query without it).

export interface CommissionRow {
  id: string;
  day: string;
  amount: number;
  method: string;
  bankAccountId: string;
  reference: string;
  note: string;
  createdByName: string;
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
}

/** scope = a restricted member's assigned cash / bank account ids (null = every account): only entries settled through those are visible. */
export async function listCommissions(businessId: string, from: string, to: string, scope: string[] | null = null): Promise<CommissionRow[]> {
  const rows = await prisma.companyDepotCommission.findMany({
    where: { businessId, status: "APPROVED", date: rangeFilter(from, to), ...cashScopeWhere(scope) },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    take: 5000,
  });
  return rows.map((r) => ({ id: r.id, day: entryDay(r.date), amount: num(r.amount), method: r.method, bankAccountId: r.bankAccountId ?? "", reference: r.reference ?? "", note: r.note ?? "", createdByName: r.createdByName }));
}

export async function listExpenses(businessId: string, from: string, to: string, category?: string, scope: string[] | null = null): Promise<ExpenseRow[]> {
  const rows = await prisma.companyDepotExpense.findMany({
    where: { businessId, status: "APPROVED", date: rangeFilter(from, to), ...(category ? { category } : {}), ...cashScopeWhere(scope) },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    take: 5000,
  });
  return rows.map((r) => ({ id: r.id, day: entryDay(r.date), category: r.category, amount: num(r.amount), method: r.method, bankAccountId: r.bankAccountId ?? "", note: r.note ?? "", createdByName: r.createdByName }));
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
  const [commission, expenses] = await Promise.all([
    prisma.companyDepotCommission.aggregate({ where: { businessId, status: "APPROVED", date, ...cashScopeWhere(scope) }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.companyDepotExpense.groupBy({ by: ["category"], where: { businessId, status: "APPROVED", date, ...cashScopeWhere(scope) }, _sum: { amount: true }, _count: { _all: true } }),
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

export type EntryKind = "commission" | "expense";
export type EntryStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface PendingRow {
  kind: EntryKind;
  id: string;
  day: string;
  /** "COMMISSION" or an expense category key */
  category: string;
  amount: number;
  method: string;
  bankAccountId: string;
  reference: string;
  note: string;
  createdById: string;
  createdByName: string;
  status: EntryStatus;
  reviewedByName: string;
  reviewNote: string;
}

/** Entries that are not (yet) in the books: waiting for approval or rejected, both kinds mixed, oldest first. */
export async function listPending(businessId: string, from: string, to: string, status: "PENDING" | "REJECTED", scope: string[] | null = null): Promise<PendingRow[]> {
  const where = { businessId, status, date: rangeFilter(from, to), ...cashScopeWhere(scope) };
  const [c, e] = await Promise.all([
    prisma.companyDepotCommission.findMany({ where, orderBy: [{ date: "asc" }, { createdAt: "asc" }], take: 2000 }),
    prisma.companyDepotExpense.findMany({ where, orderBy: [{ date: "asc" }, { createdAt: "asc" }], take: 2000 }),
  ]);
  const rows: (PendingRow & { at: number })[] = [
    ...c.map((r) => ({ kind: "commission" as const, id: r.id, day: entryDay(r.date), category: "COMMISSION", amount: num(r.amount), method: r.method, bankAccountId: r.bankAccountId ?? "", reference: r.reference ?? "", note: r.note ?? "", createdById: r.createdById, createdByName: r.createdByName, status: r.status as EntryStatus, reviewedByName: r.reviewedByName ?? "", reviewNote: r.reviewNote ?? "", at: r.createdAt.getTime() })),
    ...e.map((r) => ({ kind: "expense" as const, id: r.id, day: entryDay(r.date), category: r.category, amount: num(r.amount), method: r.method, bankAccountId: r.bankAccountId ?? "", reference: "", note: r.note ?? "", createdById: r.createdById, createdByName: r.createdByName, status: r.status as EntryStatus, reviewedByName: r.reviewedByName ?? "", reviewNote: r.reviewNote ?? "", at: r.createdAt.getTime() })),
  ];
  rows.sort((a, b) => (a.day === b.day ? a.at - b.at : a.day < b.day ? -1 : 1));
  return rows.map(({ at: _at, ...r }) => r as PendingRow);
}

export interface PendingTotals {
  count: number;
  commissionCount: number;
  commission: number;
  expenseCount: number;
  expense: number;
  /** earliest / latest entry day (null when nothing is waiting) */
  first: string | null;
  last: string | null;
}

/** Everything waiting for approval, whatever its date. */
export async function pendingTotals(businessId: string, scope: string[] | null = null): Promise<PendingTotals> {
  const where = { businessId, status: "PENDING", ...cashScopeWhere(scope) };
  const [c, e] = await Promise.all([
    prisma.companyDepotCommission.aggregate({ where, _sum: { amount: true }, _count: { _all: true }, _min: { date: true }, _max: { date: true } }),
    prisma.companyDepotExpense.aggregate({ where, _sum: { amount: true }, _count: { _all: true }, _min: { date: true }, _max: { date: true } }),
  ]);
  const dates = [c._min.date, e._min.date].filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime());
  const maxes = [c._max.date, e._max.date].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime());
  return {
    count: c._count._all + e._count._all,
    commissionCount: c._count._all,
    commission: num(c._sum.amount),
    expenseCount: e._count._all,
    expense: num(e._sum.amount),
    first: dates[0] ? entryDay(dates[0]) : null,
    last: maxes[0] ? entryDay(maxes[0]) : null,
  };
}

export async function rejectedCount(businessId: string, scope: string[] | null = null): Promise<number> {
  const where = { businessId, status: "REJECTED", ...cashScopeWhere(scope) };
  const [c, e] = await Promise.all([
    prisma.companyDepotCommission.count({ where }),
    prisma.companyDepotExpense.count({ where }),
  ]);
  return c + e;
}
