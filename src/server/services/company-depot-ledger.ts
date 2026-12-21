import "server-only";
// ডিপো কমিশন ও ব্যয় হিসাব → মূল ব্যবসার ক্যাশ / ব্যাংক খাতা.
//
// Every entry is posted to the main books at once, as one general-book voucher whose sourceKey is
// "company-depot:<kind>:<entry id>" — so posting is idempotent and an edit / delete finds its voucher again:
//   commission  RECEIPT  Dr main cash (or the bank ledger) / Cr কোম্পানি কমিশন আয়
//   expense     PAYMENT  Dr the category's expense ledger   / Cr main cash (or the bank ledger)
// Approval is the main books' own verification (অনুমোদন কিউ), not a separate depot step. Deleting the voucher there
// removes the entry (voucher.ts calls dropEntryOfVoucher), and every depot query counts only entries whose voucher still exists.
import { prisma, num } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { round2 } from "@/lib/calc";
import { formatMoney } from "@/lib/format";
import { categoryLabel } from "@/lib/company-depot";
import { assertAccounts, assertNotLocked, nextVoucherNo, writeEntries, type Ctx, type Tx } from "./accounting";
import { assertUnlocked } from "../entry-lock";

export type EntryKind = "commission" | "expense";

export const sourceKeyOf = (kind: EntryKind, id: string) => `company-depot:${kind}:${id}`;

const INCOME = { key: "CD_COMMISSION_INCOME", name: "কোম্পানি কমিশন আয় (ডিপো হিসাব)" };
const EXPENSE_HEADS: Record<string, { key: string; name: string }> = {
  VEHICLE: { key: "CD_EXP_VEHICLE", name: "ডিপো গাড়ির খরচ" },
  DRIVER: { key: "CD_EXP_DRIVER", name: "ডিপো ড্রাইভার খরচ" },
  LABOR: { key: "CD_EXP_LABOR", name: "ডিপো লোড-আনলোড লেবার" },
  OTHER: { key: "CD_EXP_OTHER", name: "অন্যান্য ডিপো ব্যয়" },
};

/** An income / expense ledger of this module, created on first use (like the other system ledgers). */
async function ensureHead(tx: Tx, businessId: string, key: string, name: string, groupKey: "INDIRECT_INCOME" | "INDIRECT_EXPENSES", nature: "INCOME" | "EXPENSE"): Promise<string> {
  const found = await tx.account.findFirst({ where: { businessId, systemKey: key }, select: { id: true } });
  if (found) return found.id;
  const group = await tx.accountGroup.findFirst({ where: { businessId, systemKey: groupKey }, select: { id: true } });
  if (!group) throw new Error(`${groupKey} group missing for business ${businessId}`);
  return (await tx.account.create({ data: { businessId, groupId: group.id, nature, name, systemKey: key, isSystem: true } })).id;
}

/** The cash / bank ledger an entry settles through: the main cash, or the chosen (else first) bank ledger. */
export async function settlementAccount(tx: Tx, businessId: string, method: string, bankAccountId: string | null, cashAccountId: string | null = null): Promise<string> {
  if (method !== "BANK") {
    if (!cashAccountId) return (await resolveCash(tx, businessId, null)).id;
    await assertAccounts(tx, businessId, [cashAccountId], { kinds: ["CASH"], label: "ক্যাশ হিসাব" });
    return cashAccountId;
  }
  if (bankAccountId) {
    await assertAccounts(tx, businessId, [bankAccountId], { kinds: ["BANK"], label: "ব্যাংক হিসাব" });
    const a = await tx.account.findUniqueOrThrow({ where: { id: bankAccountId }, select: { isActive: true, name: true } });
    if (!a.isActive) throw new UserError(`"${a.name}" নিষ্ক্রিয় ব্যাংক হিসাব`);
    return bankAccountId;
  }
  const first = await tx.account.findFirst({ where: { businessId, kind: "BANK", isActive: true }, orderBy: { name: "asc" }, select: { id: true } });
  if (!first) throw new UserError("কোনো ব্যাংক হিসাব নেই — হিসাব → হিসাবের তালিকা থেকে একটি ব্যাংক হিসাব খুলুন, অথবা মাধ্যম \"ক্যাশ\" বাছাই করুন");
  return first.id;
}

export interface PostableEntry {
  id: string;
  date: Date;
  amount: number;
  method: string;
  bankAccountId: string | null;
  cashAccountId?: string | null;
  note: string | null;
  reference?: string | null;
  category?: string;
}

/** Real balance of a ledger across every book (the cash actually in hand). */
async function balanceOf(tx: Tx, businessId: string, accountId: string, exceptVoucherId?: string) {
  const s = await tx.journalEntry.aggregate({ where: { businessId, accountId, ...(exceptVoucherId ? { NOT: { voucherId: exceptVoucherId } } : {}) }, _sum: { debit: true, credit: true } });
  return round2(num(s._sum.debit) - num(s._sum.credit));
}

/** ids of the entries of one kind whose books voucher still exists — the only ones the depot pages count. */
export async function liveEntryIds(businessId: string, kind: EntryKind): Promise<string[]> {
  const prefix = sourceKeyOf(kind, "");
  const vs = await prisma.voucher.findMany({ where: { businessId, sourceKey: { startsWith: prefix } }, select: { sourceKey: true } });
  return vs.map((v) => v.sourceKey!.slice(prefix.length));
}

/** Called when a voucher is deleted in the main books: its depot entry goes too. */
export async function dropEntryOfVoucher(tx: Pick<Tx, "companyDepotCommission" | "companyDepotExpense">, businessId: string, sourceKey: string | null): Promise<void> {
  const m = /^company-depot:(commission|expense):(.+)$/.exec(sourceKey ?? "");
  if (!m) return;
  if (m[1] === "commission") await tx.companyDepotCommission.deleteMany({ where: { id: m[2], businessId } });
  else await tx.companyDepotExpense.deleteMany({ where: { id: m[2], businessId } });
}

/** A books voucher that mirrors an approved depot entry is as locked as the entry itself. */
export async function assertDepotEntryUnlocked(tx: Tx, businessId: string, sourceKey: string | null | undefined): Promise<void> {
  const m = /^company-depot:(commission|expense):(.+)$/.exec(sourceKey ?? "");
  if (!m) return;
  const where = { id: m[2], businessId };
  assertUnlocked(m[1] === "commission" ? await tx.companyDepotCommission.findFirst({ where, select: { status: true } }) : await tx.companyDepotExpense.findFirst({ where, select: { status: true } }));
}

/** Creates (or, for an edit, rewrites) the books entry of an approved entry. Runs in the caller's transaction. */
export async function postEntry(tx: Tx, ctx: Ctx, kind: EntryKind, e: PostableEntry): Promise<string> {
  const sourceKey = sourceKeyOf(kind, e.id);
  const existing = await tx.voucher.findFirst({ where: { businessId: ctx.businessId, sourceKey }, select: { id: true, date: true, verificationStatus: true } });
  await assertNotLocked(tx, ctx.businessId, e.date, existing?.date);
  assertUnlocked(existing);
  const settle = await settlementAccount(tx, ctx.businessId, e.method, e.bankAccountId, e.cashAccountId ?? null);
  const amount = round2(e.amount);
  let head: string;
  let narration: string;
  if (kind === "commission") {
    head = await ensureHead(tx, ctx.businessId, INCOME.key, INCOME.name, "INDIRECT_INCOME", "INCOME");
    narration = `ডিপো কমিশন${e.reference ? ` — ${e.reference}` : ""}${e.note ? ` (${e.note})` : ""}`;
  } else {
    const h = EXPENSE_HEADS[e.category ?? "OTHER"] ?? EXPENSE_HEADS.OTHER;
    head = await ensureHead(tx, ctx.businessId, h.key, h.name, "INDIRECT_EXPENSES", "EXPENSE");
    narration = `ডিপো ব্যয় — ${categoryLabel(e.category ?? "OTHER")}${e.note ? `: ${e.note}` : ""}`;
    // a cash box cannot go below zero (same rule as every other expense); a bank ledger may overdraw
    const acc = await tx.account.findUniqueOrThrow({ where: { id: settle }, select: { kind: true, name: true } });
    if (acc.kind === "CASH") {
      const bal = await balanceOf(tx, ctx.businessId, settle, existing?.id);
      if (amount > bal + 0.001) throw new UserError(`"${acc.name}"-এ পর্যাপ্ত টাকা নেই — বর্তমান ব্যালেন্স ${formatMoney(bal)}। আগে ক্যাশে টাকা জমা দিন, তারপর অনুমোদন করুন।`);
    }
  }
  const header = { date: e.date, reference: e.reference ?? null, narration, cashAccountId: settle, partyAccountId: head, amount, paidAmount: amount };
  const voucher = existing
    ? await tx.voucher.update({ where: { id: existing.id }, data: { ...header, updatedById: ctx.userId } })
    : await tx.voucher.create({
        data: { ...header, businessId: ctx.businessId, type: kind === "commission" ? "RECEIPT" : "PAYMENT", book: "GENERAL", sourceKey, voucherNo: await nextVoucherNo(tx, ctx.businessId, kind === "commission" ? "RECEIPT" : "PAYMENT"), createdById: ctx.userId },
      });
  await writeEntries(tx, voucher, kind === "commission"
    ? [{ accountId: settle, debit: amount, credit: 0, narration }, { accountId: head, debit: 0, credit: amount, narration }]
    : [{ accountId: head, debit: amount, credit: 0, narration }, { accountId: settle, debit: 0, credit: amount, narration }]);
  return voucher.id;
}

/** Takes an entry out of the books again (delete). The cash / bank balance goes back to what it was. */
export async function unpostEntry(tx: Tx, ctx: Ctx, kind: EntryKind, id: string): Promise<void> {
  const v = await tx.voucher.findFirst({ where: { businessId: ctx.businessId, sourceKey: sourceKeyOf(kind, id) }, select: { id: true, date: true, verificationStatus: true } });
  if (!v) return;
  await assertNotLocked(tx, ctx.businessId, v.date);
  assertUnlocked(v);
  await tx.journalEntry.deleteMany({ where: { voucherId: v.id } });
  await tx.voucher.delete({ where: { id: v.id } });
}

/**
 * The cash ledger the depot commission work runs on: the one chosen in the module settings (else the main cash).
 * A member restricted to assigned cash accounts (allowed ≠ null) gets that one if it is theirs, else their first cash account.
 */
export async function resolveCash(db: Pick<Tx, "companyDepotSetting" | "account">, businessId: string, allowed: string[] | null): Promise<{ id: string; name: string }> {
  const setting = await db.companyDepotSetting.findUnique({ where: { businessId }, select: { cashAccountId: true } });
  const configured = setting?.cashAccountId ? await db.account.findFirst({ where: { id: setting.cashAccountId, businessId, kind: "CASH", isActive: true }, select: { id: true, name: true } }) : null;
  const base = configured ?? (await db.account.findFirst({ where: { businessId, systemKey: "CASH" }, select: { id: true, name: true } }));
  if (allowed) {
    if (base && allowed.includes(base.id)) return base;
    const own = await db.account.findFirst({ where: { businessId, kind: "CASH", isActive: true, id: { in: allowed } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
    if (!own) throw new UserError("আপনার জন্য কোনো ক্যাশ অ্যাকাউন্ট নির্ধারণ করা নেই — মালিককে ডিপো ক্যাশ সেটিং থেকে ক্যাশ নির্ধারণ করতে বলুন");
    return own;
  }
  if (!base) throw new UserError("মূল ক্যাশ হিসাব পাওয়া যায়নি");
  return base;
}

/** True when the entry's cash / bank ledger is one of the member's assigned accounts (allowed = null → everything). */
export function inCashScope(allowed: string[] | null, e: { method: string; cashAccountId: string | null; bankAccountId: string | null }): boolean {
  if (!allowed) return true;
  const id = e.method === "BANK" ? e.bankAccountId : e.cashAccountId;
  return !!id && allowed.includes(id);
}

/** Prisma filter for the same rule, on either entry table. */
export function cashScopeWhere(allowed: string[] | null): { OR?: ({ method: string; cashAccountId: { in: string[] } } | { method: string; bankAccountId: { in: string[] } })[] } {
  if (!allowed) return {};
  return { OR: [{ method: "CASH", cashAccountId: { in: allowed } }, { method: "BANK", bankAccountId: { in: allowed } }] };
}

export interface MainCash {
  /** the cash the module works on (main cash, or the chosen depot cash; a restricted member's own cash) */
  cashId: string | null;
  cashName: string;
  cash: number;
  banks: { id: string; name: string; balance: number }[];
  bank: number;
  /** a restricted member sees only their assigned accounts */
  restricted: boolean;
  /** main cash too, when the depot works on a separate cash (owner view only) */
  mainCash: { name: string; balance: number } | null;
}

/** Current balances (every book, like the cash book's closing). allowed = the member's assigned cash / bank accounts, null = everything. */
export async function mainCashBalances(businessId: string, allowed: string[] | null = null): Promise<MainCash> {
  const depot = await resolveCash(prisma, businessId, allowed).catch(() => null);
  const accounts = await prisma.account.findMany({
    where: allowed
      ? { businessId, isActive: true, id: { in: allowed }, kind: { in: ["CASH", "BANK"] } }
      : { businessId, isActive: true, OR: [{ systemKey: "CASH" }, { kind: "BANK" }, ...(depot ? [{ id: depot.id }] : [])] },
    select: { id: true, name: true, kind: true, systemKey: true },
    orderBy: { name: "asc" },
  });
  const sums = await prisma.journalEntry.groupBy({ by: ["accountId"], where: { businessId, accountId: { in: accounts.map((a) => a.id) } }, _sum: { debit: true, credit: true } });
  const bal = (id: string) => {
    const s = sums.find((x) => x.accountId === id);
    return round2(num(s?._sum.debit) - num(s?._sum.credit));
  };
  const banks = accounts.filter((a) => a.kind === "BANK").map((a) => ({ id: a.id, name: a.name, balance: bal(a.id) }));
  const main = accounts.find((a) => a.systemKey === "CASH");
  const mainCash = !allowed && depot && main && depot.id !== main.id ? { name: main.name, balance: bal(main.id) } : null;
  return {
    cashId: depot?.id ?? null,
    cashName: depot?.name ?? "নগদ ক্যাশ",
    cash: depot ? bal(depot.id) : 0,
    banks,
    bank: round2(banks.reduce((s, b) => s + b.balance, 0)),
    restricted: !!allowed,
    mainCash,
  };
}

/** Active bank ledgers for the entry form (a restricted member: only their assigned ones). */
export async function bankChoices(businessId: string, allowed: string[] | null = null): Promise<{ id: string; name: string }[]> {
  return prisma.account.findMany({ where: { businessId, kind: "BANK", isActive: true, ...(allowed ? { id: { in: allowed } } : {}) }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}
