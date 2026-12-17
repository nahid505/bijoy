// Live South-Asian comma grouping for money fields: "100000.5" is shown as "1,00,000.5".
// The stored / submitted value stays a plain number string.

const BN = "০১২৩৪৫৬৭৮৯";

/** What the user typed → plain number text: ASCII digits and at most one ".". */
export function rawMoney(text: string): string {
  const ascii = text.replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).replace(/[^\d.]/g, "");
  const dot = ascii.indexOf(".");
  return dot < 0 ? ascii : ascii.slice(0, dot + 1) + ascii.slice(dot + 1).replace(/\./g, "");
}

/** Plain number text → grouped text (last three digits, then pairs). A leading "-" is kept. */
export function groupMoney(value: string): string {
  const sign = value.startsWith("-") ? "-" : "";
  const [int, ...rest] = value.slice(sign.length).split(".");
  const head = int.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",");
  const grouped = head ? `${head},${int.slice(-3)}` : int;
  return sign + grouped + (rest.length ? `.${rest.join("")}` : "");
}

/** Cursor position in the grouped text that has `count` digits / dots before it. */
export function caretAfter(grouped: string, count: number): number {
  let i = 0;
  for (let seen = 0; i < grouped.length && seen < count; i++) if (grouped[i] !== ",") seen++;
  return i;
}
