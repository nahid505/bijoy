// Date-range handling shared by every ভাড়া অটো মিল report page (server pages and the client toolbar).
// Dates travel as "YYYY-MM-DD" strings; all arithmetic is done on UTC midnights so a day never shifts.

const DAY_MS = 86_400_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isDay = (s: string | undefined | null): s is string => {
  if (!s || !DAY_RE.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};

const toMs = (s: string) => Date.parse(`${s}T00:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Today in Bangladesh time (the server runs in UTC, so toISOString() would show yesterday before 06:00). */
export function todayDhaka(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}

export function addDays(day: string, n: number): string {
  return toDay(toMs(day) + n * DAY_MS);
}

/** Number of days in the range, both ends included. */
export function rangeDays(from: string, to: string): number {
  return Math.round((toMs(to) - toMs(from)) / DAY_MS) + 1;
}

export interface DayRange {
  from: string;
  to: string;
  days: number;
  isSingle: boolean;
}

/**
 * Reads ?from=&to= (and the legacy single ?date=). A missing end falls back to the other end,
 * a reversed range is swapped, nothing at all means "today".
 */
export function parseDayRange(
  sp: { from?: string; to?: string; date?: string },
  fallback: { from: string; to: string } = { from: todayDhaka(), to: todayDhaka() },
): DayRange {
  let from = isDay(sp.from) ? sp.from : undefined;
  let to = isDay(sp.to) ? sp.to : undefined;
  if (!from && !to && isDay(sp.date)) from = to = sp.date;
  if (!from && !to) {
    from = fallback.from;
    to = fallback.to;
  } else if (!from) from = to;
  else if (!to) to = from;
  if (toMs(from!) > toMs(to!)) [from, to] = [to, from];
  const days = rangeDays(from!, to!);
  return { from: from!, to: to!, days, isSingle: days === 1 };
}

/** ← আগের দিন / পরের দিন →: one day for a single day, otherwise a window of the same length. */
export function shiftRange(r: { from: string; to: string }, dir: -1 | 1): { from: string; to: string } {
  const n = rangeDays(r.from, r.to);
  return dir < 0
    ? { from: addDays(r.from, -n), to: addDays(r.from, -1) }
    : { from: addDays(r.to, 1), to: addDays(r.to, n) };
}

/** Local-time bounds for Prisma, the same way the report pages always built them. */
export function dayBounds(r: { from: string; to: string }): { start: Date; end: Date } {
  const [fy, fm, fd] = r.from.split("-").map(Number);
  const [ty, tm, td] = r.to.split("-").map(Number);
  return { start: new Date(fy, fm - 1, fd, 0, 0, 0), end: new Date(ty, tm - 1, td, 23, 59, 59) };
}

export function monthRange(ref: string = todayDhaka(), monthsBack = 0): { from: string; to: string } {
  const [y, m] = ref.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 - monthsBack, 1));
  const last = new Date(Date.UTC(y, m - monthsBack, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

/** Optional ?from=&to= of a list filter: either end may be left open, a reversed pair is swapped. */
export function parseOpenRange(sp: { from?: string; to?: string }): { from: string; to: string } {
  let from = isDay(sp.from) ? sp.from : "";
  let to = isDay(sp.to) ? sp.to : "";
  if (from && to && from > to) [from, to] = [to, from];
  return { from, to };
}

/** Whole Bangladesh days as instants: from 00:00 of `from` up to (not including) 00:00 after `to`. */
export function dhakaRangeFilter(r: { from: string; to: string }): { gte?: Date; lt?: Date } {
  const midnight = (day: string) => new Date(`${day}T00:00:00+06:00`);
  return { ...(r.from ? { gte: midnight(r.from) } : {}), ...(r.to ? { lt: midnight(addDays(r.to, 1)) } : {}) };
}
