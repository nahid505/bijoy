"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { logServerError } from "@/lib/server-diagnostics";
import { dayBounds, isDay } from "@/lib/rented-mill-range";
import {
  allocateAdvance,
  computeGross,
  dailyWage,
  isCycle,
  isStatus,
  maxAdvanceDeduction,
  round2,
  type AttStatus,
  type PayCycle,
} from "@/lib/rented-mill-hr-calc";
import { dayNoon, hrAccess, outstandingAdvances, payrollSheet } from "@/server/services/rented-mill-hr";

type Result = { ok: true; message: string } | { ok: false; message: string };
const fail = (message: string): Result => ({ ok: false, message });
const done = (message: string): Result => {
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message };
};

const num = (v: unknown, fallback = 0) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : fallback;
};
const str = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);

function errMessage(err: unknown, fallback: string): string {
  const info = logServerError("rented-mill/hr", err);
  const msg = err && typeof err === "object" ? (err as { message?: unknown }).message : undefined;
  if (info.code === "P2002") return "একই তথ্য আগে থেকেই আছে বা নম্বর সংঘর্ষ হয়েছে, আবার চেষ্টা করুন।";
  if (info.code === "P2021" || info.code === "P2022") return "ডাটাবেস আপডেট হয়নি (হাজিরা ও বেতনের টেবিল নেই)। মাইগ্রেশন চালান।";
  if (typeof msg === "string" && msg && !info.code && !msg.includes("Prisma")) return msg;
  return `${fallback} (${[info.code, info.name].filter(Boolean).join(" / ")})`;
}

const nextNo = (existing: string[], prefix: string, offset = 0) => {
  let max = 0;
  for (const c of existing) {
    if (!c.startsWith(prefix)) continue;
    const n = parseInt(c.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1 + offset).padStart(4, "0")}`;
};

const createdBy = (a: Awaited<ReturnType<typeof hrAccess>>) => a.ctx.user.name || (a.role === "SUPER_ADMIN" ? "অ্যাডমিন" : "হিসাবরক্ষক");

// ───────────────────────────── কর্মী ও লেবার ─────────────────────────────

export async function saveEmployeeAction(input: {
  id?: string;
  name: string;
  phone?: string;
  designation?: string;
  kind: string;
  payCycle: string;
  wageRate: number | string;
  otRate?: number | string;
  joinDate?: string;
  notes?: string;
  isActive?: boolean;
}): Promise<Result> {
  try {
    const a = await hrAccess();
    if (!a.canAttendance) return fail("কর্মী/লেবার যোগ বা সম্পাদনার অনুমতি নেই।");
    const name = str(input.name, 120);
    if (!name) return fail("নাম লিখুন।");
    const kind = input.kind === "LABOR" ? "LABOR" : "STAFF";
    // daily labor is paid per day; a staff member can be weekly, monthly or daily
    const payCycle: PayCycle = isCycle(input.payCycle) ? input.payCycle : kind === "LABOR" ? "DAILY" : "MONTHLY";
    const wageRate = round2(num(input.wageRate));
    if (wageRate < 0) return fail("বেতন/মজুরির হার ঋণাত্মক হতে পারে না।");
    const data = {
      name,
      phone: str(input.phone, 30) || null,
      designation: str(input.designation, 80) || null,
      kind,
      payCycle,
      wageRate,
      otRate: round2(Math.max(0, num(input.otRate))),
      joinDate: isDay(input.joinDate) ? dayNoon(input.joinDate) : new Date(),
      notes: str(input.notes, 300) || null,
      ...(input.isActive === undefined ? {} : { isActive: !!input.isActive }),
    };
    if (input.id) {
      await prisma.rentedMillEmployee.update({ where: { id: input.id }, data });
      return done(`${name}-এর তথ্য হালনাগাদ হয়েছে।`);
    }
    await prisma.rentedMillEmployee.create({ data });
    return done(`${name} যুক্ত হয়েছে।`);
  } catch (err) {
    return fail(errMessage(err, "সংরক্ষণ করা যায়নি।"));
  }
}

export async function setEmployeeActiveAction(id: string, isActive: boolean): Promise<Result> {
  try {
    const a = await hrAccess();
    if (!a.canAttendance) return fail("অনুমতি নেই।");
    await prisma.rentedMillEmployee.update({ where: { id }, data: { isActive } });
    return done(isActive ? "চালু করা হয়েছে।" : "নিষ্ক্রিয় করা হয়েছে (পুরনো হিসাব থাকবে)।");
  } catch (err) {
    return fail(errMessage(err, "পরিবর্তন করা যায়নি।"));
  }
}

// ───────────────────────────── হাজিরা খাতা ─────────────────────────────

export interface AttendanceInput {
  employeeId: string;
  status: string;
  otHours?: number | string;
  workNote?: string;
}

export async function saveAttendanceAction(day: string, rows: AttendanceInput[]): Promise<Result> {
  try {
    const a = await hrAccess();
    if (!a.canAttendance) return fail("হাজিরা এন্ট্রির অনুমতি নেই।");
    if (!isDay(day)) return fail("তারিখ সঠিক নয়।");
    if (!Array.isArray(rows) || rows.length === 0) return fail("কোনো কর্মী নেই।");
    const when = dayNoon(day);
    const employees = await prisma.rentedMillEmployee.findMany({ where: { id: { in: rows.map((r) => r.employeeId) } } });
    const byId = new Map(employees.map((e) => [e.id, e]));
    const existing = await prisma.rentedMillAttendance.findMany({
      where: { employeeId: { in: employees.map((e) => e.id) }, date: when },
    });
    const locked = new Set(existing.filter((x) => x.payrollId).map((x) => x.employeeId));
    let saved = 0;
    let skipped = 0;
    await prisma.$transaction(async (tx) => {
      for (const r of rows) {
        const emp = byId.get(r.employeeId);
        if (!emp) continue;
        if (locked.has(emp.id)) {
          skipped++;
          continue;
        }
        const status: AttStatus = isStatus(r.status) ? r.status : "ABSENT";
        const otHours = round2(Math.max(0, Math.min(24, num(r.otHours))));
        const data = {
          status,
          otHours,
          workNote: str(r.workNote, 200) || null,
          dayWage: emp.payCycle === "DAILY" ? dailyWage(emp.wageRate, emp.otRate, status, otHours) : 0,
        };
        await tx.rentedMillAttendance.upsert({
          where: { employeeId_date: { employeeId: emp.id, date: when } },
          update: data,
          create: { employeeId: emp.id, date: when, ...data },
        });
        saved++;
      }
    });
    return done(`${saved} জনের হাজিরা সংরক্ষিত হয়েছে${skipped ? ` (${skipped} জনের মজুরি পরিশোধিত, তাই অপরিবর্তিত)` : ""}।`);
  } catch (err) {
    return fail(errMessage(err, "হাজিরা সংরক্ষণ করা যায়নি।"));
  }
}

/** দ্রুত লেবার এন্ট্রি: a new (or same-named) daily labor + that day's attendance in one go. */
export async function quickLaborAction(input: {
  day: string;
  name: string;
  wageRate: number | string;
  otRate?: number | string;
  status?: string;
  otHours?: number | string;
  workNote?: string;
}): Promise<Result> {
  try {
    const a = await hrAccess();
    if (!a.canAttendance) return fail("অনুমতি নেই।");
    if (!isDay(input.day)) return fail("তারিখ সঠিক নয়।");
    const name = str(input.name, 120);
    const rate = round2(num(input.wageRate));
    if (!name) return fail("লেবারের নাম লিখুন।");
    if (rate <= 0) return fail("দৈনিক মজুরির হার দিন।");
    let emp = await prisma.rentedMillEmployee.findFirst({ where: { name, kind: "LABOR", payCycle: "DAILY" } });
    if (!emp) {
      emp = await prisma.rentedMillEmployee.create({
        data: { name, kind: "LABOR", payCycle: "DAILY", wageRate: rate, otRate: round2(Math.max(0, num(input.otRate))), designation: "দৈনিক লেবার" },
      });
    } else if (!emp.isActive) {
      await prisma.rentedMillEmployee.update({ where: { id: emp.id }, data: { isActive: true } });
    }
    return saveAttendanceAction(input.day, [
      { employeeId: emp.id, status: input.status || "PRESENT", otHours: input.otHours, workNote: input.workNote },
    ]);
  } catch (err) {
    return fail(errMessage(err, "লেবার এন্ট্রি করা যায়নি।"));
  }
}

// ───────────────────────────── অগ্রিম / দাদন ─────────────────────────────

export async function giveAdvanceAction(input: { employeeId: string; date?: string; amount: number | string; notes?: string }): Promise<Result> {
  try {
    const a = await hrAccess();
    if (!a.canPay) return fail("অগ্রিম দেওয়ার অনুমতি নেই।");
    const amount = round2(num(input.amount));
    if (amount <= 0) return fail("অগ্রিমের পরিমাণ ০-এর বেশি হতে হবে।");
    const emp = await prisma.rentedMillEmployee.findUnique({ where: { id: input.employeeId } });
    if (!emp) return fail("কর্মী পাওয়া যায়নি।");
    const date = isDay(input.date) ? dayNoon(input.date) : new Date();
    const status = a.canApprove ? "APPROVED" : "PENDING";
    const by = createdBy(a);
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const codes = (await prisma.rentedMillExpense.findMany({ select: { expenseNo: true } })).map((r) => r.expenseNo);
        const expenseNo = nextNo(codes, "RME-", attempt);
        await prisma.$transaction(async (tx) => {
          const exp = await tx.rentedMillExpense.create({
            data: {
              expenseNo,
              category: "কর্মচারী অগ্রিম / দাদন",
              date,
              amount,
              description: `অগ্রিম/দাদন — ${emp.name}${input.notes ? ` (${str(input.notes, 100)})` : ""}`,
              paidTo: emp.name,
              status,
              createdByName: by,
              createdByUserId: a.ctx.user.id,
            },
          });
          await tx.rentedMillAdvance.create({
            data: { employeeId: emp.id, date, amount, notes: str(input.notes, 200) || null, status, expenseId: exp.id, createdByName: by, createdByUserId: a.ctx.user.id },
          });
        });
        return done(`${emp.name}-কে ৳${amount} অগ্রিম দেওয়া হয়েছে${status === "PENDING" ? " (মালিকের অনুমোদনের অপেক্ষায়)" : ""}।`);
      } catch (e) {
        if ((e as { code?: string })?.code === "P2002" && attempt < 3) continue;
        throw e;
      }
    }
    return fail("খরচ নম্বর তৈরি করা যায়নি।");
  } catch (err) {
    return fail(errMessage(err, "অগ্রিম দেওয়া যায়নি।"));
  }
}

// ───────────────────────────── বেতন / মজুরি পরিশোধ ─────────────────────────────

export interface PayInput {
  employeeId: string;
  cycle: string;
  from: string;
  to: string;
  /** how much of the open advance to take out of this wage; defaults to as much as possible */
  advanceDeduct?: number | string | null;
  paidDate?: string;
  notes?: string;
}

/** Pays one employee for one period: wage = their unpaid attendance in it, minus advance recovery → one expense. */
async function payOne(a: Awaited<ReturnType<typeof hrAccess>>, input: PayInput): Promise<Result> {
  if (!isCycle(input.cycle)) return fail("পে-সাইকেল সঠিক নয়।");
  if (!isDay(input.from) || !isDay(input.to)) return fail("তারিখ সঠিক নয়।");
  const cycle = input.cycle;
  const emp = await prisma.rentedMillEmployee.findUnique({ where: { id: input.employeeId } });
  if (!emp) return fail("কর্মী পাওয়া যায়নি।");
  if (emp.payCycle !== cycle) return fail(`${emp.name}-এর পে-সাইকেল আলাদা।`);
  const { start, end } = dayBounds({ from: input.from, to: input.to });
  const periodDays = Math.round((Date.parse(`${input.to}T00:00:00Z`) - Date.parse(`${input.from}T00:00:00Z`)) / 86_400_000) + 1;

  const unpaid = await prisma.rentedMillAttendance.findMany({
    where: { employeeId: emp.id, date: { gte: start, lte: end }, payrollId: null },
  });
  if (unpaid.length === 0) return fail(`${emp.name}: এই সময়ে পরিশোধযোগ্য হাজিরা নেই।`);
  const g = computeGross(cycle, emp.wageRate, emp.otRate, periodDays, unpaid.map((r) => ({ status: isStatus(r.status) ? r.status : "ABSENT", otHours: r.otHours, dayWage: r.dayWage })));
  if (g.gross <= 0) return fail(`${emp.name}: মোট মজুরি ০ — পরিশোধের কিছু নেই।`);

  const adv = (await outstandingAdvances([emp.id])).get(emp.id);
  const wanted = input.advanceDeduct === undefined || input.advanceDeduct === null || input.advanceDeduct === "" ? Number.POSITIVE_INFINITY : Math.max(0, num(input.advanceDeduct));
  const deduct = Math.min(wanted, maxAdvanceDeduction(g.gross, adv?.total ?? 0));
  const { allocation } = allocateAdvance(adv?.items ?? [], deduct);
  const deducted = round2(allocation.reduce((s, x) => s + x.amount, 0));
  const net = round2(g.gross - deducted);
  const status = a.canApprove ? "APPROVED" : "PENDING";
  const by = createdBy(a);
  const paidDate = isDay(input.paidDate) ? dayNoon(input.paidDate) : new Date();

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const [codes, pcodes] = await Promise.all([
        prisma.rentedMillExpense.findMany({ select: { expenseNo: true } }),
        prisma.rentedMillPayroll.findMany({ select: { payrollNo: true } }),
      ]);
      const expenseNo = nextNo(codes.map((c) => c.expenseNo), "RME-", attempt);
      const payrollNo = nextNo(pcodes.map((c) => c.payrollNo), "PAY-", attempt);
      await prisma.$transaction(async (tx) => {
        let expenseId: string | null = null;
        if (net > 0) {
          const exp = await tx.rentedMillExpense.create({
            data: {
              expenseNo,
              category: emp.kind === "LABOR" ? "লেবার খরচ" : "কর্মচারীর বেতন",
              date: paidDate,
              amount: net,
              description: `${emp.kind === "LABOR" ? "মজুরি" : "বেতন"} (${input.from === input.to ? input.from : `${input.from} থেকে ${input.to}`}) — ${emp.name}${deducted > 0 ? `, অগ্রিম কর্তন ৳${deducted}` : ""}`,
              paidTo: emp.name,
              status,
              createdByName: by,
              createdByUserId: a.ctx.user.id,
            },
          });
          expenseId = exp.id;
        }
        const payroll = await tx.rentedMillPayroll.create({
          data: {
            payrollNo,
            employeeId: emp.id,
            cycle,
            periodFrom: dayNoon(input.from),
            periodTo: dayNoon(input.to),
            paidDays: g.paidDays,
            otHours: g.otHours,
            grossAmount: g.gross,
            advanceDeducted: deducted,
            netAmount: net,
            paidDate,
            status,
            expenseId,
            advanceAlloc: allocation.length ? JSON.stringify(allocation) : null,
            notes: str(input.notes, 300) || null,
            createdByName: by,
            createdByUserId: a.ctx.user.id,
          },
        });
        await tx.rentedMillAttendance.updateMany({ where: { id: { in: unpaid.map((r) => r.id) } }, data: { payrollId: payroll.id } });
        for (const x of allocation) {
          await tx.rentedMillAdvance.update({ where: { id: x.id }, data: { recovered: { increment: x.amount } } });
        }
      });
      return { ok: true, message: `${emp.name}: মোট ৳${g.gross}${deducted ? `, অগ্রিম কর্তন ৳${deducted}` : ""}, নিট পরিশোধ ৳${net}${status === "PENDING" ? " (অনুমোদনের অপেক্ষায়)" : ""} (${payrollNo})।` };
    } catch (e) {
      if ((e as { code?: string })?.code === "P2002" && attempt < 3) continue;
      throw e;
    }
  }
  return fail("নম্বর তৈরি করা যায়নি, আবার চেষ্টা করুন।");
}

export async function payPayrollAction(input: PayInput): Promise<Result> {
  try {
    const a = await hrAccess();
    if (!a.canPay) return fail("বেতন/মজুরি পরিশোধের অনুমতি নেই।");
    const res = await payOne(a, input);
    return res.ok ? done(res.message) : res;
  } catch (err) {
    return fail(errMessage(err, "পরিশোধ করা যায়নি।"));
  }
}

/** দৈনিক লেবার: pay several people for the same day (or range) in one click. */
export async function payManyAction(items: PayInput[]): Promise<Result> {
  try {
    const a = await hrAccess();
    if (!a.canPay) return fail("বেতন/মজুরি পরিশোধের অনুমতি নেই।");
    if (!Array.isArray(items) || items.length === 0) return fail("কাউকে বাছাই করা হয়নি।");
    const lines: string[] = [];
    let ok = 0;
    for (const it of items.slice(0, 200)) {
      const r = await payOne(a, it);
      if (r.ok) ok++;
      lines.push(r.message);
    }
    revalidatePath("/rented-mill", "layout");
    return ok === items.length ? { ok: true, message: `${ok} জনের পরিশোধ সম্পন্ন।` } : { ok: ok > 0, message: `${ok}/${items.length} সম্পন্ন — ${lines.filter((l) => !l.includes("নিট পরিশোধ")).join(" | ")}` };
  } catch (err) {
    return fail(errMessage(err, "পরিশোধ করা যায়নি।"));
  }
}

export async function approvePayrollAction(payrollId: string): Promise<Result> {
  try {
    const a = await hrAccess();
    if (!a.canApprove) return fail("শুধু মালিক/সুপার অ্যাডমিন অনুমোদন করতে পারেন।");
    const p = await prisma.rentedMillPayroll.findUnique({ where: { id: payrollId } });
    if (!p) return fail("রেকর্ড পাওয়া যায়নি।");
    await prisma.$transaction(async (tx) => {
      await tx.rentedMillPayroll.update({ where: { id: p.id }, data: { status: "APPROVED" } });
      if (p.expenseId) await tx.rentedMillExpense.update({ where: { id: p.expenseId }, data: { status: "APPROVED" } });
    });
    return done(`${p.payrollNo} অনুমোদিত হয়েছে।`);
  } catch (err) {
    return fail(errMessage(err, "অনুমোদন করা যায়নি।"));
  }
}

/** Cancels a payment: the expense goes, the days are payable again and the advance recovery is given back. */
export async function cancelPayrollAction(payrollId: string): Promise<Result> {
  try {
    const a = await hrAccess();
    if (!a.canApprove) return fail("শুধু মালিক/সুপার অ্যাডমিন বাতিল করতে পারেন।");
    const p = await prisma.rentedMillPayroll.findUnique({ where: { id: payrollId } });
    if (!p) return fail("রেকর্ড পাওয়া যায়নি।");
    const exp = p.expenseId ? await prisma.rentedMillExpense.findUnique({ where: { id: p.expenseId } }) : null;
    if (exp?.isSettled) return fail("এই খরচ লাভ-ক্ষতি নিষ্পত্তিতে ঢুকে গেছে। আগে নিষ্পত্তি বাতিল করুন।");
    let alloc: { id: string; amount: number }[] = [];
    try {
      alloc = p.advanceAlloc ? JSON.parse(p.advanceAlloc) : [];
    } catch {
      alloc = [];
    }
    await prisma.$transaction(async (tx) => {
      await tx.rentedMillAttendance.updateMany({ where: { payrollId: p.id }, data: { payrollId: null } });
      for (const x of alloc) {
        await tx.rentedMillAdvance.updateMany({ where: { id: x.id }, data: { recovered: { decrement: x.amount } } });
      }
      if (p.expenseId) await tx.rentedMillExpense.deleteMany({ where: { id: p.expenseId } });
      await tx.rentedMillPayroll.delete({ where: { id: p.id } });
    });
    return done(`${p.payrollNo} বাতিল হয়েছে।`);
  } catch (err) {
    return fail(errMessage(err, "বাতিল করা যায়নি।"));
  }
}

export interface ExpenseHrLookup {
  canPay: boolean;
  employees: { id: string; name: string; kind: string; payCycle: string; wageRate: number; advance: number }[];
}

/** employees + their open advance, for the dashboard "মিল ভাড়া ও খরচ এন্ট্রি" form (salary / labor kinds). */
export async function expenseHrLookupAction(): Promise<ExpenseHrLookup> {
  try {
    const a = await hrAccess();
    if (!a.canPay) return { canPay: false, employees: [] };
    const emps = await prisma.rentedMillEmployee.findMany({ where: { isActive: true }, orderBy: [{ kind: "asc" }, { name: "asc" }] });
    const adv = await outstandingAdvances(emps.map((e) => e.id));
    return {
      canPay: true,
      employees: emps.map((e) => ({ id: e.id, name: e.name, kind: e.kind, payCycle: e.payCycle, wageRate: e.wageRate, advance: adv.get(e.id)?.total ?? 0 })),
    };
  } catch {
    return { canPay: false, employees: [] };
  }
}

/** what the attendance of one person is worth in a period (unpaid days only) and how much advance is open. */
export async function wagePreviewAction(employeeId: string, cycle: string, from: string, to: string) {
  try {
    const a = await hrAccess();
    if (!a.canPay || !isDay(from) || !isDay(to)) return null;
    const rows = await payrollSheet(cycle as PayCycle, from, to);
    return rows.find((r) => r.employeeId === employeeId) ?? null;
  } catch {
    return null;
  }
}
