// ভাড়া অটো মিল — হাজিরা ও বেতন: access rules and the data the pages and actions share.
import { prisma } from "@/lib/db";
import { requireContext } from "@/server/auth";
import { getRentedMillSettings, resolveRentedMillRole } from "@/lib/rented-mill";
import { hasPermission } from "@/lib/permissions";
import { dayBounds, rangeDays } from "@/lib/rented-mill-range";
import {
  computeGross,
  isCycle,
  isStatus,
  type AttStatus,
  type PayCycle,
} from "@/lib/rented-mill-hr-calc";

export async function hrAccess() {
  const ctx = await requireContext();
  const settings = await getRentedMillSettings();
  const role = resolveRentedMillRole(ctx, settings);
  const perms = ctx.permissions;
  const open = role !== "GUEST";
  const full = role === "SUPER_ADMIN";
  const staff = role === "ACCOUNTANT";
  return {
    ctx,
    settings,
    role,
    view: open,
    canAttendance: open && (full || staff || hasPermission(perms, "rented_mill:attendance")),
    canPay: open && (full || staff || hasPermission(perms, "rented_mill:payroll")),
    canApprove: full,
  };
}
export type HrAccess = Awaited<ReturnType<typeof hrAccess>>;

/** noon of a "YYYY-MM-DD" day, the one timestamp an attendance row of that day is stored with */
export const dayNoon = (day: string) => new Date(`${day}T12:00:00`);

export function listEmployees() {
  return prisma.rentedMillEmployee.findMany({ orderBy: [{ isActive: "desc" }, { kind: "asc" }, { name: "asc" }] });
}

export async function outstandingAdvances(employeeIds?: string[]) {
  const rows = await prisma.rentedMillAdvance.findMany({
    where: { ...(employeeIds ? { employeeId: { in: employeeIds } } : {}), status: { not: "REJECTED" } },
    orderBy: { date: "asc" },
  });
  const map = new Map<string, { total: number; items: typeof rows }>();
  for (const a of rows) {
    if (a.amount - a.recovered <= 0.004) continue;
    const e = map.get(a.employeeId) ?? { total: 0, items: [] };
    e.total += a.amount - a.recovered;
    e.items.push(a);
    map.set(a.employeeId, e);
  }
  return map;
}

export interface SheetRow {
  employeeId: string;
  name: string;
  designation: string | null;
  kind: string;
  wageRate: number;
  otRate: number;
  present: number;
  half: number;
  leave: number;
  absent: number;
  markedDays: number;
  periodDays: number;
  paidDays: number;
  otHours: number;
  base: number;
  otAmount: number;
  gross: number;
  advanceOutstanding: number;
  alreadyPaid: number;
}

/** One line per active employee of this pay cycle: unpaid attendance in the period → gross, with the open advance beside it. */
export async function payrollSheet(cycle: PayCycle, from: string, to: string): Promise<SheetRow[]> {
  if (!isCycle(cycle)) return [];
  const { start, end } = dayBounds({ from, to });
  const periodDays = rangeDays(from, to);
  const employees = await prisma.rentedMillEmployee.findMany({
    where: { isActive: true, payCycle: cycle },
    orderBy: { name: "asc" },
  });
  if (employees.length === 0) return [];
  const ids = employees.map((e) => e.id);
  const [att, paid, adv] = await Promise.all([
    prisma.rentedMillAttendance.findMany({
      where: { employeeId: { in: ids }, date: { gte: start, lte: end } },
    }),
    prisma.rentedMillPayroll.groupBy({
      by: ["employeeId"],
      where: { employeeId: { in: ids }, periodFrom: { lte: end }, periodTo: { gte: start }, status: { not: "REJECTED" } },
      _sum: { netAmount: true },
    }),
    outstandingAdvances(ids),
  ]);
  const paidMap = new Map(paid.map((p) => [p.employeeId, p._sum.netAmount ?? 0]));
  return employees.map((e) => {
    const mine = att.filter((a) => a.employeeId === e.id);
    const unpaid = mine.filter((a) => !a.payrollId);
    const g = computeGross(
      cycle,
      e.wageRate,
      e.otRate,
      periodDays,
      unpaid.map((a) => ({ status: (isStatus(a.status) ? a.status : "ABSENT") as AttStatus, otHours: a.otHours, dayWage: a.dayWage })),
    );
    const count = (s: string) => mine.filter((a) => a.status === s).length;
    return {
      employeeId: e.id,
      name: e.name,
      designation: e.designation,
      kind: e.kind,
      wageRate: e.wageRate,
      otRate: e.otRate,
      present: count("PRESENT"),
      half: count("HALF"),
      leave: count("LEAVE"),
      absent: count("ABSENT"),
      markedDays: mine.length,
      periodDays,
      paidDays: g.paidDays,
      otHours: g.otHours,
      base: g.base,
      otAmount: g.otAmount,
      gross: g.gross,
      advanceOutstanding: adv.get(e.id)?.total ?? 0,
      alreadyPaid: paidMap.get(e.id) ?? 0,
    };
  });
}
