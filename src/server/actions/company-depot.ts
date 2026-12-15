"use server";

// ডিপো কমিশন ও ব্যয় হিসাব actions.
// company_depot:entry submits entries. Without company_depot:approve an entry is PENDING and is not in the books until someone with approve accepts it.
// An APPROVED entry is posted to the main cash / bank books (services/company-depot-ledger.ts) in the same transaction; edit and delete of an approved entry
// rewrite / remove that posting, so the main cash always matches. company_depot:manage edits / deletes approved entries; the submitter may still change or withdraw their own PENDING / REJECTED ones.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { businessModules } from "@/lib/business-types";
import { COMPANY_DEPOT_ACCESS } from "@/lib/permissions";
import { entryDate, EXPENSE_CATEGORY_KEYS } from "@/lib/company-depot";
import { num } from "@/lib/db";
import { bankChoices, inCashScope, postEntry, resolveCash, unpostEntry, type PostableEntry } from "../services/company-depot-ledger";
import { allowedPaymentAccounts } from "../party-scope";
import { TX_OPTIONS } from "../services/voucher";
import { assertPermission, can, type AppContext } from "../auth";
import { audit } from "../audit";
import { formToObject, guard, UserError } from "../action-utils";

export type CompanyDepotResult = { ok: true; message: string; pending?: boolean } | { ok: false; message: string };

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

type Done = { message: string; pending?: boolean };
function done(r: Awaited<ReturnType<typeof guard<Done>>>): CompanyDepotResult {
  if (r.ok) {
    revalidatePath("/company-depot", "layout");
    return { ok: true, message: r.data.message, pending: r.data.pending };
  }
  const first = r.errors && Object.values(r.errors).flat()[0];
  return { ok: false, message: first ? `${r.message}: ${first}` : r.message };
}

type Kind = "commission" | "expense";
type Row = { id: string; status: string; createdById: string; amount: unknown; date: Date; method: string; bankAccountId: string | null; cashAccountId: string | null; note: string | null; reference?: string | null; category?: string };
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

/** May this user change or withdraw the entry? manage: any; entry: only their own entry that is not approved yet. */
function mayChange(ctx: AppContext, row: Row): boolean {
  if (can(ctx, COMPANY_DEPOT_ACCESS.manage)) return true;
  return can(ctx, COMPANY_DEPOT_ACCESS.entry) && row.createdById === ctx.user.id && row.status !== "APPROVED";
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
    const out = await prisma.$transaction(async (tx) => {
      const found = await table(tx, kind).findFirst({ where: { id, businessId: ctx.business.id } });
      if (!found) throw new UserError(`${noun(kind)} এন্ট্রি পাওয়া যায়নি`);
      if (!mayChange(ctx, found)) throw new UserError("এই এন্ট্রি সংশোধনের অনুমতি আপনার নেই।");
      assertScope(ctx, found);
      // an edit keeps the cash ledger the entry already has (only a switch to cash from bank picks one)
      if (input.method === "CASH" && found.cashAccountId) (data as Record<string, unknown>).cashAccountId = found.cashAccountId;
      // an approved entry stays approved (and its books entry is rewritten); a pending or rejected one goes (back) to the approval queue
      const resubmit = found.status !== "APPROVED";
      await table(tx, kind).update({ where: { id }, data: { ...data, ...(resubmit ? { status: "PENDING", reviewedById: null, reviewedByName: null, reviewedAt: null, reviewNote: null } : {}) } });
      if (!resubmit) await postEntry(tx, ledger, kind, postable({ ...found, ...data } as Row));
      return resubmit;
    }, TX_OPTIONS);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: entity(kind), entityId: id, details });
    return out ? { message: `${noun(kind)} এন্ট্রি সংশোধন করে অনুমোদনের জন্য আবার জমা দেওয়া হয়েছে (অপেক্ষমান)।`, pending: true } : { message: `${noun(kind)} এন্ট্রি সংশোধন হয়েছে, মূল ক্যাশ/ব্যাংকের হিসাবও ঠিক করা হয়েছে।` };
  }
  const approved = can(ctx, COMPANY_DEPOT_ACCESS.approve);
  const meta = { businessId: ctx.business.id, createdById: ctx.user.id, createdByName: who(ctx), status: approved ? "APPROVED" : "PENDING", ...(approved ? { reviewedById: ctx.user.id, reviewedByName: who(ctx), reviewedAt: new Date() } : {}) };
  const rowId = await prisma.$transaction(async (tx) => {
    const row = kind === "commission" ? await tx.companyDepotCommission.create({ data: ({ ...data, ...meta } as never) }) : await tx.companyDepotExpense.create({ data: ({ ...data, ...meta } as never) });
    if (approved) await postEntry(tx, ledger, kind, postable({ ...(row as unknown as Row) }));
    return row.id;
  }, TX_OPTIONS);
  await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: entity(kind), entityId: rowId, details: { ...details, status: meta.status } });
  return approved ? { message: `${noun(kind)} এন্ট্রি সংরক্ষিত হয়েছে এবং মূল ক্যাশ/ব্যাংকের হিসাবে যোগ হয়েছে।` } : { message: `${noun(kind)} এন্ট্রি অনুমোদনের জন্য জমা হয়েছে। মালিক অনুমোদন করলে তবেই মূল হিসাবে ও ক্যাশে যোগ হবে।`, pending: true };
}

async function remove(kind: Kind, id: string): Promise<Done> {
  const ctx = await access("view");
  const found = await prisma.$transaction(async (tx) => {
    const row = await table(tx, kind).findFirst({ where: { id, businessId: ctx.business.id } });
    if (!row) throw new UserError(`${noun(kind)} এন্ট্রি পাওয়া যায়নি`);
    if (!mayChange(ctx, row)) throw new UserError("এই এন্ট্রি মুছে ফেলার অনুমতি আপনার নেই।");
    assertScope(ctx, row);
    if (row.status === "APPROVED") await unpostEntry(tx, { businessId: ctx.business.id, userId: ctx.user.id }, kind, id);
    await table(tx, kind).delete({ where: { id } });
    return row;
  }, TX_OPTIONS);
  await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "DELETE", entity: entity(kind), entityId: id, details: { amount: Number(found.amount), date: found.date.toISOString().slice(0, 10), status: found.status } });
  return { message: found.status === "APPROVED" ? `${noun(kind)} এন্ট্রি মুছে ফেলা হয়েছে, মূল ক্যাশ/ব্যাংকের হিসাব আগের অবস্থায় ফিরেছে।` : `${noun(kind)} এন্ট্রি মুছে ফেলা হয়েছে।` };
}

/** Approves (decision "APPROVED", posts to the main cash / bank) or rejects (decision "REJECTED", optional reason) a waiting entry. */
async function review(kind: Kind, id: string, decision: "APPROVED" | "REJECTED", reason: string | null): Promise<Done> {
  const ctx = await access("approve");
  const found = await prisma.$transaction(async (tx) => {
    const row = await table(tx, kind).findFirst({ where: { id, businessId: ctx.business.id } });
    if (!row) throw new UserError(`${noun(kind)} এন্ট্রি পাওয়া যায়নি`);
    assertScope(ctx, row);
    if (row.status !== "PENDING") throw new UserError("এই লেনদেনটি আগেই অনুমোদন বা বাতিল করা হয়েছে।");
    await table(tx, kind).update({ where: { id }, data: { status: decision, reviewedById: ctx.user.id, reviewedByName: who(ctx), reviewedAt: new Date(), reviewNote: decision === "REJECTED" ? reason : null } });
    if (decision === "APPROVED") await postEntry(tx, { businessId: ctx.business.id, userId: ctx.user.id }, kind, postable(row));
    return row;
  }, TX_OPTIONS);
  await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: entity(kind), entityId: id, details: { decision, amount: Number(found.amount), date: found.date.toISOString().slice(0, 10), ...(reason ? { reason } : {}) } });
  return { message: decision === "APPROVED" ? `${noun(kind)} লেনদেন অনুমোদিত হয়েছে। ${kind === "commission" ? "মূল ক্যাশ/ব্যাংকে টাকা যোগ" : "মূল ক্যাশ/ব্যাংক থেকে টাকা কমানো"} হয়েছে।` : `${noun(kind)} লেনদেন বাতিল করা হয়েছে, মূল ক্যাশে কোনো পরিবর্তন হয়নি।` };
}

/** What the entry form needs: the cash ledger entries are settled through, and the bank ledgers to pick from (a restricted member sees only theirs). */
export async function companyDepotFormOptionsAction(): Promise<{ cash: { id: string; name: string } | null; banks: { id: string; name: string }[] }> {
  const ctx = await access("view");
  const allowed = allowedPaymentAccounts(ctx);
  const [cash, banks] = await Promise.all([resolveCash(prisma, ctx.business.id, allowed).catch(() => null), bankChoices(ctx.business.id, allowed)]);
  return { cash, banks };
}

/** id = null submits a new entry (company_depot:entry); otherwise edits one (manage, or the submitter's own unapproved entry). */
export async function saveCompanyDepotCommissionAction(id: string | null, fd: FormData): Promise<CompanyDepotResult> {
  return done(await guard(() => save("commission", id, fd)));
}
export async function deleteCompanyDepotCommissionAction(id: string): Promise<CompanyDepotResult> {
  return done(await guard(() => remove("commission", id)));
}
export async function saveCompanyDepotExpenseAction(id: string | null, fd: FormData): Promise<CompanyDepotResult> {
  return done(await guard(() => save("expense", id, fd)));
}
export async function deleteCompanyDepotExpenseAction(id: string): Promise<CompanyDepotResult> {
  return done(await guard(() => remove("expense", id)));
}
export async function approveCompanyDepotEntryAction(kind: Kind, id: string): Promise<CompanyDepotResult> {
  return done(await guard(() => review(kind === "expense" ? "expense" : "commission", id, "APPROVED", null)));
}
export async function rejectCompanyDepotEntryAction(kind: Kind, id: string, reason: string): Promise<CompanyDepotResult> {
  const note = (reason ?? "").trim().slice(0, 500);
  return done(await guard(() => review(kind === "expense" ? "expense" : "commission", id, "REJECTED", note || null)));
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
