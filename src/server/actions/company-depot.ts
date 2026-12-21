"use server";

// ডিপো কমিশন ও ব্যয় হিসাব actions.
// company_depot:entry adds entries. Every entry is posted to the main cash / bank books (services/company-depot-ledger.ts) in the same transaction —
// whether it is verified is the main books' own approval queue, there is no separate depot approval. Edit and delete rewrite / remove that posting,
// so the main cash always matches; company_depot:manage edits / deletes. Deleting the voucher in the main books removes the entry too (voucher.ts).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { businessModules } from "@/lib/business-types";
import { COMPANY_DEPOT_ACCESS } from "@/lib/permissions";
import { entryDate, EXPENSE_CATEGORY_KEYS, MAX_BULK_EXPENSES } from "@/lib/company-depot";
import { num } from "@/lib/db";
import { bankChoices, inCashScope, postEntry, resolveCash, unpostEntry, type PostableEntry } from "../services/company-depot-ledger";
import { allowedPaymentAccounts } from "../party-scope";
import { TX_OPTIONS } from "../services/voucher";
import { assertPermission, can, type AppContext } from "../auth";
import { audit } from "../audit";
import { formToObject, guard, UserError } from "../action-utils";
import { assertUnlocked } from "../entry-lock";
import { ForbiddenError } from "../auth";
import { canUnlock, UNLOCK_DENIED_MESSAGE } from "@/lib/entry-lock";

export type CompanyDepotResult = { ok: true; message: string } | { ok: false; message: string };

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const common = {
  date: z.string().refine((d) => entryDate(d) !== null, "তারিখ সঠিক নয়"),
  amount: z.coerce.number({ message: "টাকার পরিমাণ লিখুন" }).finite().positive("টাকার পরিমাণ ০ এর চেয়ে বেশি হতে হবে").max(99_999_999_999, "টাকার পরিমাণ অনেক বেশি"),
  method: z.enum(["CASH", "BANK"], { message: "ক্যাশ বা ব্যাংক বাছাই করুন" }),
  bankAccountId: z.string().trim().max(64).optional().transform((v) => (v ? v : null)),
};
const commissionSchema = z.object({ ...common, reference: text(200), note: text(500) });
const expenseSchema = z.object({ ...common, category: z.enum(EXPENSE_CATEGORY_KEYS, { message: "খরচের খাত বাছাই করুন" }), note: text(500) });

async function access(level: keyof typeof COMPANY_DEPOT_ACCESS): Promise<AppContext> {
  const ctx = await assertPermission(COMPANY_DEPOT_ACCESS[level]);
  if (!businessModules(ctx.business.businessTypes).has("COMPANY_DEPOT")) throw new UserError("এই ব্যবসায় \"ডিপো কমিশন ও ব্যয় হিসাব\" মডিউল চালু নেই।");
  return ctx;
}

const who = (ctx: AppContext) => ctx.user.name || "ব্যবহারকারী";

type Done = { message: string };
function done(r: Awaited<ReturnType<typeof guard<Done>>>): CompanyDepotResult {
  if (r.ok) {
    revalidatePath("/company-depot", "layout");
    return { ok: true, message: r.data.message };
  }
  const first = r.errors && Object.values(r.errors).flat()[0];
  return { ok: false, message: first ? `${r.message}: ${first}` : r.message };
}

type Kind = "commission" | "expense";
type Row = { id: string; createdById: string; amount: unknown; date: Date; method: string; bankAccountId: string | null; cashAccountId: string | null; note: string | null; reference?: string | null; category?: string };
type Db = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

// The two entry tables have the same shape for everything below; only their Prisma delegate differs.
function table(db: Db, kind: Kind) {
  return (kind === "commission" ? db.companyDepotCommission : db.companyDepotExpense) as unknown as {
    findFirst(a: { where: { id: string; businessId: string } }): Promise<Row | null>;
    update(a: { where: { id: string }; data: Record<string, unknown> }): Promise<unknown>;
    delete(a: { where: { id: string } }): Promise<unknown>;
  };
}
const entity = (k: Kind) => (k === "commission" ? "CompanyDepotCommission" : "CompanyDepotExpense");
const noun = (k: Kind) => (k === "commission" ? "কমিশন" : "ব্যয়");
const postable = (r: Row): PostableEntry => ({ id: r.id, date: r.date, amount: num(r.amount), method: r.method, bankAccountId: r.bankAccountId, cashAccountId: r.cashAccountId, note: r.note, reference: r.reference, category: r.category });

/** Only company_depot:manage changes or deletes an entry (an accountant's wrong entry is deleted in the main books, which removes it here too). */
function mayChange(ctx: AppContext): boolean {
  return can(ctx, COMPANY_DEPOT_ACCESS.manage);
}

/** A member restricted to assigned cash accounts works only on entries settled through those. */
function assertScope(ctx: AppContext, row: Row) {
  if (!inCashScope(allowedPaymentAccounts(ctx), row)) throw new UserError("এই লেনদেন আপনার নির্ধারিত ক্যাশ অ্যাকাউন্টের নয়।");
}

/** The cash / bank ledger a NEW entry is settled through (bank: the chosen one, which a restricted member must have been assigned). */
async function settleFor(ctx: AppContext, method: "CASH" | "BANK", bankAccountId: string | null) {
  const allowed = allowedPaymentAccounts(ctx);
  if (method === "BANK") {
    if (bankAccountId && allowed && !allowed.includes(bankAccountId)) throw new UserError("এই ব্যাংক হিসাব আপনার নির্ধারিত নয়।");
    if (!bankAccountId && allowed && !(await bankChoices(ctx.business.id, allowed)).length) throw new UserError("আপনার জন্য কোনো ব্যাংক হিসাব নির্ধারণ করা নেই।");
    return { bankAccountId, cashAccountId: null };
  }
  return { bankAccountId: null, cashAccountId: (await resolveCash(prisma, ctx.business.id, allowed)).id };
}

async function save(kind: Kind, id: string | null, fd: FormData): Promise<Done> {
  const ctx = await access(id ? "view" : "entry");
  const input = kind === "commission" ? commissionSchema.parse(formToObject(fd)) : expenseSchema.parse(formToObject(fd));
  const settle = await settleFor(ctx, input.method, input.bankAccountId);
  const base = { date: entryDate(input.date)!, amount: input.amount, method: input.method, ...settle, note: input.note };
  const data = kind === "commission" ? { ...base, reference: (input as z.infer<typeof commissionSchema>).reference } : { ...base, category: (input as z.infer<typeof expenseSchema>).category };
  const details = { amount: input.amount, date: input.date, ...(kind === "expense" ? { category: (input as z.infer<typeof expenseSchema>).category } : {}) };
  const ledger = { businessId: ctx.business.id, userId: ctx.user.id };
  if (id) {
    await prisma.$transaction(async (tx) => {
      const found = await table(tx, kind).findFirst({ where: { id, businessId: ctx.business.id } });
      if (!found) throw new UserError(`${noun(kind)} এন্ট্রি পাওয়া যায়নি`);
      if (!mayChange(ctx)) throw new UserError("এই এন্ট্রি সংশোধনের অনুমতি আপনার নেই।");
      assertScope(ctx, found);
      assertUnlocked(found as { status?: string });
      // an edit keeps the cash ledger the entry already has (only a switch to cash from bank picks one)
      if (input.method === "CASH" && found.cashAccountId) (data as Record<string, unknown>).cashAccountId = found.cashAccountId;
      await table(tx, kind).update({ where: { id }, data: { ...data, status: "APPROVED" } }); // corrected → locked again
      await postEntry(tx, ledger, kind, postable({ ...found, ...data } as Row));
    }, TX_OPTIONS);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: entity(kind), entityId: id, details });
    return { message: `${noun(kind)} এন্ট্রি সংশোধন হয়েছে, মূল ক্যাশ/ব্যাংকের হিসাবও ঠিক করা হয়েছে।` };
  }
  const meta = { businessId: ctx.business.id, createdById: ctx.user.id, createdByName: who(ctx) };
  const rowId = await prisma.$transaction(async (tx) => {
    const row = kind === "commission" ? await tx.companyDepotCommission.create({ data: ({ ...data, ...meta } as never) }) : await tx.companyDepotExpense.create({ data: ({ ...data, ...meta } as never) });
    await postEntry(tx, ledger, kind, postable({ ...(row as unknown as Row) }));
    return row.id;
  }, TX_OPTIONS);
  await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: entity(kind), entityId: rowId, details });
  return { message: `${noun(kind)} এন্ট্রি সংরক্ষিত হয়েছে এবং মূল ক্যাশ/ব্যাংকের হিসাবে যোগ হয়েছে।` };
}

const bulkExpenseSchema = z.object({
  rows: z
    .array(z.object({ date: common.date, method: common.method, bankAccountId: common.bankAccountId, category: expenseSchema.shape.category, amount: common.amount, note: text(500) }))
    .min(1, "অন্তত একটি খরচ লিখুন")
    .max(MAX_BULK_EXPENSES, "একবারে এতগুলো খরচ সংরক্ষণ করা যায় না"),
});

/** Several expenses (each with its own day / payment method): each is its own entry and voucher, all saved together or none. */
async function saveExpenses(raw: unknown): Promise<Done> {
  const ctx = await access("entry");
  const input = bulkExpenseSchema.parse(raw);
  const settles = await Promise.all(input.rows.map((r) => settleFor(ctx, r.method, r.bankAccountId)));
  const ledger = { businessId: ctx.business.id, userId: ctx.user.id };
  const meta = { businessId: ctx.business.id, createdById: ctx.user.id, createdByName: who(ctx) };
  const ids = await prisma.$transaction(
    async (tx) => {
      const made: string[] = [];
      for (const [i, r] of input.rows.entries()) {
        const row = await tx.companyDepotExpense.create({ data: { date: entryDate(r.date)!, method: r.method, ...settles[i], category: r.category, amount: r.amount, note: r.note, ...meta } as never });
        await postEntry(tx, ledger, "expense", postable(row as unknown as Row));
        made.push(row.id);
      }
      return made;
    },
    TX_OPTIONS,
  );
  for (const [i, r] of input.rows.entries())
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: entity("expense"), entityId: ids[i], details: { amount: r.amount, date: r.date, category: r.category } });
  return { message: `${input.rows.length}টি ব্যয় এন্ট্রি সংরক্ষিত হয়েছে এবং মূল ক্যাশ/ব্যাংকের হিসাবে যোগ হয়েছে।` };
}

async function remove(kind: Kind, id: string): Promise<Done> {
  const ctx = await access("view");
  const found = await prisma.$transaction(async (tx) => {
    const row = await table(tx, kind).findFirst({ where: { id, businessId: ctx.business.id } });
    if (!row) throw new UserError(`${noun(kind)} এন্ট্রি পাওয়া যায়নি`);
    if (!mayChange(ctx)) throw new UserError("এই এন্ট্রি মুছে ফেলার অনুমতি আপনার নেই।");
    assertScope(ctx, row);
    assertUnlocked(row as { status?: string });
    await unpostEntry(tx, { businessId: ctx.business.id, userId: ctx.user.id }, kind, id);
    await table(tx, kind).delete({ where: { id } });
    return row;
  }, TX_OPTIONS);
  await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "DELETE", entity: entity(kind), entityId: id, details: { amount: Number(found.amount), date: found.date.toISOString().slice(0, 10) } });
  return { message: `${noun(kind)} এন্ট্রি মুছে ফেলা হয়েছে, মূল ক্যাশ/ব্যাংকের হিসাব আগের অবস্থায় ফিরেছে।` };
}

/** Owner / Super Admin: opens an approved entry for correction. Saving the correction locks it again. */
export async function unlockCompanyDepotEntryAction(kind: "commission" | "expense", id: string): Promise<CompanyDepotResult> {
  return done(
    await guard(async () => {
      const ctx = await access("view");
      if (!canUnlock(ctx)) throw new ForbiddenError(UNLOCK_DENIED_MESSAGE);
      const k: Kind = kind === "commission" ? "commission" : "expense";
      const row = await table(prisma as never, k).findFirst({ where: { id, businessId: ctx.business.id } });
      if (!row) throw new UserError(`${noun(k)} এন্ট্রি পাওয়া যায়নি`);
      await table(prisma as never, k).update({ where: { id }, data: { status: "PENDING" } });
      await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: entity(k), entityId: id, details: { action: "UNLOCK" } });
      return { message: `${noun(k)} এন্ট্রির লক খোলা হয়েছে — এখন সংশোধন করা যাবে।` };
    }),
  );
}

/** What the entry form needs: the cash ledger entries are settled through, and the bank ledgers to pick from (a restricted member sees only theirs). */
export async function companyDepotFormOptionsAction(): Promise<{ cash: { id: string; name: string } | null; banks: { id: string; name: string }[] }> {
  const ctx = await access("view");
  const allowed = allowedPaymentAccounts(ctx);
  const [cash, banks] = await Promise.all([resolveCash(prisma, ctx.business.id, allowed).catch(() => null), bankChoices(ctx.business.id, allowed)]);
  return { cash, banks };
}

/** id = null adds a new entry (company_depot:entry); otherwise edits one (company_depot:manage). */
export async function saveCompanyDepotCommissionAction(id: string | null, fd: FormData): Promise<CompanyDepotResult> {
  return done(await guard(() => save("commission", id, fd)));
}
export async function deleteCompanyDepotCommissionAction(id: string): Promise<CompanyDepotResult> {
  return done(await guard(() => remove("commission", id)));
}
export async function saveCompanyDepotExpenseAction(id: string | null, fd: FormData): Promise<CompanyDepotResult> {
  return done(await guard(() => save("expense", id, fd)));
}
/** Adds several expense entries at once (company_depot:entry). */
export async function saveCompanyDepotExpensesAction(input: { rows: { date: string; method: string; bankAccountId?: string; category: string; amount: string; note: string }[] }): Promise<CompanyDepotResult> {
  return done(await guard(() => saveExpenses(input)));
}
export async function deleteCompanyDepotExpenseAction(id: string): Promise<CompanyDepotResult> {
  return done(await guard(() => remove("expense", id)));
}
/**
 * Owner / Super Admin: the cash ledger the depot commission work runs on, and the accountants who run it.
 * An assigned accountant gets that cash as a payment account (UserPaymentAccount) — the app then shows them only their
 * assigned cash / bank accounts (ledgers, daily cash, these pages). Removing the last assignment lifts the limit again.
 */
export async function saveCompanyDepotSettingsAction(cashAccountId: string, userIds: string[]): Promise<CompanyDepotResult> {
  return done(
    await guard(async () => {
      const ctx = await access("approve");
      if (!ctx.isOwner && !ctx.user.isSuperAdmin) throw new UserError("ক্যাশ নির্ধারণ শুধু মালিক বা Super Admin করতে পারবেন।");
      const businessId = ctx.business.id;
      const ids = [...new Set((userIds ?? []).filter((x) => typeof x === "string" && x))];
      await prisma.$transaction(async (tx) => {
        const cash = await tx.account.findFirst({ where: { id: cashAccountId, businessId, kind: "CASH", isActive: true }, select: { id: true } });
        if (!cash) throw new UserError("সক্রিয় ক্যাশ হিসাব বাছাই করুন।");
        const members = await tx.membership.findMany({ where: { businessId, userId: { in: ids } }, select: { userId: true, role: { select: { isSystem: true } }, user: { select: { isSuperAdmin: true } } } });
        const chosen = members.filter((m) => !m.role.isSystem && !m.user.isSuperAdmin).map((m) => m.userId);
        const old = (await tx.companyDepotSetting.findUnique({ where: { businessId }, select: { cashAccountId: true } }))?.cashAccountId ?? null;
        const touched = [...new Set([cash.id, ...(old ? [old] : [])])];
        // everybody not chosen loses this module's cash; chosen members move from the old cash to the new one
        await tx.userPaymentAccount.deleteMany({ where: { businessId, accountId: { in: touched }, userId: { notIn: chosen.length ? chosen : ["-"] } } });
        if (old && old !== cash.id) await tx.userPaymentAccount.deleteMany({ where: { businessId, accountId: old } });
        if (chosen.length) await tx.userPaymentAccount.createMany({ data: chosen.map((userId) => ({ businessId, userId, accountId: cash.id })), skipDuplicates: true });
        await tx.companyDepotSetting.upsert({ where: { businessId }, create: { businessId, cashAccountId: cash.id, updatedById: ctx.user.id }, update: { cashAccountId: cash.id, updatedById: ctx.user.id } });
      }, TX_OPTIONS);
      await audit({ businessId, userId: ctx.user.id, action: "UPDATE", entity: "CompanyDepotSetting", entityId: businessId, details: { cashAccountId, accountants: ids.length } });
      return { message: "ডিপো ক্যাশ ও হিসাবরক্ষক নির্ধারণ সংরক্ষিত হয়েছে।" };
    }),
  );
}
