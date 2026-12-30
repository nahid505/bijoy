// A rate / price field must be typed: blank is never read as 0 — a free lot is entered as "0".

export const RATE_REQUIRED = "দর লিখুন (জিরো হলে 0 লিখুন)";
export const MON_RATE_REQUIRED = "প্রতি মণের দর লিখুন (জিরো হলে 0 লিখুন)";

/** number for a typed number / numeric string; NaN for blank, missing or anything else */
export function typedRate(v: unknown): number {
  if (typeof v === "number") return v;
  return typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
}

export function isValidRate(v: unknown): boolean {
  const n = typedRate(v);
  return Number.isFinite(n) && n >= 0;
}
