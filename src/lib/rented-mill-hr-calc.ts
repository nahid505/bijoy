// ভাড়া অটো মিল — হাজিরা ও বেতন/মজুরির হিসাব (pure functions; used by the server and the client sheets)

export type PayCycle = "DAILY" | "WEEKLY" | "MONTHLY";
export type EmployeeKind = "STAFF" | "LABOR";
export type AttStatus = "PRESENT" | "ABSENT" | "HALF" | "LEAVE";

export const ATT_STATUS_LABEL: Record<AttStatus, string> = {
  PRESENT: "উপস্থিত",
  ABSENT: "অনুপস্থিত",
  HALF: "অর্ধদিবস",
  LEAVE: "ছুটি",
};
export const ATT_STATUSES = Object.keys(ATT_STATUS_LABEL) as AttStatus[];

export const CYCLE_LABEL: Record<PayCycle, string> = {
  DAILY: "দৈনিক হাজিরা (লেবার)",
  WEEKLY: "৭ দিন (সাপ্তাহিক)",
  MONTHLY: "১ মাস (মাসিক)",
};
export const CYCLE_RATE_LABEL: Record<PayCycle, string> = {
  DAILY: "দৈনিক মজুরি (টাকা)",
  WEEKLY: "সাপ্তাহিক বেতন (টাকা)",
  MONTHLY: "মাসিক বেতন (টাকা)",
};
export const KIND_LABEL: Record<EmployeeKind, string> = { STAFF: "নিয়মিত কর্মী", LABOR: "দৈনিক লেবার" };

export const isStatus = (s: unknown): s is AttStatus => s === "PRESENT" || s === "ABSENT" || s === "HALF" || s === "LEAVE";
export const isCycle = (s: unknown): s is PayCycle => s === "DAILY" || s === "WEEKLY" || s === "MONTHLY";

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** How much of a day counts: present 1, half 0.5, absent 0; a leave day is paid for weekly/monthly staff, not for daily labor. */
export function dayFactor(status: AttStatus, cycle: PayCycle): number {
  if (status === "PRESENT") return 1;
  if (status === "HALF") return 0.5;
  if (status === "LEAVE") return cycle === "DAILY" ? 0 : 1;
  return 0;
}

/** Daily labor: the wage of one entered day (rate × day share + overtime), frozen on the attendance row. */
export function dailyWage(rate: number, otRate: number, status: AttStatus, otHours: number): number {
  return round2(rate * dayFactor(status, "DAILY") + Math.max(0, otHours) * otRate);
}

export interface AttRow {
  status: AttStatus;
  otHours: number;
  dayWage: number;
}

export interface GrossResult {
  paidDays: number;
  otHours: number;
  markedDays: number;
  base: number;
  otAmount: number;
  gross: number;
}

/** periodDays is the length of the selected period (7 for a week, the month's days for a month). */
export function computeGross(cycle: PayCycle, wageRate: number, otRate: number, periodDays: number, rows: AttRow[]): GrossResult {
  const otHours = rows.reduce((s, r) => s + Math.max(0, r.otHours || 0), 0);
  const paidDays = rows.reduce((s, r) => s + dayFactor(r.status, cycle), 0);
  if (cycle === "DAILY") {
    const gross = round2(rows.reduce((s, r) => s + (r.dayWage || 0), 0));
    const otAmount = round2(otHours * otRate);
    return { paidDays, otHours, markedDays: rows.length, base: round2(gross - otAmount), otAmount, gross };
  }
  const base = periodDays > 0 ? round2((wageRate * paidDays) / periodDays) : 0;
  const otAmount = round2(otHours * otRate);
  return { paidDays, otHours, markedDays: rows.length, base, otAmount, gross: round2(base + otAmount) };
}

/** Advance recovery: never more than the wage, never more than what is still owed. */
export function maxAdvanceDeduction(gross: number, outstanding: number): number {
  return round2(Math.max(0, Math.min(gross, outstanding)));
}

/** Oldest advance first. */
export function allocateAdvance(advances: { id: string; amount: number; recovered: number }[], deduct: number) {
  let left = round2(deduct);
  const out: { id: string; amount: number }[] = [];
  for (const a of advances) {
    if (left <= 0) break;
    const open = round2(a.amount - a.recovered);
    if (open <= 0) continue;
    const take = Math.min(open, left);
    out.push({ id: a.id, amount: round2(take) });
    left = round2(left - take);
  }
  return { allocation: out, unallocated: left };
}
