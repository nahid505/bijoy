import "server-only";
// Period profit & loss closing + owner settlement. Nothing is deleted: the period's vouchers stay in the ledgers; closing
// locks the dates (Business.lockDate) and posts the owner settlement as ordinary journal vouchers dated on the last day.
import { prisma, num } from "@/lib/db";
import { round2 } from "@/lib/calc";
import { UserError } from "@/lib/errors";
import { addDays, formatDate } from "@/lib/format";
import { withTenantContext } from "@/lib/tenant-isolation";
import type { EntryLine } from "@/lib/accounting";
import { nextVoucherNo, writeEntries, type Ctx, type Tx } from "./accounting";
import { profitAndLoss } from "./report";
import { stockValueAt, isDay } from "./closing";

const dateOnly = (day: string) => new Date(`${day}T00:00:00.000Z`);
const day = (d: Date) => d.toISOString().slice(0, 10);
export type ShareMode = "PAYOUT" | "CAPITAL" | "CARRY";
export const MODE_LABEL: Record<ShareMode, string> = { PAYOUT: "নগদ/ব্যাংকে বুঝিয়ে দেওয়া", CAPITAL: "মূলধনে যোগ", CARRY: "পরবর্তী পিরিয়ডে জের" };

// ───────────────────────────── partners ─────────────────────────────

export interface PartnerRow { id: string; name: string; sharePercent: number }

/** Active partners; a business with none gets a single owner at 100%. */
export async function listPartners(businessId: string): Promise<PartnerRow[]> {
  return withTenantContext(businessId, async () => {
    let rows = await prisma.businessPartner.findMany({ where: { businessId, isActive: true }, orderBy: { createdAt: "asc" } });
    if (rows.length === 0) {
      await prisma.businessPartner.create({ data: { businessId, name: "মালিক", sharePercent: 100 } });
      rows = await prisma.businessPartner.findMany({ where: { businessId, isActive: true }, orderBy: { createdAt: "asc" } });
    }
    return rows.map((p) => ({ id: p.id, name: p.name, sharePercent: num(p.sharePercent) }));
  });
}

export async function savePartners(ctx: Ctx, input: { id?: string; name: string; sharePercent: number }[]) {
  const list = input.map((p) => ({ ...p, name: p.name.trim(), sharePercent: Math.round(p.sharePercent * 1000) / 1000 }));
  if (list.length === 0) throw new UserError("কমপক্ষে একজন মালিক/পার্টনার দিন");
  if (list.some((p) => !p.name)) throw new UserError("প্রত্যেকের নাম দিন");
  if (list.some((p) => !(p.sharePercent > 0))) throw new UserError("শেয়ার ০ এর বেশি হতে হবে");
  const total = list.reduce((s, p) => s + p.sharePercent, 0);
  if (Math.abs(total - 100) > 0.001) throw new UserError(`শেয়ারের যোগফল ১০০% হতে হবে (এখন ${total}%)`);
  await withTenantContext(ctx.businessId, async () => {
    await prisma.$transaction(async (tx) => {
      const keep = new Set(list.map((p) => p.id).filter(Boolean) as string[]);
      await tx.businessPartner.updateMany({ where: { businessId: ctx.businessId, isActive: true, id: { notIn: [...keep] } }, data: { isActive: false } });
      for (const p of list) {
        if (p.id) {
          const own = await tx.businessPartner.findFirst({ where: { id: p.id, businessId: ctx.businessId }, select: { id: true } });
          if (!own) throw new UserError("পার্টনার পাওয়া যায়নি");
          await tx.businessPartner.update({ where: { id: p.id }, data: { name: p.name, sharePercent: p.sharePercent } });
        } else await tx.businessPartner.create({ data: { businessId: ctx.businessId, name: p.name, sharePercent: p.sharePercent } });
      }
    });
  });
}

// ───────────────────────────── preview ─────────────────────────────

export interface ProfitPreview {
  from: string;
  to: string;
  currency: string;
  totalSales: number;
  otherIncome: number;
  totalIncome: number;
  totalPurchase: number;
  directExpenses: number;
  otherExpenses: number;
  totalExpense: number;
  openingStock: number;
  closingStock: number;
  netProfit: number;
  shares: { partnerId: string; name: string; sharePercent: number; amount: number }[];
  carriedIn: number;
  blockers: string[];
}

export async function profitPreview(businessId: string, from: string, to: string): Promise<ProfitPreview> {
  if (!isDay(from) || !isDay(to)) throw new UserError("শুরু ও শেষ তারিখ সঠিক দিন");
  if (from > to) throw new UserError("শুরুর তারিখ শেষ তারিখের পরে হতে পারে না");
  return withTenantContext(businessId, async () => {
    const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
    const range = { gte: dateOnly(from), lt: dateOnly(addDays(to, 1)) };
    const [pl, purchases, openingStock, closingStock, partners, overlap, lastClosed] = await Promise.all([
      profitAndLoss(businessId, range, "ALL"),
      prisma.voucher.groupBy({ by: ["type"], where: { businessId, date: range, type: { in: ["PURCHASE", "PURCHASE_RETURN"] }, verificationStatus: { not: "REJECTED" } }, _sum: { amount: true } }),
      stockValueAt(businessId, addDays(from, -1)),
      stockValueAt(businessId, to),
      listPartners(businessId),
      prisma.profitClosing.findFirst({ where: { businessId, status: "CLOSED", fromDate: { lte: dateOnly(to) }, toDate: { gte: dateOnly(from) } } }),
      prisma.profitClosing.findFirst({ where: { businessId, status: "CLOSED" }, orderBy: { toDate: "desc" }, include: { shares: true } }),
    ]);
    const bought = (t: string) => num(purchases.find((p) => p.type === t)?._sum.amount);
    const totalPurchase = round2(bought("PURCHASE") - bought("PURCHASE_RETURN"));
    const totalIncome = round2(pl.netSales + pl.otherIncome);
    const totalExpense = round2(pl.directExpenses + pl.expenses);
    const net = pl.netProfit;
    let left = net;
    const shares = partners.map((p, i) => {
      const amount = i === partners.length - 1 ? round2(left) : round2((net * p.sharePercent) / 100);
      left = round2(left - amount);
      return { partnerId: p.id, name: p.name, sharePercent: p.sharePercent, amount };
    });
    const blockers: string[] = [];
    if (overlap) blockers.push(`এই সময়ের কিছু অংশ আগেই ক্লোজ করা আছে (${overlap.closingNo}: ${formatDate(overlap.fromDate)} – ${formatDate(overlap.toDate)})`);
    if (business.lockDate && dateOnly(from).getTime() <= business.lockDate.getTime()) blockers.push(`${formatDate(business.lockDate)} পর্যন্ত হিসাব লক করা আছে — শুরুর তারিখ এর পরের দিন বা তার পরে দিন`);
    if (dateOnly(to).getTime() > dateOnly(day(new Date(Date.now() + 6 * 3600_000))).getTime()) blockers.push("শেষ তারিখ আজকের পরে হতে পারে না");
    return {
      from, to, currency: business.currencySymbol,
      totalSales: pl.netSales, otherIncome: pl.otherIncome, totalIncome, totalPurchase,
      directExpenses: pl.directExpenses, otherExpenses: pl.expenses, totalExpense,
      openingStock, closingStock, netProfit: net, shares,
      carriedIn: round2((lastClosed?.shares ?? []).filter((s) => s.mode === "CARRY").reduce((t, s) => t + num(s.amount), 0)),
      blockers,
    };
  });
}

// ───────────────────────────── accounts used by the settlement ─────────────────────────────

async function equityAccount(tx: Tx, businessId: string, systemKey: string, name: string) {
  const found = await tx.account.findFirst({ where: { businessId, systemKey }, select: { id: true } });
  if (found) return found.id;
  const group = (await tx.accountGroup.findFirst({ where: { businessId, systemKey: "CAPITAL" } })) ?? (await tx.accountGroup.findFirst({ where: { businessId, nature: "EQUITY" } }));
  if (!group) throw new UserError("মূলধন হিসাব গ্রুপ পাওয়া যায়নি");
  return (await tx.account.create({ data: { businessId, groupId: group.id, name, nature: "EQUITY", systemKey, isSystem: true } })).id;
}

async function capitalAccountOf(tx: Tx, businessId: string, partner: { id: string; name: string; accountId: string | null }, first: boolean) {
  if (partner.accountId) return partner.accountId;
  let id: string;
  if (first) id = await equityAccount(tx, businessId, "CAPITAL", "মালিকের মূলধন");
  else {
    const group = (await tx.accountGroup.findFirst({ where: { businessId, systemKey: "CAPITAL" } })) ?? (await tx.accountGroup.findFirstOrThrow({ where: { businessId, nature: "EQUITY" } }));
    const name = `মূলধন — ${partner.name}`;
    const existing = await tx.account.findFirst({ where: { businessId, groupId: group.id, name }, select: { id: true } });
    id = existing?.id ?? (await tx.account.create({ data: { businessId, groupId: group.id, name, nature: "EQUITY" } })).id;
  }
  await tx.businessPartner.update({ where: { id: partner.id }, data: { accountId: id } });
  return id;
}

// ───────────────────────────── close ─────────────────────────────

export interface CloseInput {
  from: string;
  to: string;
  note?: string;
  shares: { partnerId: string; mode: ShareMode; payAccountId?: string | null }[];
}

export async function closePeriod(ctx: Ctx, input: CloseInput): Promise<{ id: string }> {
  const preview = await profitPreview(ctx.businessId, input.from, input.to);
  if (preview.blockers.length) throw new UserError(preview.blockers[0]);
  const partners = await prisma.businessPartner.findMany({ where: { businessId: ctx.businessId, isActive: true }, orderBy: { createdAt: "asc" } });
  const firstId = (await prisma.businessPartner.findFirst({ where: { businessId: ctx.businessId }, orderBy: { createdAt: "asc" }, select: { id: true } }))?.id;
  const chosen = new Map(input.shares.map((s) => [s.partnerId, s]));
  for (const s of preview.shares) {
    const c = chosen.get(s.partnerId);
    if (!c) throw new UserError(`${s.name}-এর জন্য বণ্টনের ধরন বাছুন`);
    if (!["PAYOUT", "CAPITAL", "CARRY"].includes(c.mode)) throw new UserError("বণ্টনের ধরন সঠিক নয়");
    if (c.mode === "PAYOUT" && s.amount <= 0) throw new UserError(`${s.name}: লাভ না থাকলে নগদ দেওয়া যাবে না — মূলধনে বা জের বাছুন`);
    if (c.mode === "PAYOUT" && !c.payAccountId) throw new UserError(`${s.name}: কোন ক্যাশ/ব্যাংক থেকে দেওয়া হবে বাছুন`);
  }

  return withTenantContext(ctx.businessId, async () =>
    prisma.$transaction(
      async (tx) => {
        const business = await tx.business.findUniqueOrThrow({ where: { id: ctx.businessId } });
        const counter = await tx.counter.upsert({ where: { businessId_key: { businessId: ctx.businessId, key: "PROFIT_CLOSE" } }, create: { businessId: ctx.businessId, key: "PROFIT_CLOSE", value: 1 }, update: { value: { increment: 1 } } });
        const to = dateOnly(input.to);
        const rec = await tx.profitClosing.create({
          data: {
            businessId: ctx.businessId, closingNo: `PC-${String(counter.value).padStart(4, "0")}`, fromDate: dateOnly(input.from), toDate: to,
            totalIncome: preview.totalIncome, totalExpense: preview.totalExpense, netProfit: preview.netProfit, totalSales: preview.totalSales, totalPurchase: preview.totalPurchase,
            openingStock: preview.openingStock, closingStock: preview.closingStock, previousLockDate: business.lockDate, note: input.note?.trim() || null, closedById: ctx.userId,
          },
        });
        const drawings = await equityAccount(tx, ctx.businessId, "DRAWINGS", "মালিকের উত্তোলন");
        const appropriation = await equityAccount(tx, ctx.businessId, "PROFIT_APPROPRIATION", "মুনাফা বণ্টন");
        for (const [i, s] of preview.shares.entries()) {
          const c = chosen.get(s.partnerId)!;
          const partner = partners.find((p) => p.id === s.partnerId)!;
          let lines: EntryLine[] | null = null;
          let narration = `${rec.closingNo}: ${formatDate(input.from)} – ${formatDate(input.to)} — ${s.name}`;
          if (c.mode === "PAYOUT") {
            const pay = await tx.account.findFirst({ where: { id: c.payAccountId!, businessId: ctx.businessId, kind: { in: ["CASH", "BANK"] } }, select: { id: true } });
            if (!pay) throw new UserError("ক্যাশ/ব্যাংক হিসাব পাওয়া যায়নি");
            lines = [{ accountId: drawings, debit: s.amount, credit: 0, narration }, { accountId: pay.id, debit: 0, credit: s.amount, narration }];
            narration += " (লাভ বুঝিয়ে দেওয়া)";
          } else if (c.mode === "CAPITAL" && s.amount !== 0) {
            const cap = await capitalAccountOf(tx, ctx.businessId, partner, partner.id === firstId);
            const a = Math.abs(s.amount);
            lines = s.amount > 0
              ? [{ accountId: appropriation, debit: a, credit: 0, narration }, { accountId: cap, debit: 0, credit: a, narration }]
              : [{ accountId: cap, debit: a, credit: 0, narration }, { accountId: appropriation, debit: 0, credit: a, narration }];
            narration += s.amount > 0 ? " (মূলধনে যোগ)" : " (ক্ষতি মূলধনে)";
          }
          let voucherId: string | null = null;
          if (lines) {
            const v = await tx.voucher.create({
              data: { businessId: ctx.businessId, type: "JOURNAL", book: "GENERAL", voucherNo: await nextVoucherNo(tx, ctx.businessId, "JOURNAL"), date: to, narration, amount: round2(lines.reduce((t, l) => t + l.debit, 0)), sourceKey: `profit-close:${rec.id}:${i}`, createdById: ctx.userId },
            });
            await writeEntries(tx, v, lines);
            voucherId = v.id;
          }
          await tx.profitShare.create({ data: { closingId: rec.id, partnerId: s.partnerId, partnerName: s.name, sharePercent: s.sharePercent, amount: s.amount, mode: c.mode, payAccountId: c.mode === "PAYOUT" ? c.payAccountId : null, voucherId } });
        }
        // lock last, so the settlement vouchers above (dated on the last day) are not blocked
        if (!business.lockDate || business.lockDate.getTime() < to.getTime()) await tx.business.update({ where: { id: ctx.businessId }, data: { lockDate: to } });
        return { id: rec.id };
      },
      { timeout: 60_000, maxWait: 10_000 },
    ),
  );
}

// ───────────────────────────── re-open (super admin) ─────────────────────────────

export async function reopenPeriod(ctx: Ctx, closingId: string, note: string) {
  if (!note.trim()) throw new UserError("রি-ওপেনের কারণ লিখুন");
  return withTenantContext(ctx.businessId, async () =>
    prisma.$transaction(async (tx) => {
      const rec = await tx.profitClosing.findFirst({ where: { id: closingId, businessId: ctx.businessId }, include: { shares: true } });
      if (!rec || rec.status !== "CLOSED") throw new UserError("ক্লোজিং পাওয়া যায়নি বা আগেই রি-ওপেন হয়েছে");
      const later = await tx.profitClosing.findFirst({ where: { businessId: ctx.businessId, status: "CLOSED", toDate: { gt: rec.toDate } } });
      if (later) throw new UserError(`আগে পরের ক্লোজিং (${later.closingNo}) রি-ওপেন করুন`);
      await tx.business.update({ where: { id: ctx.businessId }, data: { lockDate: rec.previousLockDate } }); // unlock first: the settlement vouchers sit inside the lock
      const ids = rec.shares.map((s) => s.voucherId).filter((v): v is string => !!v);
      if (ids.length) await tx.voucher.deleteMany({ where: { id: { in: ids }, businessId: ctx.businessId } });
      await tx.profitShare.updateMany({ where: { closingId: rec.id }, data: { voucherId: null } });
      await tx.profitClosing.update({ where: { id: rec.id }, data: { status: "REOPENED", reopenedById: ctx.userId, reopenedAt: new Date(), reopenNote: note.trim() } });
      return rec.closingNo;
    }),
  );
}

// ───────────────────────────── reads ─────────────────────────────

export async function listClosings(businessId: string) {
  return withTenantContext(businessId, async () => prisma.profitClosing.findMany({ where: { businessId }, orderBy: { toDate: "desc" }, include: { shares: true } }));
}

export async function getClosing(businessId: string, id: string) {
  return withTenantContext(businessId, async () => {
    const c = await prisma.profitClosing.findFirst({ where: { id, businessId }, include: { shares: true } });
    if (!c) return null;
    const accounts = await prisma.account.findMany({ where: { businessId, id: { in: c.shares.map((s) => s.payAccountId).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
    const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
    const latest = await prisma.profitClosing.findFirst({ where: { businessId, status: "CLOSED" }, orderBy: { toDate: "desc" }, select: { id: true } });
    return { closing: c, payAccounts: new Map(accounts.map((a) => [a.id, a.name])), business, isLatest: latest?.id === c.id };
  });
}
