// Classification of audit-log entries for "আমার সারাদিনের কাজ" (no server imports: tested on its own).

export const WORK_KINDS = { create: "তৈরি", edit: "সম্পাদনা", delete: "মুছে ফেলা", approve: "অনুমোদন" } as const;
export type WorkKind = keyof typeof WORK_KINDS;

export const WORK_MODULES = {
  sales: "বিক্রয়",
  purchase: "ক্রয়",
  cash: "রিসিভ / পেমেন্ট",
  expense: "খরচ",
  paddy: "ধান প্রাপ্তি",
  mill: "ভাড়া অটো মিল",
  other: "অন্যান্য",
} as const;
export type WorkModule = keyof typeof WORK_MODULES;

export function workKind(action: string, detailAction?: string | null): WorkKind {
  if (action === "DELETE") return "delete";
  if (action === "CREATE") return "create";
  return detailAction === "VERIFY" || detailAction === "BULK_VERIFY" || detailAction === "APPROVE" ? "approve" : "edit";
}

const ENTITY_MODULES: Record<string, WorkModule> = {
  "RentedMill:EXPENSE": "expense",
  "RentedMill:PADDY_RECEIPT": "paddy",
  "RentedMill:PAYMENT": "cash",
  "RentedMill:MILLING_BILL": "sales",
  "RentedMill:BYPRODUCT_SALE": "sales",
  PosSale: "sales",
  PosReturn: "sales",
  PosPurchase: "purchase",
  PosCashEntry: "cash",
  SalaryPayment: "cash",
  EmployeeAdvance: "cash",
  CompanyDepotExpense: "expense",
  CompanyDepotCommission: "cash",
};

/** `voucherType` / `isExpense` describe the voucher behind a "Voucher" entry. */
export function workModule(entity: string, voucherType?: string | null, isExpense?: boolean): WorkModule {
  if (entity === "Voucher") {
    if (isExpense) return "expense";
    if (voucherType === "SALES" || voucherType === "SALES_RETURN") return "sales";
    if (voucherType === "PURCHASE" || voucherType === "PURCHASE_RETURN") return "purchase";
    if (voucherType === "RECEIPT" || voucherType === "PAYMENT") return "cash";
    return "other";
  }
  return ENTITY_MODULES[entity] ?? (entity.startsWith("RentedMill:") ? "mill" : "other");
}

export interface WorkSummary {
  total: number;
  sales: number;
  purchases: number;
  cash: number;
  expensePaddy: number;
  /** money of the newly created entries only, so an edit or approval never counts twice */
  amount: number;
}

export function summarize(rows: readonly { kind: WorkKind; module: WorkModule; amount: number | null }[]): WorkSummary {
  const s: WorkSummary = { total: rows.length, sales: 0, purchases: 0, cash: 0, expensePaddy: 0, amount: 0 };
  for (const r of rows) {
    if (r.kind !== "create") continue;
    if (r.module === "sales") s.sales++;
    else if (r.module === "purchase") s.purchases++;
    else if (r.module === "cash") s.cash++;
    else if (r.module === "expense" || r.module === "paddy") s.expensePaddy++;
    s.amount += r.amount ?? 0;
  }
  s.amount = Math.round(s.amount * 100) / 100;
  return s;
}
