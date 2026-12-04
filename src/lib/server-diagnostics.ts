/**
 * Server-side error diagnostics for the rented-mill module.
 *
 * In production Next.js hides the message of any error thrown while rendering a Server Component or
 * running a Server Action ("An error occurred in the Server Components render ..."). These helpers
 * log the real cause (name, Prisma code, failing table/column, stack) to the server console
 * (cPanel > Setup Node.js App > stderr.log) and return a SHORT, secret-free summary that is safe to
 * show to an administrator in the UI.
 */

export interface ServerErrorInfo {
  name: string;
  /** Prisma error code such as P2002 / P2021 / P2022 / P2025, when available. */
  code?: string;
  /** Failing table or column for schema mismatches, when Prisma reports it. */
  target?: string;
  /** Short human hint (Bengali), never contains SQL, credentials or row data. */
  hint: string;
}

const SCHEMA_HINT =
  "ডাটাবেসে প্রয়োজনীয় টেবিল/কলাম নেই। অ্যাডমিন: docs/sql/rented-mill-ensure.mysql.sql চালিয়ে অ্যাপ রিস্টার্ট করুন।";

export function describeServerError(err: unknown): ServerErrorInfo {
  const o = (err && typeof err === "object" ? err : {}) as {
    name?: unknown;
    code?: unknown;
    meta?: { table?: unknown; column?: unknown; modelName?: unknown };
    message?: unknown;
  };
  const name = typeof o.name === "string" ? o.name : "Error";
  const code = typeof o.code === "string" ? o.code : undefined;
  const target =
    o.meta?.column != null
      ? String(o.meta.column)
      : o.meta?.table != null
        ? String(o.meta.table)
        : o.meta?.modelName != null
          ? String(o.meta.modelName)
          : undefined;

  let hint = "অপ্রত্যাশিত সার্ভার ত্রুটি। সার্ভার লগ (stderr.log) দেখুন।";
  if (code === "P2021" || code === "P2022") hint = SCHEMA_HINT;
  else if (code === "P2002") hint = "ডুপ্লিকেট মান (unique constraint)। আবার চেষ্টা করুন।";
  else if (code === "P2025") hint = "সংশ্লিষ্ট রেকর্ড পাওয়া যায়নি।";
  else if (code === "P1001" || code === "P1002" || code === "P1017") hint = "ডাটাবেস সংযোগ পাওয়া যায়নি। DATABASE_URL ও MySQL সার্ভার যাচাই করুন।";
  else if (name === "RangeError" && typeof o.message === "string" && o.message.includes("date")) hint = "একটি তারিখের মান অবৈধ (Invalid Date)।";
  else if (typeof o.message === "string" && /serializ/i.test(o.message)) hint = "ডেটা ক্লায়েন্টে পাঠানো যাচ্ছে না (serialization)।";

  return { name, code, target, hint };
}

/** Logs the full error server-side and returns the safe summary. Never throws. */
export function logServerError(scope: string, err: unknown): ServerErrorInfo {
  const info = describeServerError(err);
  try {
    const e = err as { message?: unknown; stack?: unknown; meta?: unknown; digest?: unknown };
    console.error(
      `[${scope}] ${info.name}${info.code ? ` ${info.code}` : ""}${info.target ? ` (${info.target})` : ""}`,
      JSON.stringify({
        message: typeof e?.message === "string" ? e.message.slice(0, 2000) : String(err).slice(0, 2000),
        meta: e?.meta ?? null,
        digest: e?.digest ?? null,
      }),
      "\n",
      typeof e?.stack === "string" ? e.stack : ""
    );
  } catch {
    /* logging must never break the request */
  }
  return info;
}

export function formatServerErrorInfo(info: ServerErrorInfo): string {
  const parts = [info.code, info.name !== "Error" ? info.name : null, info.target].filter(Boolean);
  return parts.length ? `${info.hint} (কারিগরি কোড: ${parts.join(" / ")})` : info.hint;
}
