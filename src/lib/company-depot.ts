// ডিপো কমিশন ও ব্যয় হিসাব (module COMPANY_DEPOT, /company-depot) — shared constants and day helpers (server + client safe).
//
// Dates are calendar days. An entry's day is stored as 12:00 UTC of that day (the same calendar day in Bangladesh and in UTC,
// so it never slips to the neighbouring day whichever time zone the server or the browser runs in); a range filter covers
// 00:00 UTC of the first day up to 23:59:59.999 UTC of the last.

export const EXPENSE_CATEGORIES = [
  { key: "VEHICLE", label: "গাড়ির খরচ", icon: "🚚", hint: "তেল/ডিজেল, মবিল, টোল, মেরামত ইত্যাদি" },
  { key: "DRIVER", label: "ড্রাইভার খরচ", icon: "🧑‍✈️", hint: "বেতন, ট্রিপ ভাতা, খোরাকি ইত্যাদি" },
  { key: "LABOR", label: "লোড-আনলোড লেবার", icon: "💪", hint: "লোডিং ও আনলোডিং মজুরি" },
  { key: "OTHER", label: "অন্যান্য ডিপো ব্যয়", icon: "🧰", hint: "গোডাউন/অফিস খরচ, বিদ্যুৎ, চা-নাস্তা বা অন্যান্য খরচ" },
] as const;

export type ExpenseCategoryKey = (typeof EXPENSE_CATEGORIES)[number]["key"];

export const EXPENSE_CATEGORY_KEYS = EXPENSE_CATEGORIES.map((c) => c.key) as [ExpenseCategoryKey, ...ExpenseCategoryKey[]];

export const categoryLabel = (key: string): string => EXPENSE_CATEGORIES.find((c) => c.key === key)?.label ?? key;

/** most expense rows one "save" of the add form takes */
export const MAX_BULK_EXPENSES = 30;

export const PAYMENT_METHODS = [
  { key: "CASH", label: "ক্যাশ" },
  { key: "BANK", label: "ব্যাংক" },
] as const;

export type PaymentMethodKey = (typeof PAYMENT_METHODS)[number]["key"];

export const methodLabel = (key: string): string => PAYMENT_METHODS.find((m) => m.key === key)?.label ?? key;

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-12" → the instant an entry of that day is stored at (12:00 UTC); null for anything that is not a real date. */
export function entryDate(day: string): Date | null {
  if (!DAY_RE.test(day)) return null;
  const d = new Date(`${day}T12:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day ? null : d;
}

/** The stored instant back to "YYYY-MM-DD". */
export const entryDay = (d: Date | string): string => new Date(d).toISOString().slice(0, 10);

/** Prisma `date` filter of a from–to range (both days included). */
export function rangeFilter(from: string, to: string): { gte: Date; lte: Date } {
  return { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T23:59:59.999Z`) };
}

/** Net result of a period: "profit" when the commission is more than the expenses, "loss" when less. */
export function netResult(commission: number, expense: number): { net: number; kind: "profit" | "loss" | "even"; label: string } {
  const net = Math.round((commission - expense) * 100) / 100;
  return net > 0 ? { net, kind: "profit", label: "নিট লাভ" } : net < 0 ? { net, kind: "loss", label: "নিট ক্ষতি" } : { net, kind: "even", label: "লাভ-ক্ষতি নেই" };
}
