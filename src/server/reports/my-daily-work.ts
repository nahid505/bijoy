import "server-only";
import { prisma } from "@/lib/db";
import { summarize, WORK_KINDS, WORK_MODULES, workKind, workModule, type WorkKind, type WorkModule } from "@/lib/my-daily-work";
import { dhakaRangeFilter, parseDayRange } from "@/lib/rented-mill-range";
import type { AppContext } from "../auth";

const MAX_ROWS = 2000;

const ENTITY_LABELS: Record<string, string> = {
  "RentedMill:EXPENSE": "মিল খরচ",
  "RentedMill:PADDY_RECEIPT": "ধান প্রাপ্তি",
  "RentedMill:PAYMENT": "টাকা গ্রহণ",
  "RentedMill:MILLING_BILL": "ছাটাই বিল",
  "RentedMill:BYPRODUCT_SALE": "ভুষি/কুঁড়া বিক্রয়",
  "RentedMill:DRYER_MILLING": "ডায়ার / ছাটাই",
  "RentedMill:FUND_TRANSACTION": "তহবিল লেনদেন",
  "RentedMill:BANK_ACCOUNT": "মিলের ব্যাংক হিসাব",
  "RentedMill:PARTY": "মিল পার্টি",
  "RentedMill:SETTLEMENT": "লাভ-ক্ষতি নিষ্পত্তি",
  PosSale: "পস বিক্রয়",
  PosReturn: "পস ফেরত",
  PosPurchase: "পস ক্রয়",
  PosCashEntry: "পস ক্যাশ",
  PosProduct: "পস পণ্য",
  CompanyDepotExpense: "ডিপো ব্যয়",
  CompanyDepotCommission: "ডিপো কমিশন",
  SalaryPayment: "বেতন পরিশোধ",
  EmployeeAdvance: "অগ্রিম/ঋণ",
  Account: "হিসাব",
  Customer: "কাস্টমার",
  Supplier: "সরবরাহকারী",
  Product: "পণ্য",
  StockTransfer: "স্টক ট্রান্সফার",
  CompanyVehicle: "গাড়ি",
};

const VOUCHER_LABELS: Record<string, string> = {
  SALES: "বিক্রয়", PURCHASE: "ক্রয়", SALES_RETURN: "বিক্রয় ফেরত", PURCHASE_RETURN: "ক্রয় ফেরত",
  RECEIPT: "রিসিভ", PAYMENT: "পেমেন্ট", JOURNAL: "জার্নাল", STOCK_JOURNAL: "স্টক জার্নাল",
};

const MILL_PAGES: Record<string, string> = {
  PAYMENT: "/rented-mill/party-ledger",
  PARTY: "/rented-mill/party-ledger",
  MILLING_BILL: "/rented-mill/milling-bills",
  BYPRODUCT_SALE: "/rented-mill/byproduct-sales",
  PADDY_RECEIPT: "/rented-mill/reports/paddy-receipt",
  DRYER_MILLING: "/rented-mill/reports/dryer-milling",
  FUND_TRANSACTION: "/rented-mill/bank-and-partners",
  BANK_ACCOUNT: "/rented-mill/bank-and-partners",
  SETTLEMENT: "/rented-mill/profit-settlement",
};

export interface WorkRow {
  id: string;
  createdAt: Date;
  actorUserId: string;
  actorName: string;
  entityType: string;
  entityId: string | null;
  voucherNo: string | null;
  kind: WorkKind;
  module: WorkModule;
  label: string;
  amount: number | null;
  href: string | null;
}

/** Only a Super Admin or the business owner may look at another user's day. */
export const canSeeOthers = (ctx: AppContext) => ctx.user.isSuperAdmin || ctx.isOwner;

export type WorkParams = { fromDate?: string; toDate?: string; action?: string; module?: string; userId?: string };

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const numberOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const objectOf = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export async function myDailyWork(ctx: AppContext, params: WorkParams) {
  const businessId = ctx.business.id;
  const range = parseDayRange({ from: params.fromDate, to: params.toDate });
  const admin = canSeeOthers(ctx);
  const userId = admin && params.userId ? params.userId : ctx.user.id;
  const action = params.action && params.action in WORK_KINDS ? (params.action as WorkKind) : "";
  const moduleKey = params.module && params.module in WORK_MODULES ? (params.module as WorkModule) : "";

  const [logs, members] = await Promise.all([
    prisma.auditLog.findMany({
      where: { businessId, userId, action: { in: ["CREATE", "UPDATE", "DELETE"] }, entity: { not: "Auth" }, createdAt: dhakaRangeFilter(range) },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS + 1,
      include: { user: { select: { name: true } } },
    }),
    admin
      ? prisma.membership.findMany({ where: { businessId }, select: { user: { select: { id: true, name: true } } } })
      : Promise.resolve([]),
  ]);
  const truncated = logs.length > MAX_ROWS;
  if (truncated) logs.length = MAX_ROWS;

  const voucherIds = [...new Set(logs.filter((l) => l.entity === "Voucher" && l.entityId).map((l) => l.entityId!))];
  const vouchers = voucherIds.length
    ? await prisma.voucher.findMany({
        where: { businessId, id: { in: voucherIds } },
        select: { id: true, voucherNo: true, type: true, amount: true, entries: { select: { account: { select: { nature: true } } } } },
      })
    : [];
  const byId = new Map(vouchers.map((v) => [v.id, v]));

  const all: WorkRow[] = logs.map((l) => {
    const d = objectOf(l.details);
    const v = l.entity === "Voucher" && l.entityId ? byId.get(l.entityId) : undefined;
    const type = v?.type ?? str(d.type) ?? str(objectOf(d.before).type);
    const isExpense = Boolean(d.depotExpense) || (type === "PAYMENT" && Boolean(v?.entries.some((e) => e.account.nature === "EXPENSE")));
    const kind = workKind(l.action, str(d.action));
    const bulk = Array.isArray(d.voucherNos) ? d.voucherNos.filter((x): x is string => typeof x === "string") : [];
    const voucherNo =
      str(d.voucherNo) ?? v?.voucherNo ?? str(d.billNo) ?? str(d.returnNo) ?? str(d.purchaseNo) ?? str(d.shiftNo) ?? str(d.productionNo) ?? str(d.orderNo) ?? str(d.name) ??
      (bulk.length ? `${bulk.slice(0, 3).join(", ")}${bulk.length > 3 ? ` +${bulk.length - 3}` : ""}` : null);
    const amount = numberOf(d.amount) ?? numberOf(d.total) ?? numberOf(d.supplierPayment) ?? numberOf(d.expense) ?? (v ? Number(v.amount) : null);

    let href: string | null = null;
    if (v) href = `/vouchers/v/${v.id}`;
    else if (l.entity.startsWith("RentedMill:")) {
      const t = l.entity.slice("RentedMill:".length);
      href = t === "EXPENSE" ? `/rented-mill/expenses${voucherNo && kind !== "delete" ? `?q=${encodeURIComponent(voucherNo)}` : ""}` : MILL_PAGES[t] ?? null;
    } else if (l.entity.startsWith("CompanyDepot")) href = "/company-depot";

    return {
      id: l.id,
      createdAt: l.createdAt,
      actorUserId: userId,
      actorName: str(d.actorName) ?? l.user?.name ?? "—",
      entityType: l.entity,
      entityId: l.entityId,
      voucherNo,
      kind,
      module: workModule(l.entity, type, isExpense),
      label: l.entity === "Voucher" ? (isExpense ? "খরচ" : (type && VOUCHER_LABELS[type]) || "ভাউচার") : ENTITY_LABELS[l.entity] ?? l.entity,
      amount,
      href,
    };
  });

  const rows = all.filter((r) => (!action || r.kind === action) && (!moduleKey || r.module === moduleKey));
  const users = new Map([[ctx.user.id, ctx.user.name], ...members.map((m) => [m.user.id, m.user.name] as const)]);
  return {
    range,
    userId,
    userName: users.get(userId) ?? all[0]?.actorName ?? "—",
    action,
    module: moduleKey,
    rows,
    summary: summarize(rows),
    truncated,
    users: admin ? [...users].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "bn")) : [],
    canSeeOthers: admin,
  };
}

const dhakaTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
export const workTime = (d: Date) => dhakaTime.format(d);
