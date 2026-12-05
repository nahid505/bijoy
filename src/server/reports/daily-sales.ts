import "server-only";
import type { Prisma } from "@prisma/client";
import { voucherScopeWhere } from "../party-scope";
// ডেইলি বিক্রয় রিপোর্ট for one date: every line of the day's SALES vouchers (sales form and POS).
//
//   টাকা       = the line amount as posted (পরিমাণ × দর − line discount)
//   মোট পরিমাণ = per unit (কেজি and পিস are never added together)
//   সর্বমোট    = Σ line amounts; voucher-level discount / VAT and the collected / due split are shown below
// Sales returns are not sales and are left out.
import { prisma, num } from "@/lib/db";
import { round2, round3 } from "@/lib/calc";
import { dayOrToday, formatDate, formatMoney, formatQty, toBnDigits } from "@/lib/format";
import { godownLabel, godownMatches, godownName, resolveGodown, share } from "./godown";
import type { ReportDef, ReportRow } from "./types";

export interface SalesLine {
  voucherId: string;
  voucherNo: string;
  /** customer, or "নগদ বিক্রয়" */
  party: string;
  partyAddress?: string | null;
  product: string;
  unit: string;
  quantity: number;
  rate: number;
  discount: number;
  amount: number;
  bagCount?: number | null;
  bagSizeKg?: number | null;
  /** চালান note: reference, batch, narration */
  note: string;
  godown: string;
}

export interface InvoiceItem {
  godown: string;
  product: string;
  unit: string;
  quantity: number;
  rate: number;
  discount: number;
  amount: number;
  bagCount: number | null;
  bagSizeKg: number | null;
  note: string;
}

export interface InvoiceGroup {
  voucherId: string;
  voucherNo: string;
  party: string;
  partyAddress: string | null;
  reference: string | null;
  totalAmount: number;
  discount: number;
  vat: number;
  netAmount: number;
  paidAmount: number;
  dueAmount: number;
  totalBags: number;
  items: InvoiceItem[];
}

export interface GodownSalesRow {
  godown: string;
  lines: number;
  amount: number;
}

export interface DailySales {
  date: string;
  godownLabel: string;
  godownFiltered: boolean;
  /** line value per godown — for the combined view */
  byGodown: GodownSalesRow[];
  lines: SalesLine[];
  invoiceGroups: InvoiceGroup[];
  invoices: number;
  totalBags: number;
  quantityByUnit: { unit: string; quantity: number }[];
  total: number;
  discount: number;
  vat: number;
  net: number;
  collected: number;
  due: number;
}

const CASH = "নগদ বিক্রয়";

export function formatSalesQuantity(l: {
  quantity: number;
  unit: string;
  bagCount?: number | null;
  bagSizeKg?: number | null;
}): string {
  const bCount = l.bagCount && l.bagCount > 0 ? l.bagCount : null;
  const bSize = l.bagSizeKg && l.bagSizeKg > 0 ? l.bagSizeKg : null;
  if (bCount) {
    return `${toBnDigits(bCount)} বস্তা${bSize ? ` (${toBnDigits(bSize)} কেজি)` : ""}`;
  }
  return `${formatQty(l.quantity)} ${l.unit}`;
}

/** params.scope: voucherScopeWhere(ctx) (assigned-only roles). */
export async function dailySales(businessId: string, params: { date?: string; scope?: Prisma.VoucherWhereInput; warehouseId?: string }): Promise<DailySales> {
  const date = dayOrToday(params.date);
  const sel = await resolveGodown(businessId, params.warehouseId);
  const day = new Date(`${date}T00:00:00.000Z`);
  const next = new Date(day);
  next.setUTCDate(next.getUTCDate() + 1);

  const vouchers = await prisma.voucher.findMany({
    where: { businessId, book: "GENERAL", type: "SALES", date: { gte: day, lt: next }, ...params.scope },
    orderBy: [{ createdAt: "asc" }],
    select: {
      id: true,
      voucherNo: true,
      reference: true,
      narration: true,
      discount: true,
      vatAmount: true,
      amount: true,
      paidAmount: true,
      warehouseId: true,
      warehouse: { select: { name: true } },
      partyAccount: {
        select: {
          name: true,
          customer: { select: { address: true } },
        },
      },
      items: {
        orderBy: { lineNo: "asc" },
        select: {
          warehouseId: true,
          warehouse: { select: { name: true } },
          quantity: true,
          rate: true,
          discount: true,
          amount: true,
          batchNo: true,
          bagCount: true,
          bagSizeKg: true,
          totalBags: true,
          product: {
            select: {
              name: true,
              bagCapacityKg: true,
              unit: { select: { name: true } },
            },
          },
          unit: { select: { name: true } },
        },
      },
    },
  });

  const lines: SalesLine[] = [];
  const invoiceGroups: InvoiceGroup[] = [];

  const keptVouchers: typeof vouchers = [];
  const f = new Map<string, number>(); // share of each voucher that falls in the selected godown
  for (const v of vouchers) {
    const matched = v.items.filter((i) => godownMatches(sel, i.warehouseId ?? v.warehouseId));
    if (matched.length === 0 && (v.items.length > 0 || sel.kind !== "all")) continue; // a godown filter skips vouchers without lines in it
    keptVouchers.push(v);
    f.set(v.id, share(matched.reduce((s, i) => s + num(i.amount), 0), v.items.reduce((s, i) => s + num(i.amount), 0), matched.length, v.items.length));
  }

  for (const v of keptVouchers) {
    const fv = f.get(v.id) ?? 1;
    const partyName = v.partyAccount?.name ?? CASH;
    const partyAddress = v.partyAccount?.customer?.address ?? null;
    const invTotal = round2(num(v.amount) * fv);
    const invDiscount = round2(num(v.discount) * fv);
    const invVat = round2(num(v.vatAmount) * fv);
    const invPaid = round2(num(v.paidAmount) * fv);
    const invDue = round2(invTotal - invPaid);

    const items: InvoiceItem[] = [];

    for (const i of v.items) {
      if (!godownMatches(sel, i.warehouseId ?? v.warehouseId)) continue;
      const godown = godownName(i.warehouse?.name ?? v.warehouse?.name);
      let bCount: number | null = i.bagCount || i.totalBags || null;
      let bSize: number | null = i.bagSizeKg
        ? num(i.bagSizeKg)
        : (i.product.bagCapacityKg ? num(i.product.bagCapacityKg) : null);

      const unitName = i.unit?.name ?? i.product.unit.name;
      if (!bCount) {
        if (unitName.includes("বস্তা") || unitName.includes("ব্যাগ") || unitName.toLowerCase().includes("bag")) {
          bCount = Math.round(num(i.quantity));
        } else if (bSize && bSize > 0 && num(i.quantity) > 0) {
          bCount = Math.round(num(i.quantity) / bSize);
        }
      }
      if (!bSize && bCount && bCount > 0 && num(i.quantity) > 0) {
        const calculated = Math.round(num(i.quantity) / bCount);
        if (calculated === 25 || calculated === 50 || calculated === 55 || calculated === 40 || calculated === 75 || calculated === 80) {
          bSize = calculated;
        }
      }

      const itemNote = [v.reference ? `চালান ${v.reference}` : null, i.batchNo ? `ব্যাচ ${i.batchNo}` : null, v.narration]
        .filter(Boolean)
        .join(" · ");

      const lineItem: InvoiceItem = {
        godown,
        product: i.product.name,
        unit: unitName,
        quantity: num(i.quantity),
        rate: num(i.rate),
        discount: num(i.discount),
        amount: num(i.amount),
        bagCount: bCount,
        bagSizeKg: bSize,
        note: itemNote,
      };

      items.push(lineItem);

      lines.push({
        voucherId: v.id,
        voucherNo: v.voucherNo,
        party: partyName,
        partyAddress,
        product: i.product.name,
        unit: unitName,
        quantity: num(i.quantity),
        rate: num(i.rate),
        discount: num(i.discount),
        amount: num(i.amount),
        bagCount: bCount,
        bagSizeKg: bSize,
        note: itemNote,
        godown,
      });
    }

    const groupBags = items.reduce((s, it) => s + (it.bagCount ?? 0), 0);

    invoiceGroups.push({
      voucherId: v.id,
      voucherNo: v.voucherNo,
      party: partyName,
      partyAddress,
      reference: v.reference ?? null,
      totalAmount: invTotal,
      discount: invDiscount,
      vat: invVat,
      netAmount: invTotal,
      paidAmount: invPaid,
      dueAmount: invDue,
      totalBags: groupBags,
      items,
    });
  }

  const byUnit = new Map<string, number>();
  for (const l of lines) byUnit.set(l.unit, round3((byUnit.get(l.unit) ?? 0) + l.quantity));
  const sum = (pick: (v: (typeof vouchers)[number]) => Parameters<typeof num>[0]) => round2(keptVouchers.reduce((s, v) => s + num(pick(v)) * (f.get(v.id) ?? 1), 0));
  const by = new Map<string, GodownSalesRow>();
  for (const l of lines) {
    const r = by.get(l.godown) ?? { godown: l.godown, lines: 0, amount: 0 };
    r.lines++;
    r.amount = round2(r.amount + l.amount);
    by.set(l.godown, r);
  }
  const total = round2(lines.reduce((s, l) => s + l.amount, 0));
  const net = sum((v) => v.amount);
  const collected = sum((v) => v.paidAmount);
  const totalBags = invoiceGroups.reduce((s, g) => s + g.totalBags, 0);

  return {
    date,
    godownLabel: await godownLabel(businessId, sel),
    godownFiltered: sel.kind !== "all",
    byGodown: [...by.values()].sort((a, b) => b.amount - a.amount),
    lines,
    invoiceGroups,
    invoices: keptVouchers.length,
    totalBags,
    quantityByUnit: [...byUnit].map(([unit, quantity]) => ({ unit, quantity })).sort((a, b) => b.quantity - a.quantity),
    total,
    discount: sum((v) => v.discount),
    vat: sum((v) => v.vatAmount),
    net,
    collected,
    due: round2(net - collected),
  };
}

/** "১২০ কেজি · ৫ পিস" */
export function quantityText(q: DailySales["quantityByUnit"]): string {
  return q.length ? q.map((x) => `${formatQty(x.quantity)} ${x.unit}`).join(" · ") : "০";
}

/** Registry entry: the reports index and the CSV / Excel export (the screen has its own page). */
export const DAILY_SALES_REPORT: ReportDef = {
  slug: "daily-sales",
  title: "ডেইলি বিক্রয় রিপোর্ট",
  description: "নির্দিষ্ট দিনের বিক্রয় — পার্টি, পণ্য, পরিমাণ, দর, টাকা ও নোট; মোট পরিমাণ ও সর্বমোট বিক্রয়সহ A4 প্রিন্ট",
  filters: ["warehouse"],
  permission: "sales:view",
  async run(ctx, p) {
    const d = await dailySales(ctx.business.id, { date: p.date, scope: voucherScopeWhere(ctx), warehouseId: p.warehouseId });
    const cur = ctx.business.currencySymbol;
    const rows: ReportRow[] = [
      ...d.lines.map((l, i): ReportRow => ({
        href: `/vouchers/v/${l.voucherId}`,
        cells: { no: String(i + 1), party: `${l.party} (${l.voucherNo})`, godown: l.godown, product: l.product, quantity: l.quantity, unit: l.unit, rate: l.rate, amount: l.amount, note: l.note },
      })),
      { kind: "total", cells: { no: null, party: "মোট পরিমাণ ও সর্বমোট বিক্রয় টাকা", godown: "", product: "", quantity: d.quantityByUnit.length === 1 ? d.quantityByUnit[0].quantity : null, unit: d.quantityByUnit.length === 1 ? d.quantityByUnit[0].unit : quantityText(d.quantityByUnit), rate: null, amount: d.total, note: "" } },
      ...(d.discount || d.vat
        ? [{ kind: "subtotal" as const, cells: { no: null, party: "নিট বিক্রয় (ভাউচার ছাড় ও ভ্যাটসহ)", godown: "", product: "", quantity: null, unit: "", rate: null, amount: d.net, note: "" } }]
        : []),
    ];
    return {
      title: "ডেইলি বিক্রয় রিপোর্ট",
      subtitle: `${formatDate(d.date)} — গোডাউন: ${d.godownLabel}`,
      columns: [
        { key: "no", label: "নম্বর" },
        { key: "party", label: "পার্টির নাম" },
        { key: "godown", label: "গোডাউন" },
        { key: "product", label: "পণ্যের নাম" },
        { key: "quantity", label: "পরিমাণ", format: "qty" },
        { key: "unit", label: "একক" },
        { key: "rate", label: "দর", format: "money" },
        { key: "amount", label: "টাকা", format: "money" },
        { key: "note", label: "নোট" },
      ],
      rows,
      summary: [
        { label: "গোডাউন", value: d.godownLabel },
        ...(d.godownFiltered || d.byGodown.length < 2 ? [] : d.byGodown.map((g) => ({ label: `গোডাউন: ${g.godown}`, value: formatMoney(g.amount, cur) }))),
        { label: "চালান", value: String(d.invoices) },
        { label: "সর্বমোট বিক্রয়", value: formatMoney(d.net, cur), tone: "blue" },
        { label: "নগদ আদায়", value: formatMoney(d.collected, cur), tone: "green" },
        { label: "বাকি", value: formatMoney(d.due, cur), tone: "red" },
      ],
    };
  },
};
