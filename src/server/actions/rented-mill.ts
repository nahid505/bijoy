"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { ForbiddenError, requireContext } from "@/server/auth";
import { audit } from "@/server/audit";
import { UNLOCK_DENIED_MESSAGE } from "@/lib/entry-lock";
import {
  getRentedMillSettings,
  resolveRentedMillRole,
  parseExpenseCategories,
  cleanCategory,
  uniqueCategories,
} from "@/lib/rented-mill";
import bcrypt from "bcryptjs";
import { logServerError, formatServerErrorInfo } from "@/lib/server-diagnostics";
import { assertUnlocked } from "../entry-lock";

type RentedMillEntryType = "PAYMENT" | "EXPENSE" | "PADDY_RECEIPT" | "DRYER_MILLING" | "MILLING_BILL" | "BYPRODUCT_SALE" | "FUND_TRANSACTION";

/** One line in the audit log for every rented-mill change — "আমার সারাদিনের কাজ" reads these. */
async function logMill(
  ctx: Awaited<ReturnType<typeof requireContext>>,
  action: "CREATE" | "UPDATE" | "DELETE",
  type: string,
  row: { id: string; billNo?: string; invoiceNo?: string; expenseNo?: string; receiptNo?: string; entryNo?: string; transactionNo?: string; settlementNo?: string; name?: string; bankName?: string; amount?: number; totalAmount?: number },
  extra: Record<string, string> = {},
) {
  const voucherNo = row.billNo ?? row.invoiceNo ?? row.expenseNo ?? row.receiptNo ?? row.entryNo ?? row.transactionNo ?? row.settlementNo ?? row.name ?? row.bankName ?? null;
  await audit({ businessId: ctx.business.id, userId: ctx.user.id, action, entity: `RentedMill:${type}`, entityId: row.id, details: { voucherNo, amount: row.amount ?? row.totalAmount ?? null, ...extra } });
}

// Helper to check write access
async function checkWriteAccess() {
  const ctx = await requireContext();
  const settings = await getRentedMillSettings();
  const role = resolveRentedMillRole(ctx, settings);

  if (role === "GUEST") {
    throw new Error("আপনার এই মডিউলে কাজ করার অনুমতি নেই।");
  }

  if (role === "PARTNER") {
    throw new Error("পার্টনারের শুধুমাত্র দেখার অনুমতি (Read-Only) রয়েছে। কোনো তথ্য এন্ট্রি, পরিবর্তন বা মুছার অনুমতি নেই।");
  }

  return { ctx, settings, role };
}

// Helper to check admin delete access
async function checkAdminAccess() {
  const { ctx, settings, role } = await checkWriteAccess();
  if (role !== "SUPER_ADMIN") {
    throw new Error("শুধুমাত্র সুপার অ্যাডমিন / নাহিদ হাসান সেটিংস পরিবর্তন বা প্রশাসনিক কাজ করতে পারেন।");
  }
  return { ctx, settings, role };
}

// Helper to check edit/delete access based on entry status
async function checkEditOrDeleteAccess(entryStatus?: string) {
  const { ctx, settings, role } = await checkWriteAccess();
  assertUnlocked({ status: entryStatus });
  if (role === "SUPER_ADMIN") {
    return { ctx, settings, role };
  }
  if (role === "ACCOUNTANT") {
    if (entryStatus === "PENDING") {
      return { ctx, settings, role };
    }
    throw new Error("বাতিল করা এন্ট্রি শুধুমাত্র সুপার অ্যাডমিন / নাহিদ হাসান সম্পাদনা বা মুছতে পারবেন।");
  }
  throw new Error("আপনার এই এন্ট্রি সম্পাদনা বা মুছার অনুমতি নেই।");
}

function isNextRedirectError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const digest = (err as { digest?: unknown }).digest;
  return typeof digest === "string" && (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_NOT_FOUND"));
}

function extractActionError(err: unknown, fallback: string): string {
  if (isNextRedirectError(err)) {
    throw err;
  }
  // Always log the real cause (name, Prisma code, failing column, stack) to the server console.
  const info = logServerError("rented-mill/action", err);
  const msg = err && typeof err === "object" ? (err as { message?: unknown }).message : undefined;

  if (info.code === "P2002") {
    return "ডুপ্লিকেট এন্ট্রি বা রশিদ নম্বর সংঘর্ষ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।";
  }
  if (info.code === "P2003" || info.code === "P2025") {
    return "সংশ্লিষ্ট রেকর্ড বা পার্টি তথ্য পাওয়া যায়নি। পেজ রিফ্রেশ করে আবার চেষ্টা করুন।";
  }
  // Missing table / column: the live database is behind the deployed code.
  if (info.code === "P2021" || info.code === "P2022") {
    return formatServerErrorInfo(info);
  }
  // Our own thrown validation / permission messages (Bengali) are safe to show as they are.
  if (typeof msg === "string" && msg.trim() && !msg.includes("Prisma") && !msg.includes("invocation") && !info.code) {
    return msg.trim();
  }
  return `${fallback} (কারিগরি কোড: ${[info.code, info.name, info.target].filter(Boolean).join(" / ")})`;
}

function parseSafeDate(raw: FormDataEntryValue | string | null | undefined, fallback: Date = new Date()): Date {
  const str = String(raw || "").trim();
  if (!str) return fallback;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(str) ? `${str}T12:00:00` : str;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed;
}

function parseSafeFloat(raw: FormDataEntryValue | number | string | null | undefined, fallback = 0): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : fallback;
  const n = parseFloat(String(raw ?? ""));
  return Number.isFinite(n) ? n : fallback;
}

function parseSafeInt(raw: FormDataEntryValue | number | string | null | undefined, fallback = 0): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? Math.trunc(raw) : fallback;
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) ? n : fallback;
}

function computeNextPrefixedCode(existingCodes: Array<string | null | undefined>, prefix: string, offset = 0): string {
  let maxNum = 0;
  for (const code of existingCodes) {
    if (!code || typeof code !== "string") continue;
    if (!code.startsWith(prefix)) continue;
    const suffix = code.slice(prefix.length).trim();
    const parsed = parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }
  const next = maxNum + 1 + offset;
  return `${prefix}${String(next).padStart(4, "0")}`;
}

async function createWithUniqueCode<T>(
  fetchExistingCodes: () => Promise<Array<string | null | undefined>>,
  prefix: string,
  createFn: (code: string) => Promise<T>
): Promise<{ code: string; record: T }> {
  const existingCodes = await fetchExistingCodes();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = computeNextPrefixedCode(existingCodes, prefix, attempt);
    try {
      const record = await createFn(code);
      return { code, record };
    } catch (err: unknown) {
      const isUniqueErr =
        typeof err === "object" &&
        err !== null &&
        (err as { code?: unknown }).code === "P2002";
      if (isUniqueErr && attempt < 7) {
        continue;
      }
      throw err;
    }
  }
  throw new Error("নতুন রশিদ বা ভাউচার নম্বর তৈরি করতে সমস্যা হয়েছে।");
}

// ───────────────────────────── 1. সেটিংস ও হিসাবরক্ষক ─────────────────────────────

export async function saveRentedMillSettingsAction(formData: FormData) {
  await checkAdminAccess();

  const millName = String(formData.get("millName") || "").trim() || "ভাড়া অটো রাইস মিল";
  const millAddress = String(formData.get("millAddress") || "").trim();
  const millPhone = String(formData.get("millPhone") || "").trim();
  const monthlyRent = parseFloat(String(formData.get("monthlyRent") || "280000")) || 280000;
  const partner1Name = String(formData.get("partner1Name") || "").trim() || "নাহিদ হাসান";
  const partner1Share = parseFloat(String(formData.get("partner1Share") || "50")) || 50;
  const partner2Name = String(formData.get("partner2Name") || "").trim() || "পার্টনার";
  const partner2Share = parseFloat(String(formData.get("partner2Share") || "50")) || 50;
  const defaultMillingRate = parseFloat(String(formData.get("defaultMillingRate") || "100")) || 100;
  const accountantUserId = String(formData.get("accountantUserId") || "").trim() || null;
  const rawDryerNames = formData.get("dryerNames");
  const dryerNames = rawDryerNames ? String(rawDryerNames).trim() : undefined;
  const rawExpenseCategories = formData.get("expenseCategories");
  const expenseCategories = rawExpenseCategories ? String(rawExpenseCategories).trim() : undefined;

  await prisma.rentedMillSettings.upsert({
    where: { id: 1 },
    update: {
      millName,
      millAddress,
      millPhone,
      monthlyRent,
      partner1Name,
      partner1Share,
      partner2Name,
      partner2Share,
      defaultMillingRate,
      ...(dryerNames ? { dryerNames } : {}),
      ...(expenseCategories ? { expenseCategories } : {}),
      accountantUserId,
    },
    create: {
      id: 1,
      millName,
      millAddress,
      millPhone,
      monthlyRent,
      partner1Name,
      partner1Share,
      partner2Name,
      partner2Share,
      defaultMillingRate,
      ...(dryerNames ? { dryerNames } : {}),
      ...(expenseCategories ? { expenseCategories } : {}),
      accountantUserId,
    },
  });

  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: "সেটিংস সফলভাবে সংরক্ষিত হয়েছে।" };
}

export async function updateDryerNamesAction(dryerNames: string[]) {
  try {
    await checkWriteAccess();
    const cleaned = dryerNames.map((s) => s.trim()).filter(Boolean);
    if (cleaned.length === 0) {
      return { ok: false as const, message: "কমপক্ষে একটি ডায়ারের নাম থাকতে হবে।" };
    }
    const jsonStr = JSON.stringify(cleaned);
    await prisma.rentedMillSettings.upsert({
      where: { id: 1 },
      update: { dryerNames: jsonStr },
      create: {
        id: 1,
        millName: "শুভংকর অটো রাইস মিল",
        millAddress: "দিনাজপুর",
        millPhone: "01763921505",
        monthlyRent: 280000,
        partner1Name: "নাহিদ হাসান",
        partner1Share: 50.0,
        partner2Name: "পার্টনার",
        partner2Share: 50.0,
        defaultMillingRate: 100,
        dryerNames: jsonStr,
      },
    });

    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, dryerNames: cleaned, message: "ডায়ার তালিকা সফলভাবে আপডেট হয়েছে।" };
  } catch (err) {
    return { ok: false as const, message: extractActionError(err, "ডায়ার তালিকা আপডেট করতে সমস্যা হয়েছে।") };
  }
}

export async function updateExpenseCategoriesAction(categories: string[]) {
  try {
    await checkWriteAccess();
    const cleaned = uniqueCategories(categories);
    if (cleaned.length === 0) {
      return { ok: false as const, message: "কমপক্ষে একটি খরচের খতিয়ান থাকতে হবে।" };
    }
    const jsonStr = JSON.stringify(cleaned);

    await prisma.rentedMillSettings.upsert({
      where: { id: 1 },
      update: { expenseCategories: jsonStr },
      create: {
        id: 1,
        millName: "শুভংকর অটো রাইস মিল",
        millAddress: "দিনাজপুর",
        millPhone: "01763921505",
        monthlyRent: 280000,
        partner1Name: "নাহিদ হাসান",
        partner1Share: 50.0,
        partner2Name: "পার্টনার",
        partner2Share: 50.0,
        defaultMillingRate: 100,
        expenseCategories: jsonStr,
      },
    });

    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, categories: cleaned, message: "খরচের খতিয়ান তালিকা সফলভাবে সংরক্ষিত হয়েছে।" };
  } catch (err) {
    return { ok: false as const, message: extractActionError(err, "খরচের খতিয়ান তালিকা সংরক্ষণ করতে সমস্যা হয়েছে।") };
  }
}

export async function addExpenseCategoryAction(newCategory: string) {
  try {
    await checkWriteAccess();
    const trimmed = cleanCategory(newCategory);
    if (!trimmed) {
      return { ok: false as const, message: "খরচের খতিয়ানের নাম খালি রাখা যাবে না।" };
    }

    const settings = await getRentedMillSettings();
    const current = parseExpenseCategories(settings.expenseCategories);
    if (current.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      return { ok: true as const, category: trimmed, categories: current, message: `"${trimmed}" খতিয়ানটি পূর্বেই যুক্ত রয়েছে।` };
    }

    const updated = [...current, trimmed];
    const jsonStr = JSON.stringify(updated);

    await prisma.rentedMillSettings.upsert({
      where: { id: 1 },
      update: { expenseCategories: jsonStr },
      create: {
        id: 1,
        millName: "শুভংকর অটো রাইস মিল",
        millAddress: "দিনাজপুর",
        millPhone: "01763921505",
        monthlyRent: 280000,
        partner1Name: "নাহিদ হাসান",
        partner1Share: 50.0,
        partner2Name: "পার্টনার",
        partner2Share: 50.0,
        defaultMillingRate: 100,
        expenseCategories: jsonStr,
      },
    });

    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, category: trimmed, categories: updated, message: `নতুন খরচের খাত "${trimmed}" সফলভাবে যুক্ত হয়েছে।` };
  } catch (err) {
    return { ok: false as const, message: extractActionError(err, "খরচের খতিয়ান যুক্ত করতে সমস্যা হয়েছে।") };
  }
}

export async function createAndAssignAccountantAction(formData: FormData) {
  const { ctx } = await checkAdminAccess();

  const mode = String(formData.get("mode") || "assign"); // "assign" | "create"

  if (mode === "assign") {
    const userId = String(formData.get("userId") || "").trim() || null;
    await prisma.rentedMillSettings.upsert({
      where: { id: 1 },
      update: { accountantUserId: userId },
      create: { accountantUserId: userId },
    });
    revalidatePath("/rented-mill", "layout");
    return { ok: true, message: "হিসাবরক্ষক সফলভাবে অ্যাসাইন করা হয়েছে।" };
  }

  // Create new user
  const name = String(formData.get("name") || "").trim();
  const mobile = String(formData.get("mobile") || "").trim();
  const email = String(formData.get("email") || "").trim() || null;
  const password = String(formData.get("password") || "").trim();

  if (!name || (!mobile && !email) || !password) {
    throw new Error("নাম, মোবাইল/ইমেইল এবং পাসওয়ার্ড দেওয়া বাধ্যতামূলক।");
  }

  // Check if user already exists
  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        mobile ? { mobile } : {},
        email ? { email } : {},
      ],
    },
  });

  let userId: string;
  if (existing) {
    userId = existing.id;
  } else {
    const passwordHash = await bcrypt.hash(password, 10);
    const newUser = await prisma.user.create({
      data: {
        name,
        mobile: mobile || null,
        email: email || null,
        passwordHash,
        isActive: true,
      },
    });
    userId = newUser.id;

    // Attach membership to current business so login context resolves smoothly
    try {
      const defaultRole = await prisma.role.findFirst({
        where: { businessId: ctx.business.id },
      });
      if (defaultRole) {
        await prisma.membership.create({
          data: {
            userId: newUser.id,
            businessId: ctx.business.id,
            roleId: defaultRole.id,
          },
        });
      }
    } catch (err) {
      console.warn("Could not create membership for new accountant user:", err);
    }
  }

  await prisma.rentedMillSettings.upsert({
    where: { id: 1 },
    update: { accountantUserId: userId },
    create: { accountantUserId: userId },
  });

  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `হিসাবরক্ষক (${name}) সফলভাবে তৈরি ও সংযুক্ত করা হয়েছে।` };
}

export async function createAndAssignPartnerAction(formData: FormData) {
  const { ctx } = await checkAdminAccess();

  const mode = String(formData.get("mode") || "assign"); // "assign" | "create"

  if (mode === "assign") {
    const userId = String(formData.get("userId") || "").trim() || null;
    await prisma.rentedMillSettings.upsert({
      where: { id: 1 },
      update: { partnerUserId: userId },
      create: { partnerUserId: userId },
    });
    revalidatePath("/rented-mill", "layout");
    return { ok: true, message: "পার্টনার সফলভাবে অ্যাসাইন করা হয়েছে।" };
  }

  // Create new user
  const name = String(formData.get("name") || "").trim();
  const mobile = String(formData.get("mobile") || "").trim();
  const email = String(formData.get("email") || "").trim() || null;
  const password = String(formData.get("password") || "").trim();

  if (!name || (!mobile && !email) || !password) {
    throw new Error("নাম, মোবাইল/ইমেইল এবং পাসওয়ার্ড দেওয়া বাধ্যতামূলক।");
  }

  // Check if user already exists
  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        mobile ? { mobile } : {},
        email ? { email } : {},
      ],
    },
  });

  let userId: string;
  if (existing) {
    userId = existing.id;
  } else {
    const passwordHash = await bcrypt.hash(password, 10);
    const newUser = await prisma.user.create({
      data: {
        name,
        mobile: mobile || null,
        email: email || null,
        passwordHash,
        isActive: true,
      },
    });
    userId = newUser.id;

    // Attach membership to current business so login context resolves smoothly
    try {
      const defaultRole = await prisma.role.findFirst({
        where: { businessId: ctx.business.id },
      });
      if (defaultRole) {
        await prisma.membership.create({
          data: {
            userId: newUser.id,
            businessId: ctx.business.id,
            roleId: defaultRole.id,
          },
        });
      }
    } catch (err) {
      console.warn("Could not create membership for new partner user:", err);
    }
  }

  await prisma.rentedMillSettings.upsert({
    where: { id: 1 },
    update: { partnerUserId: userId },
    create: { partnerUserId: userId },
  });

  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `পার্টনার (${name}) সফলভাবে তৈরি ও সংযুক্ত করা হয়েছে।` };
}

// ───────────────────────────── 2. পার্টি (কাস্টমার) ─────────────────────────────

export async function createRentedMillPartyAction(formData: FormData) {
  const { ctx } = await checkWriteAccess();

  const name = String(formData.get("name") || "").trim();
  const phone = String(formData.get("phone") || "").trim() || null;
  const address = String(formData.get("address") || "").trim() || null;
  const isSelfParty = formData.get("isSelfParty") === "true" || formData.get("isSelfParty") === "on";
  const openingBalance = parseFloat(String(formData.get("openingBalance") || "0")) || 0;
  const openingBags = parseSafeInt(formData.get("openingBags"), 0);
  const openingPaddyKg = parseSafeFloat(formData.get("openingPaddyKg"), 0);

  // returned, not thrown: a thrown message is hidden from the user in production
  if (!name) return { ok: false as const, message: "পার্টির নাম দেওয়া বাধ্যতামূলক।" };
  if (openingBalance < 0 || openingBags < 0 || openingPaddyKg < 0) return { ok: false as const, message: "প্রারম্ভিক হিসাব ঋণাত্মক হতে পারবে না।" };
  if (await prisma.rentedMillParty.findFirst({ where: { name, phone }, select: { id: true } })) {
    return { ok: false as const, message: "এই নাম ও মোবাইলের পার্টি আগে থেকেই আছে।" };
  }

  const party = await prisma.rentedMillParty.create({
    data: { name, phone, address, isSelfParty, openingBalance, openingBags, openingPaddyKg },
  });

  await logMill(ctx, "CREATE", "PARTY", party);
  revalidatePath("/rented-mill", "layout");
  return { ok: true as const, partyId: party.id, message: "পার্টি সফলভাবে যোগ করা হয়েছে।" };
}

// ───────────────────────────── 3. ধান ছাটাই বিল ─────────────────────────────

export async function createMillingBillAction(formData: FormData) {
  try {
    const { ctx, role } = await checkWriteAccess();

    let partyId = String(formData.get("partyId") || "").trim();
    const newPartyName = String(formData.get("newPartyName") || "").trim();

    if (!partyId && newPartyName) {
      const newParty = await prisma.rentedMillParty.create({
        data: {
          name: newPartyName,
          phone: String(formData.get("partyPhone") || "").trim() || null,
          address: String(formData.get("partyAddress") || "").trim() || null,
          isSelfParty: formData.get("isSelfParty") === "true",
        },
      });
      partyId = newParty.id;
    }

    if (!partyId) {
      return { ok: false as const, message: "পার্টি নির্বাচন করুন অথবা নতুন পার্টির নাম লিখুন।" };
    }

    const date = parseSafeDate(formData.get("date"));
    const paddyQuantity = parseSafeFloat(formData.get("paddyQuantity"), 0);
    const unit = String(formData.get("unit") || "বস্তা").trim() || "বস্তা";
    const millingRate = parseSafeFloat(formData.get("millingRate"), 0);
    const paidAmount = parseSafeFloat(formData.get("paidAmount"), 0);
    const notes = String(formData.get("notes") || "").trim() || null;

    if (paddyQuantity <= 0 || millingRate <= 0) {
      return { ok: false as const, message: "ধনের পরিমাণ এবং ছাটাই রেট ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const totalAmount = Math.round(paddyQuantity * millingRate);
    const dueAmount = Math.max(0, totalAmount - paidAmount);
    const status = role === "SUPER_ADMIN" ? "APPROVED" : "PENDING";

    const { code: billNo, record: logged } = await createWithUniqueCode(
      async () =>
        (await prisma.rentedMillBill.findMany({ select: { billNo: true } })).map((r) => r.billNo),
      "RMB-",
      (code) =>
        prisma.rentedMillBill.create({
          data: {
            billNo: code,
            partyId,
            date,
            paddyQuantity,
            unit,
            millingRate,
            totalAmount,
            paidAmount,
            dueAmount,
            status,
            notes,
            createdByName: ctx.user.name || (role === "ACCOUNTANT" ? "হিসাবরক্ষক" : "অ্যাডমিন"),
            createdByUserId: ctx.user.id,
          },
        })
    );

    await logMill(ctx, "CREATE", "MILLING_BILL", logged);
    revalidatePath("/rented-mill", "layout");
    return {
      ok: true as const,
      billNo,
      status,
      message:
        status === "PENDING"
          ? `বিল নং ${billNo} তাৎক্ষণিকভাবে হিসাবে যুক্ত হয়েছে এবং সুপার অ্যাডমিনের অনুমোদনের অপেক্ষায় রয়েছে।`
          : `বিল নং ${billNo} সফলভাবে তৈরি ও অনুমোদিত হয়েছে।`,
    };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "ছাটাই বিল সংরক্ষণ করতে সমস্যা হয়েছে।"),
    };
  }
}

export async function updateMillingBillAction(billId: string, formData: FormData) {
  try {
    const bill = await prisma.rentedMillBill.findUnique({
      where: { id: billId },
    });
    if (!bill) return { ok: false as const, message: "বিলটি পাওয়া যায়নি।" };
    if (bill.isSettled) {
      return {
        ok: false as const,
        message: "এই বিলটি ইতিমধ্যে লাভ-ক্ষতি নিষ্পত্তিতে অন্তর্ভুক্ত হয়েছে। সম্পাদনা করার পূর্বে সংশ্লিষ্ট নিষ্পত্তি রেকর্ড বাতিল করুন।",
      };
    }

    const { ctx } = await checkEditOrDeleteAccess(bill.status);

    const partyId = String(formData.get("partyId") || "").trim() || bill.partyId;
    const date = parseSafeDate(formData.get("date"), bill.date);
    const paddyQuantity = parseSafeFloat(formData.get("paddyQuantity"), 0);
    const unit = String(formData.get("unit") || "বস্তা").trim() || "বস্তা";
    const millingRate = parseSafeFloat(formData.get("millingRate"), 0);
    const paidAmount = parseSafeFloat(formData.get("paidAmount"), 0);
    const notes = String(formData.get("notes") || "").trim() || null;

    if (paddyQuantity <= 0 || millingRate <= 0) {
      return { ok: false as const, message: "ধনের পরিমাণ এবং ছাটাই রেট ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const totalAmount = Math.round(paddyQuantity * millingRate);
    const dueAmount = Math.max(0, totalAmount - paidAmount);

    const saved = await prisma.rentedMillBill.update({
      where: { id: billId },
      data: {
        partyId,
        date,
        paddyQuantity,
        unit,
        millingRate,
        totalAmount,
        paidAmount,
        dueAmount,
        notes,
      },
    });

    await logMill(ctx, "UPDATE", "MILLING_BILL", saved);
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: `বিল (${bill.billNo}) সফলভাবে হালনাগাদ করা হয়েছে।` };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "বিল হালনাগাদ করতে ব্যর্থ হয়েছে।"),
    };
  }
}

export async function deleteMillingBillAction(billId: string) {
  const bill = await prisma.rentedMillBill.findUnique({
    where: { id: billId },
  });
  if (!bill) throw new Error("বিলটি পাওয়া যায়নি।");
  if (bill.isSettled) {
    throw new Error("এই বিলটি লাভ-ক্ষতি নিষ্পত্তিতে অন্তর্ভুক্ত হয়েছে। মুছে ফেলার পূর্বে নিষ্পত্তি রেকর্ড বাতিল করুন।");
  }

  const { ctx } = await checkEditOrDeleteAccess(bill.status);

  await prisma.rentedMillBill.delete({
    where: { id: billId },
  });

  await logMill(ctx, "DELETE", "MILLING_BILL", bill);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `বিল (${bill.billNo}) সফলভাবে মুছে ফেলা হয়েছে।` };
}

// ───────────────────────────── 4. ভুষি ও কুঁড়া বিক্রয় ─────────────────────────────

export async function createByproductSaleAction(formData: FormData) {
  try {
    const { ctx, role } = await checkWriteAccess();

    const customerName = String(formData.get("customerName") || "").trim();
    const customerPhone = String(formData.get("customerPhone") || "").trim() || null;
    const productType = String(formData.get("productType") || "ভুষি").trim() || "ভুষি";
    const date = parseSafeDate(formData.get("date"));

    const quantity = parseSafeFloat(formData.get("quantity"), 0);
    const unit = String(formData.get("unit") || "কেজি").trim() || "কেজি";
    const rate = parseSafeFloat(formData.get("rate"), 0);
    const paidAmount = parseSafeFloat(formData.get("paidAmount"), 0);
    const notes = String(formData.get("notes") || "").trim() || null;

    if (!customerName) return { ok: false as const, message: "ক্রেতার নাম দেওয়া বাধ্যতামূলক।" };
    if (quantity <= 0 || rate <= 0) {
      return { ok: false as const, message: "পরিমাণ এবং দর ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const totalAmount = Math.round(quantity * rate);
    const dueAmount = Math.max(0, totalAmount - paidAmount);
    const status = role === "SUPER_ADMIN" ? "APPROVED" : "PENDING";

    const { code: invoiceNo, record: logged } = await createWithUniqueCode(
      async () =>
        (await prisma.rentedMillByproductSale.findMany({ select: { invoiceNo: true } })).map((r) => r.invoiceNo),
      "RBS-",
      (code) =>
        prisma.rentedMillByproductSale.create({
          data: {
            invoiceNo: code,
            customerName,
            customerPhone,
            productType,
            date,
            quantity,
            unit,
            rate,
            totalAmount,
            paidAmount,
            dueAmount,
            status,
            notes,
            createdByName: ctx.user.name || (role === "ACCOUNTANT" ? "হিসাবরক্ষক" : "অ্যাডমিন"),
            createdByUserId: ctx.user.id,
          },
        })
    );

    await logMill(ctx, "CREATE", "BYPRODUCT_SALE", logged);
    revalidatePath("/rented-mill", "layout");
    return {
      ok: true as const,
      invoiceNo,
      status,
      message:
        status === "PENDING"
          ? `ভুষি/কুঁড়া বিক্রয় (${invoiceNo}) তাৎক্ষণিকভাবে হিসাবে যুক্ত হয়েছে এবং অনুমোদনের অপেক্ষায় রয়েছে।`
          : `ভুষি/কুঁড়া বিক্রয় (${invoiceNo}) সফলভাবে সংরক্ষিত ও অনুমোদিত হয়েছে।`,
    };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "ভুষি/কুঁড়া বিক্রয় সংরক্ষণ করতে সমস্যা হয়েছে।"),
    };
  }
}

export async function updateByproductSaleAction(saleId: string, formData: FormData) {
  try {
    const sale = await prisma.rentedMillByproductSale.findUnique({
      where: { id: saleId },
    });
    if (!sale) return { ok: false as const, message: "বিক্রয় রেকর্ডটি পাওয়া যায়নি।" };
    if (sale.isSettled) {
      return {
        ok: false as const,
        message: "এই বিক্রয় রেকর্ডটি ইতিমধ্যে লাভ-ক্ষতি নিষ্পত্তিতে অন্তর্ভুক্ত হয়েছে। সম্পাদনা করার পূর্বে সংশ্লিষ্ট নিষ্পত্তি রেকর্ড বাতিল করুন।",
      };
    }

    const { ctx } = await checkEditOrDeleteAccess(sale.status);

    const customerName = String(formData.get("customerName") || "").trim() || sale.customerName;
    const customerPhone = String(formData.get("customerPhone") || "").trim() || null;
    const productType = String(formData.get("productType") || "ভুষি").trim() || "ভুষি";
    const date = parseSafeDate(formData.get("date"), sale.date);
    const quantity = parseSafeFloat(formData.get("quantity"), 0);
    const unit = String(formData.get("unit") || "কেজি").trim() || "কেজি";
    const rate = parseSafeFloat(formData.get("rate"), 0);
    const paidAmount = parseSafeFloat(formData.get("paidAmount"), 0);
    const notes = String(formData.get("notes") || "").trim() || null;

    if (quantity <= 0 || rate <= 0) {
      return { ok: false as const, message: "পরিমাণ এবং দর ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const totalAmount = Math.round(quantity * rate);
    const dueAmount = Math.max(0, totalAmount - paidAmount);

    const saved = await prisma.rentedMillByproductSale.update({
      where: { id: saleId },
      data: {
        customerName,
        customerPhone,
        productType,
        date,
        quantity,
        unit,
        rate,
        totalAmount,
        paidAmount,
        dueAmount,
        notes,
      },
    });

    await logMill(ctx, "UPDATE", "BYPRODUCT_SALE", saved);
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: `ভুষি/কুঁড়া বিক্রয় (${sale.invoiceNo}) সফলভাবে হালনাগাদ করা হয়েছে।` };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "ভুষি/কুঁড়া বিক্রয় হালনাগাদ করতে ব্যর্থ হয়েছে।"),
    };
  }
}

export async function deleteByproductSaleAction(saleId: string) {
  const sale = await prisma.rentedMillByproductSale.findUnique({
    where: { id: saleId },
  });
  if (!sale) throw new Error("বিক্রয় রেকর্ডটি পাওয়া যায়নি।");
  if (sale.isSettled) {
    throw new Error("এই বিক্রয় রেকর্ডটি লাভ-ক্ষতি নিষ্পত্তিতে অন্তর্ভুক্ত হয়েছে। মুছে ফেলার পূর্বে নিষ্পত্তি রেকর্ড বাতিল করুন।");
  }

  const { ctx } = await checkEditOrDeleteAccess(sale.status);

  await prisma.rentedMillByproductSale.delete({
    where: { id: saleId },
  });

  await logMill(ctx, "DELETE", "BYPRODUCT_SALE", sale);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `ভুষি/কুঁড়া বিক্রয় (${sale.invoiceNo}) সফলভাবে মুছে ফেলা হয়েছে।` };
}

// ───────────────────────────── 5. মিল ভাড়া ও যাবতীয় খরচ ─────────────────────────────

export async function createRentedMillExpenseAction(formData: FormData) {
  try {
    const { ctx, role } = await checkWriteAccess();

    const category =
      cleanCategory(String(formData.get("category") || formData.get("expenseCategory") || "")) || "অন্যান্য খরচ";
    const date = parseSafeDate(formData.get("date") || formData.get("expenseDate"));

    const rawAmount = formData.get("amount") || formData.get("expenseAmount") || "0";
    const amount = parseSafeFloat(rawAmount, 0);
    const description =
      String(formData.get("description") || formData.get("notes") || "").trim() || null;
    const paidTo = String(formData.get("paidTo") || "").trim() || null;

    if (amount <= 0) {
      return { ok: false as const, message: "খরচের পরিমাণ ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const status = role === "SUPER_ADMIN" ? "APPROVED" : "PENDING";

    const { code: expenseNo, record: logged } = await createWithUniqueCode(
      async () =>
        (await prisma.rentedMillExpense.findMany({ select: { expenseNo: true } })).map(
          (r) => r.expenseNo
        ),
      "RME-",
      (code) =>
        prisma.rentedMillExpense.create({
          data: {
            expenseNo: code,
            category,
            date,
            amount,
            description,
            paidTo,
            status,
            createdByName: ctx.user.name || (role === "ACCOUNTANT" ? "হিসাবরক্ষক" : "অ্যাডমিন"),
            createdByUserId: ctx.user.id,
          },
        })
    );

    await logMill(ctx, "CREATE", "EXPENSE", logged);
    revalidatePath("/rented-mill", "layout");
    return {
      ok: true as const,
      expenseNo,
      status,
      message:
        status === "PENDING"
          ? `খরচ এন্ট্রি (${expenseNo}) তাৎক্ষণিকভাবে হিসাবে যুক্ত হয়েছে এবং অনুমোদনের অপেক্ষায় রয়েছে।`
          : `খরচ এন্ট্রি (${expenseNo}) সফলভাবে সংরক্ষিত ও অনুমোদিত হয়েছে।`,
    };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "খরচ এন্ট্রি সংরক্ষণ করতে সমস্যা হয়েছে।"),
    };
  }
}

export type ExpenseBatchItem = { category: string; date: string; amount: string; paidTo: string; description: string };

/** Saves several expenses one by one: a row that fails is reported on its own and the others are still saved. */
export async function createRentedMillExpensesBatchAction(items: ExpenseBatchItem[]) {
  if (!Array.isArray(items) || items.length === 0) return { ok: false as const, message: "সংরক্ষণের জন্য কোনো এন্ট্রি নেই।", results: [] };
  if (items.length > 50) return { ok: false as const, message: "একবারে সর্বোচ্চ ৫০টি এন্ট্রি সংরক্ষণ করা যায়।", results: [] };
  const results: { ok: boolean; message: string }[] = [];
  for (const it of items) {
    const fd = new FormData();
    fd.set("category", String(it.category ?? ""));
    fd.set("date", String(it.date ?? ""));
    fd.set("amount", String(it.amount ?? ""));
    fd.set("paidTo", String(it.paidTo ?? ""));
    fd.set("description", String(it.description ?? ""));
    const r = await createRentedMillExpenseAction(fd);
    results.push({ ok: r.ok, message: r.message });
  }
  const saved = results.filter((r) => r.ok).length;
  return { ok: saved === results.length, message: saved === results.length ? `${saved}টি খরচ এন্ট্রি সংরক্ষিত হয়েছে।` : `${saved}টি সংরক্ষিত হয়েছে, ${results.length - saved}টিতে সমস্যা আছে।`, results };
}

export async function updateRentedMillExpenseAction(expenseId: string, formData: FormData) {
  try {
    const expense = await prisma.rentedMillExpense.findUnique({
      where: { id: expenseId },
    });
    if (!expense) return { ok: false as const, message: "খরচ রেকর্ডটি পাওয়া যায়নি।" };
    if (expense.isSettled) {
      return {
        ok: false as const,
        message: "এই খরচ এন্ট্রিটি ইতিমধ্যে লাভ-ক্ষতি নিষ্পত্তিতে অন্তর্ভুক্ত হয়েছে। সম্পাদনা করার পূর্বে সংশ্লিষ্ট নিষ্পত্তি রেকর্ড বাতিল করুন।",
      };
    }

    const { ctx } = await checkEditOrDeleteAccess(expense.status);

    const category = cleanCategory(
      String(formData.get("category") || formData.get("expenseCategory") || "").trim() || expense.category
    );
    const date = parseSafeDate(formData.get("date") || formData.get("expenseDate"), expense.date);
    const rawAmount = formData.get("amount") || formData.get("expenseAmount") || "0";
    const amount = parseSafeFloat(rawAmount, 0);
    const description =
      String(formData.get("description") || formData.get("notes") || "").trim() || null;
    const paidTo = String(formData.get("paidTo") || "").trim() || null;

    if (amount <= 0) {
      return { ok: false as const, message: "খরচের পরিমাণ ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const saved = await prisma.rentedMillExpense.update({
      where: { id: expenseId },
      data: {
        category,
        date,
        amount,
        description,
        paidTo,
      },
    });

    await logMill(ctx, "UPDATE", "EXPENSE", saved);
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: `খরচ এন্ট্রি (${expense.expenseNo}) সফলভাবে হালনাগাদ করা হয়েছে।` };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "খরচ এন্ট্রি হালনাগাদ করতে ব্যর্থ হয়েছে।"),
    };
  }
}

export async function deleteRentedMillExpenseAction(expenseId: string) {
  const expense = await prisma.rentedMillExpense.findUnique({
    where: { id: expenseId },
  });
  if (!expense) throw new Error("খরচ রেকর্ডটি পাওয়া যায়নি।");
  if (expense.isSettled) {
    throw new Error("এই খরচ এন্ট্রিটি লাভ-ক্ষতি নিষ্পত্তিতে অন্তর্ভুক্ত হয়েছে। মুছে ফেলার পূর্বে নিষ্পত্তি রেকর্ড বাতিল করুন।");
  }

  const { ctx } = await checkEditOrDeleteAccess(expense.status);

  await prisma.rentedMillExpense.delete({
    where: { id: expenseId },
  });

  await logMill(ctx, "DELETE", "EXPENSE", expense);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `খরচ এন্ট্রি (${expense.expenseNo}) সফলভাবে মুছে ফেলা হয়েছে।` };
}

// ───────────────────────────── 6. পার্টির বকেয়া আদায় / পেমেন্ট ─────────────────────────────

export async function createPartyPaymentAction(formData: FormData) {
  try {
    const { ctx, role } = await checkWriteAccess();

    const partyId = String(formData.get("partyId") || "").trim();
    if (!partyId) return { ok: false as const, message: "পার্টি নির্বাচন করা বাধ্যতামূলক।" };

    const date = parseSafeDate(formData.get("date"));
    const amount = parseSafeFloat(formData.get("amount"), 0);
    const paymentMethod = String(formData.get("paymentMethod") || "নগদ").trim() || "নগদ";
    const notes = String(formData.get("notes") || "").trim() || null;

    if (amount <= 0) return { ok: false as const, message: "আদায়ের পরিমাণ ০ এর চেয়ে বেশি হতে হবে।" };

    const status = role === "SUPER_ADMIN" ? "APPROVED" : "PENDING";

    const { code: receiptNo, record: logged } = await createWithUniqueCode(
      async () =>
        (await prisma.rentedMillPayment.findMany({ select: { receiptNo: true } })).map(
          (r) => r.receiptNo
        ),
      "RMR-",
      (code) =>
        prisma.rentedMillPayment.create({
          data: {
            receiptNo: code,
            partyId,
            date,
            amount,
            paymentMethod,
            status,
            notes,
            createdByName: ctx.user.name || (role === "ACCOUNTANT" ? "হিসাবরক্ষক" : "অ্যাডমিন"),
            createdByUserId: ctx.user.id,
          },
        })
    );

    await logMill(ctx, "CREATE", "PAYMENT", logged);
    revalidatePath("/rented-mill", "layout");
    return {
      ok: true as const,
      receiptNo,
      status,
      message:
        status === "PENDING"
          ? `টাকা গ্রহণ রশিদ (${receiptNo}) তাৎক্ষণিকভাবে হিসাবে যুক্ত হয়েছে এবং অনুমোদনের অপেক্ষায় রয়েছে।`
          : `টাকা গ্রহণ রশিদ (${receiptNo}) সফলভাবে সংরক্ষিত ও অনুমোদিত হয়েছে।`,
    };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "ক্যাশ গ্রহণ সংরক্ষণ করতে সমস্যা হয়েছে।"),
    };
  }
}

export async function updatePartyPaymentAction(paymentId: string, formData: FormData) {
  try {
    const payment = await prisma.rentedMillPayment.findUnique({
      where: { id: paymentId },
    });
    if (!payment) return { ok: false as const, message: "পেমেন্ট রেকর্ডটি পাওয়া যায়নি।" };

    const { ctx } = await checkEditOrDeleteAccess(payment.status);

    const partyId = String(formData.get("partyId") || "").trim() || payment.partyId;
    const date = parseSafeDate(formData.get("date"), payment.date);
    const amount = parseSafeFloat(formData.get("amount"), 0);
    const paymentMethod = String(formData.get("paymentMethod") || "নগদ").trim() || "নগদ";
    const notes = String(formData.get("notes") || "").trim() || null;

    if (amount <= 0) return { ok: false as const, message: "আদায়ের পরিমাণ ০ এর চেয়ে বেশি হতে হবে।" };

    const saved = await prisma.rentedMillPayment.update({
      where: { id: paymentId },
      data: {
        partyId,
        date,
        amount,
        paymentMethod,
        notes,
      },
    });

    await logMill(ctx, "UPDATE", "PAYMENT", saved);
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: `টাকা গ্রহণ রশিদ (${payment.receiptNo}) সফলভাবে হালনাগাদ করা হয়েছে।` };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "পেমেন্ট হালনাগাদ করতে ব্যর্থ হয়েছে।"),
    };
  }
}

export async function deletePartyPaymentAction(paymentId: string) {
  const payment = await prisma.rentedMillPayment.findUnique({
    where: { id: paymentId },
  });
  if (!payment) throw new Error("পেমেন্ট রেকর্ডটি পাওয়া যায়নি।");

  const { ctx } = await checkEditOrDeleteAccess(payment.status);

  await prisma.rentedMillPayment.delete({
    where: { id: paymentId },
  });

  await logMill(ctx, "DELETE", "PAYMENT", payment);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `পেমেন্ট রেকর্ড (${payment.receiptNo}) সফলভাবে মুছে ফেলা হয়েছে।` };
}

// ───────────────────────────── 7. দৈনিক ধান প্রাপ্তি ─────────────────────────────

export async function createPaddyReceiptAction(formData: FormData) {
  try {
    const { ctx, role } = await checkWriteAccess();

    let partyId = String(formData.get("partyId") || "").trim();
    const newPartyName = String(formData.get("newPartyName") || "").trim();

    if (!partyId && newPartyName) {
      const newParty = await prisma.rentedMillParty.create({
        data: {
          name: newPartyName,
          phone: String(formData.get("partyPhone") || "").trim() || null,
          address: String(formData.get("partyAddress") || "").trim() || null,
          isSelfParty: formData.get("isSelfParty") === "true",
        },
      });
      partyId = newParty.id;
    }

    if (!partyId) {
      return { ok: false as const, message: "পার্টি নির্বাচন করুন অথবা নতুন পার্টির নাম লিখুন।" };
    }

    const date = parseSafeDate(formData.get("date"));
    const receiptTime = String(formData.get("receiptTime") || "").trim() || null;
    const paddyName = String(formData.get("paddyName") || "ব্রি-২৮").trim() || "ব্রি-২৮";

    const juteBags = parseSafeInt(formData.get("juteBags"), 0);
    const plasticBags = parseSafeInt(formData.get("plasticBags"), 0);
    let bagsCount = parseSafeInt(formData.get("bagsCount"), 0);
    if (juteBags > 0 || plasticBags > 0) {
      bagsCount = juteBags + plasticBags;
    }

    const sklWeight = parseSafeFloat(formData.get("sklWeight") || formData.get("grossSkl"), 0);

    // Dhalta calculation: Jute 1.5kg, Plastic 0.5kg (or manual override)
    const autoDhalta = Number((juteBags * 1.5 + plasticBags * 0.5).toFixed(2));
    const rawDhalta = formData.get("dhaltaKg");
    const dhaltaKg =
      rawDhalta !== null && String(rawDhalta).trim() !== ""
        ? parseSafeFloat(rawDhalta, 0)
        : autoDhalta;

    // Net SKL = Gross SKL - Total Dhalta
    const netSklKg = Math.max(0, Number((sklWeight - dhaltaKg).toFixed(2)));

    // Standard 75kg bags = Net SKL / 75
    const standardBags75kg = Number((netSklKg / 75).toFixed(2));

    // Milling/Dryer rate per standard 75kg bag
    const ratePerStandardBag = parseSafeFloat(formData.get("ratePerStandardBag") || "100", 0);
    const totalBillAmount = Math.round(standardBags75kg * ratePerStandardBag);

    const notes = String(formData.get("notes") || "").trim() || null;

    if (sklWeight <= 0) {
      return { ok: false as const, message: "স্কেল ওজন (কেজি) ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const status = role === "SUPER_ADMIN" ? "APPROVED" : "PENDING";

    const { code: receiptNo, record: logged } = await createWithUniqueCode(
      async () =>
        (await prisma.rentedMillPaddyReceipt.findMany({ select: { receiptNo: true } })).map(
          (r) => r.receiptNo
        ),
      "RPR-",
      (code) =>
        prisma.rentedMillPaddyReceipt.create({
          data: {
            receiptNo: code,
            partyId,
            date,
            receiptTime,
            paddyName,
            juteBags,
            plasticBags,
            bagsCount,
            sklWeight,
            dhaltaKg,
            netSklKg,
            standardBags75kg,
            ratePerStandardBag,
            totalBillAmount,
            status,
            notes,
            createdByName: ctx.user.name || (role === "ACCOUNTANT" ? "হিসাবরক্ষক" : "অ্যাডমিন"),
            createdByUserId: ctx.user.id,
          },
        })
    );

    await logMill(ctx, "CREATE", "PADDY_RECEIPT", logged);
    revalidatePath("/rented-mill", "layout");
    return {
      ok: true as const,
      receiptNo,
      status,
      message:
        status === "PENDING"
          ? `ধান প্রাপ্তি রশিদ (${receiptNo}) তাৎক্ষণিকভাবে হিসাবে যুক্ত হয়েছে এবং অনুমোদনের অপেক্ষায় রয়েছে।`
          : `ধান প্রাপ্তি রশিদ (${receiptNo}) সফলভাবে সংরক্ষিত ও অনুমোদিত হয়েছে।`,
    };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "ধান প্রাপ্তি সংরক্ষণ করতে সমস্যা হয়েছে।"),
    };
  }
}

export async function updatePaddyReceiptAction(receiptId: string, formData: FormData) {
  try {
    const receipt = await prisma.rentedMillPaddyReceipt.findUnique({
      where: { id: receiptId },
    });
    if (!receipt) return { ok: false as const, message: "ধান প্রাপ্তি রেকর্ডটি পাওয়া যায়নি।" };
    if (receipt.isSettled) {
      return {
        ok: false as const,
        message: "এই ধান প্রাপ্তি রশিদটি ইতিমধ্যে লাভ-ক্ষতি নিষ্পত্তিতে অন্তর্ভুক্ত হয়েছে। সম্পাদনা করার পূর্বে সংশ্লিষ্ট নিষ্পত্তি রেকর্ড বাতিল করুন।",
      };
    }

    const { ctx } = await checkEditOrDeleteAccess(receipt.status);

    const partyId = String(formData.get("partyId") || "").trim() || receipt.partyId;
    const date = parseSafeDate(formData.get("date"), receipt.date);
    const receiptTime = String(formData.get("receiptTime") || "").trim() || receipt.receiptTime;
    const paddyName = String(formData.get("paddyName") || "").trim() || receipt.paddyName;

    const juteBags = parseSafeInt(formData.get("juteBags"), 0);
    const plasticBags = parseSafeInt(formData.get("plasticBags"), 0);
    const bagsCount = juteBags + plasticBags;
    const sklWeight = parseSafeFloat(formData.get("sklWeight"), 0);

    if (sklWeight <= 0) {
      return { ok: false as const, message: "স্কেল ওজন (কেজি) ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const rawDhalta = formData.get("dhaltaKg");
    let dhaltaKg =
      rawDhalta !== null && String(rawDhalta).trim() !== ""
        ? parseSafeFloat(rawDhalta, -1)
        : -1;
    if (dhaltaKg < 0) {
      dhaltaKg = Number((juteBags * 1.5 + plasticBags * 0.5).toFixed(2));
    }

    const netSklKg = Math.max(0, Number((sklWeight - dhaltaKg).toFixed(2)));
    const standardBags75kg = Number((netSklKg / 75).toFixed(2));
    const ratePerStandardBag = parseSafeFloat(formData.get("ratePerStandardBag") || "100", 0);
    const totalBillAmount = Math.round(standardBags75kg * ratePerStandardBag);
    const notes = String(formData.get("notes") || "").trim() || null;

    const saved = await prisma.rentedMillPaddyReceipt.update({
      where: { id: receiptId },
      data: {
        partyId,
        date,
        receiptTime,
        paddyName,
        juteBags,
        plasticBags,
        bagsCount,
        sklWeight,
        dhaltaKg,
        netSklKg,
        standardBags75kg,
        ratePerStandardBag,
        totalBillAmount,
        notes,
      },
    });

    await logMill(ctx, "UPDATE", "PADDY_RECEIPT", saved);
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: `ধান প্রাপ্তি রশিদ (${receipt.receiptNo}) সফলভাবে হালনাগাদ করা হয়েছে।` };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "ধান প্রাপ্তি হালনাগাদ করতে ব্যর্থ হয়েছে।"),
    };
  }
}

export async function deletePaddyReceiptAction(receiptId: string) {
  const receipt = await prisma.rentedMillPaddyReceipt.findUnique({
    where: { id: receiptId },
  });
  if (!receipt) throw new Error("ধান প্রাপ্তি রেকর্ডটি পাওয়া যায়নি।");
  if (receipt.isSettled) {
    throw new Error("এই ধান প্রাপ্তি রশিদটি লাভ-ক্ষতি নিষ্পত্তিতে অন্তর্ভুক্ত হয়েছে। মুছে ফেলার পূর্বে নিষ্পত্তি রেকর্ড বাতিল করুন।");
  }

  const { ctx } = await checkEditOrDeleteAccess(receipt.status);

  await prisma.rentedMillPaddyReceipt.delete({
    where: { id: receiptId },
  });

  await logMill(ctx, "DELETE", "PADDY_RECEIPT", receipt);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `ধান প্রাপ্তি রেকর্ড (${receipt.receiptNo}) সফলভাবে মুছে ফেলা হয়েছে।` };
}

// ───────────────────────────── 8. দৈনিক ডায়ার ও ছাটাই ─────────────────────────────

export async function createDryerMillingAction(formData: FormData) {
  try {
    const { ctx, role } = await checkWriteAccess();

    const partyId = String(formData.get("partyId") || "").trim();
    if (!partyId) return { ok: false as const, message: "পার্টি নির্বাচন করা বাধ্যতামূলক।" };

    const date = parseSafeDate(formData.get("date"));
    const dryerNo = String(formData.get("dryerNo") || "ডায়ার-১").trim() || "ডায়ার-১";
    const usedBags = parseSafeFloat(formData.get("usedBags"), 0);
    const milledKg = parseSafeFloat(formData.get("milledKg"), 0);
    const notes = String(formData.get("notes") || "").trim() || null;

    if (usedBags <= 0 && milledKg <= 0) {
      return { ok: false as const, message: "ব্যবহৃত বস্তা বা ছাটাইকৃত কেজি ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const status = role === "SUPER_ADMIN" ? "APPROVED" : "PENDING";

    const { code: entryNo, record: logged } = await createWithUniqueCode(
      async () =>
        (await prisma.rentedMillDryerMilling.findMany({ select: { entryNo: true } })).map(
          (r) => r.entryNo
        ),
      "RDM-",
      (code) =>
        prisma.rentedMillDryerMilling.create({
          data: {
            entryNo: code,
            partyId,
            date,
            dryerNo,
            usedBags,
            milledKg,
            status,
            notes,
            createdByName: ctx.user.name || (role === "ACCOUNTANT" ? "হিসাবরক্ষক" : "অ্যাডমিন"),
            createdByUserId: ctx.user.id,
          },
        })
    );

    await logMill(ctx, "CREATE", "DRYER_MILLING", logged);
    revalidatePath("/rented-mill", "layout");
    return {
      ok: true as const,
      entryNo,
      status,
      message:
        status === "PENDING"
          ? `ডায়ার / ছাটাই এন্ট্রি (${entryNo}) তাৎক্ষণিকভাবে হিসাবে যুক্ত হয়েছে এবং অনুমোদনের অপেক্ষায় রয়েছে।`
          : `ডায়ার / ছাটাই এন্ট্রি (${entryNo}) সফলভাবে সংরক্ষিত ও অনুমোদিত হয়েছে।`,
    };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "ডায়ার ছাটাই সংরক্ষণ করতে সমস্যা হয়েছে।"),
    };
  }
}

export async function updateDryerMillingAction(entryId: string, formData: FormData) {
  try {
    const entry = await prisma.rentedMillDryerMilling.findUnique({
      where: { id: entryId },
    });
    if (!entry) return { ok: false as const, message: "ডায়ার / ছাটাই রেকর্ডটি পাওয়া যায়নি।" };

    const { ctx } = await checkEditOrDeleteAccess(entry.status);

    const partyId = String(formData.get("partyId") || "").trim() || entry.partyId;
    const date = parseSafeDate(formData.get("date"), entry.date);
    const dryerNo = String(formData.get("dryerNo") || "").trim() || entry.dryerNo;
    const usedBags = parseSafeFloat(formData.get("usedBags"), 0);
    const milledKg = parseSafeFloat(formData.get("milledKg"), 0);
    const notes = String(formData.get("notes") || "").trim() || null;

    if (usedBags <= 0 && milledKg <= 0) {
      return { ok: false as const, message: "ব্যবহৃত বস্তা বা ছাটাইকৃত কেজি ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const saved = await prisma.rentedMillDryerMilling.update({
      where: { id: entryId },
      data: {
        partyId,
        date,
        dryerNo,
        usedBags,
        milledKg,
        notes,
      },
    });

    await logMill(ctx, "UPDATE", "DRYER_MILLING", saved);
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: `ডায়ার / ছাটাই এন্ট্রি (${entry.entryNo}) সফলভাবে হালনাগাদ করা হয়েছে।` };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "ডায়ার / ছাটাই হালনাগাদ করতে ব্যর্থ হয়েছে।"),
    };
  }
}

export async function deleteDryerMillingAction(entryId: string) {
  const entry = await prisma.rentedMillDryerMilling.findUnique({
    where: { id: entryId },
  });
  if (!entry) throw new Error("ডায়ার / ছাটাই রেকর্ডটি পাওয়া যায়নি।");

  const { ctx } = await checkEditOrDeleteAccess(entry.status);

  await prisma.rentedMillDryerMilling.delete({
    where: { id: entryId },
  });

  await logMill(ctx, "DELETE", "DRYER_MILLING", entry);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `ডায়ার / ছাটাই রেকর্ড (${entry.entryNo}) সফলভাবে মুছে ফেলা হয়েছে।` };
}

// ───────────────────────────── 9. যাচাই ও অনুমোদন (Approve / Reject) ─────────────────────────────

export async function approveRentedMillEntryAction({
  type,
  id,
}: {
  type: "PAYMENT" | "EXPENSE" | "PADDY_RECEIPT" | "DRYER_MILLING" | "MILLING_BILL" | "BYPRODUCT_SALE" | "FUND_TRANSACTION";
  id: string;
}) {
  try {
    const { ctx } = await checkAdminAccess();
    let row: Parameters<typeof logMill>[3];

    if (type === "PAYMENT") {
      row = await prisma.rentedMillPayment.update({ where: { id }, data: { status: "APPROVED" } });
    } else if (type === "EXPENSE") {
      row = await prisma.rentedMillExpense.update({ where: { id }, data: { status: "APPROVED" } });
    } else if (type === "PADDY_RECEIPT") {
      row = await prisma.rentedMillPaddyReceipt.update({ where: { id }, data: { status: "APPROVED" } });
    } else if (type === "DRYER_MILLING") {
      row = await prisma.rentedMillDryerMilling.update({ where: { id }, data: { status: "APPROVED" } });
    } else if (type === "MILLING_BILL") {
      row = await prisma.rentedMillBill.update({ where: { id }, data: { status: "APPROVED" } });
    } else if (type === "BYPRODUCT_SALE") {
      row = await prisma.rentedMillByproductSale.update({ where: { id }, data: { status: "APPROVED" } });
    } else if (type === "FUND_TRANSACTION") {
      const tx = await prisma.rentedMillFundTransaction.findUnique({ where: { id } });
      if (!tx) return { ok: false as const, message: "তহবিল এন্ট্রি পাওয়া যায়নি।" };
      row = await prisma.rentedMillFundTransaction.update({
        where: { id },
        data: {
          status: "APPROVED",
          approvedByName: ctx.user.name,
          approvedByUserId: ctx.user.id,
          approvedAt: new Date(),
        },
      });
      if (tx.bankAccountId) {
        await recomputeBankBalance(tx.bankAccountId);
      }
    } else {
      return { ok: false as const, message: "অকার্যকর এন্ট্রি ধরণ।" };
    }

    await logMill(ctx, "UPDATE", type, row, { action: "APPROVE" });
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: "এন্ট্রিটি সফলভাবে অনুমোদন করা হয়েছে।" };
  } catch (err) {
    return { ok: false as const, message: extractActionError(err, "অনুমোদন ব্যর্থ হয়েছে।") };
  }
}

/** Opens an approved (unsettled) entry for correction: it goes back to PENDING and is approved again afterwards. */
export async function unlockRentedMillEntryAction({ type, id }: { type: RentedMillEntryType; id: string }) {
  try {
    const { ctx, role } = await checkWriteAccess();
    if (role !== "SUPER_ADMIN") throw new ForbiddenError(UNLOCK_DENIED_MESSAGE);
    const models = {
      PAYMENT: prisma.rentedMillPayment,
      EXPENSE: prisma.rentedMillExpense,
      PADDY_RECEIPT: prisma.rentedMillPaddyReceipt,
      DRYER_MILLING: prisma.rentedMillDryerMilling,
      MILLING_BILL: prisma.rentedMillBill,
      BYPRODUCT_SALE: prisma.rentedMillByproductSale,
      FUND_TRANSACTION: prisma.rentedMillFundTransaction,
    } as unknown as Record<RentedMillEntryType, { findUnique(a: { where: { id: string } }): Promise<{ isSettled?: boolean } | null>; update(a: { where: { id: string }; data: { status: string } }): Promise<unknown> }>;
    const model = models[type];
    const row = model ? await model.findUnique({ where: { id } }) : null;
    if (!row) return { ok: false as const, message: "এন্ট্রি পাওয়া যায়নি।" };
    if (row.isSettled) return { ok: false as const, message: "এন্ট্রিটি লাভ-ক্ষতি নিষ্পত্তিতে আছে — আগে নিষ্পত্তি বাতিল করুন।" };
    const opened = await model.update({ where: { id }, data: { status: "PENDING" } });
    await logMill(ctx, "UPDATE", type, opened as Parameters<typeof logMill>[3], { action: "UNLOCK" });
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: "লক খোলা হয়েছে — সংশোধন করে আবার অনুমোদন দিন।" };
  } catch (err) {
    return { ok: false as const, message: extractActionError(err, "লক খোলা যায়নি।") };
  }
}

export async function rejectRentedMillEntryAction({
  type,
  id,
}: {
  type: "PAYMENT" | "EXPENSE" | "PADDY_RECEIPT" | "DRYER_MILLING" | "MILLING_BILL" | "BYPRODUCT_SALE" | "FUND_TRANSACTION";
  id: string;
}) {
  try {
    const { ctx } = await checkAdminAccess();
    let row: Parameters<typeof logMill>[3];

    if (type === "PAYMENT") {
      row = await prisma.rentedMillPayment.update({ where: { id }, data: { status: "REJECTED" } });
    } else if (type === "EXPENSE") {
      row = await prisma.rentedMillExpense.update({ where: { id }, data: { status: "REJECTED" } });
    } else if (type === "PADDY_RECEIPT") {
      row = await prisma.rentedMillPaddyReceipt.update({ where: { id }, data: { status: "REJECTED" } });
    } else if (type === "DRYER_MILLING") {
      row = await prisma.rentedMillDryerMilling.update({ where: { id }, data: { status: "REJECTED" } });
    } else if (type === "MILLING_BILL") {
      row = await prisma.rentedMillBill.update({ where: { id }, data: { status: "REJECTED" } });
    } else if (type === "BYPRODUCT_SALE") {
      row = await prisma.rentedMillByproductSale.update({ where: { id }, data: { status: "REJECTED" } });
    } else if (type === "FUND_TRANSACTION") {
      const tx = await prisma.rentedMillFundTransaction.findUnique({ where: { id } });
      row = await prisma.rentedMillFundTransaction.update({ where: { id }, data: { status: "REJECTED" } });
      if (tx?.bankAccountId) {
        await recomputeBankBalance(tx.bankAccountId);
      }
    } else {
      return { ok: false as const, message: "অকার্যকর এন্ট্রি ধরণ।" };
    }

    await logMill(ctx, "UPDATE", type, row, { action: "REJECT" });
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: "এন্ট্রিটি বাতিল করা হয়েছে।" };
  } catch (err) {
    return { ok: false as const, message: extractActionError(err, "বাতিল ব্যর্থ হয়েছে।") };
  }
}

// ───────────────────────────── ৭. লাভ-ক্ষতি ও ৫০:৫০ নিষ্পত্তি (Settlement) ─────────────────────────────

export async function createSettlementAction(formData: FormData) {
  const { ctx } = await checkAdminAccess();

  const fromDateStr = String(formData.get("fromDate") || "").trim();
  const toDateStr = String(formData.get("toDate") || "").trim();
  const notes = String(formData.get("notes") || "").trim() || null;

  if (!fromDateStr || !toDateStr) {
    throw new Error("শুরুর তারিখ এবং শেষ তারিখ নির্বাচন করা আবশ্যক।");
  }

  const fromDate = new Date(`${fromDateStr}T00:00:00`);
  const toDate = new Date(`${toDateStr}T23:59:59`);

  if (fromDate > toDate) {
    throw new Error("শুরুর তারিখ অবশ্যই শেষ তারিখের চেয়ে পূর্বে হতে হবে।");
  }

  const settings = await getRentedMillSettings();

  // Fetch unsettled transactions in range (APPROVED and PENDING)
  const [paddyReceipts, bills, byproductSales, expenses] = await Promise.all([
    prisma.rentedMillPaddyReceipt.findMany({
      where: {
        date: { gte: fromDate, lte: toDate },
        status: { in: ["APPROVED", "PENDING"] },
        isSettled: false,
        totalBillAmount: { gt: 0 },
      },
      select: { id: true, totalBillAmount: true },
    }),
    prisma.rentedMillBill.findMany({
      where: {
        date: { gte: fromDate, lte: toDate },
        status: { in: ["APPROVED", "PENDING"] },
        isSettled: false,
      },
      select: { id: true, totalAmount: true },
    }),
    prisma.rentedMillByproductSale.findMany({
      where: {
        date: { gte: fromDate, lte: toDate },
        status: { in: ["APPROVED", "PENDING"] },
        isSettled: false,
      },
      select: { id: true, totalAmount: true },
    }),
    prisma.rentedMillExpense.findMany({
      where: {
        date: { gte: fromDate, lte: toDate },
        status: { in: ["APPROVED", "PENDING"] },
        isSettled: false,
      },
      select: { id: true, category: true, amount: true },
    }),
  ]);

  const totalEntries = paddyReceipts.length + bills.length + byproductSales.length + expenses.length;
  if (totalEntries === 0) {
    throw new Error("নির্বাচিত তারিখের মধ্যে নিষ্পত্তির মতো কোনো অনিষ্পত্তিকৃত লেনদেন পাওয়া যায়নি।");
  }

  const totalMillingIncome =
    paddyReceipts.reduce((sum, r) => sum + r.totalBillAmount, 0) +
    bills.reduce((sum, b) => sum + b.totalAmount, 0);

  const totalByproductIncome = byproductSales.reduce((sum, s) => sum + s.totalAmount, 0);
  const totalIncome = totalMillingIncome + totalByproductIncome;

  const totalRentExpense = expenses
    .filter((e) => e.category === "মাসিক মিল ভাড়া")
    .reduce((sum, e) => sum + e.amount, 0);

  const totalOtherExpense = expenses
    .filter((e) => e.category !== "মাসিক মিল ভাড়া")
    .reduce((sum, e) => sum + e.amount, 0);

  const totalExpense = totalRentExpense + totalOtherExpense;
  const netProfit = totalIncome - totalExpense;

  const p1Share = settings.partner1Share || 50;
  const p2Share = settings.partner2Share || 50;
  const partner1Amount = Math.round((netProfit * p1Share) / 100);
  const partner2Amount = Math.round((netProfit * p2Share) / 100);

  const existingSettlementNos = (
    await prisma.rentedMillSettlement.findMany({ select: { settlementNo: true } })
  ).map((r) => r.settlementNo);

  const { record: settlement } = await createWithUniqueCode(
    async () => existingSettlementNos,
    "RMS-",
    (settlementNo) =>
      prisma.$transaction(async (tx) => {
        const s = await tx.rentedMillSettlement.create({
          data: {
            settlementNo,
            fromDate,
            toDate,
            totalMillingIncome,
            totalByproductIncome,
            totalIncome,
            totalRentExpense,
            totalOtherExpense,
            totalExpense,
            netProfit,
            partner1Name: settings.partner1Name || "নাহিদ হাসান",
            partner1Share: p1Share,
            partner1Amount,
            partner2Name: settings.partner2Name || "পার্টনার",
            partner2Share: p2Share,
            partner2Amount,
            status: "SETTLED",
            notes,
            settledByName: ctx.user.name || "অ্যাডমিন",
            settledByUserId: ctx.user.id,
          },
        });

        if (paddyReceipts.length > 0) {
          await tx.rentedMillPaddyReceipt.updateMany({
            where: { id: { in: paddyReceipts.map((r) => r.id) } },
            data: { settlementId: s.id, isSettled: true, status: "APPROVED" },
          });
        }

        if (bills.length > 0) {
          await tx.rentedMillBill.updateMany({
            where: { id: { in: bills.map((b) => b.id) } },
            data: { settlementId: s.id, isSettled: true, status: "APPROVED" },
          });
        }

        if (byproductSales.length > 0) {
          await tx.rentedMillByproductSale.updateMany({
            where: { id: { in: byproductSales.map((s) => s.id) } },
            data: { settlementId: s.id, isSettled: true, status: "APPROVED" },
          });
        }

        if (expenses.length > 0) {
          await tx.rentedMillExpense.updateMany({
            where: { id: { in: expenses.map((e) => e.id) } },
            data: { settlementId: s.id, isSettled: true, status: "APPROVED" },
          });
        }

        return s;
      })
  );

  await logMill(ctx, "CREATE", "SETTLEMENT", { id: settlement.id, settlementNo: settlement.settlementNo, amount: settlement.netProfit });
  revalidatePath("/rented-mill", "layout");
  return {
    ok: true,
    settlementNo: settlement.settlementNo,
    message: `${settlement.settlementNo} নং মেয়াদের লাভ-ক্ষতি ও ৫০:৫০ বণ্টন সফলভাবে চূড়ান্ত নিষ্পত্তি করা হয়েছে।`,
  };
}

export async function deleteSettlementAction(settlementId: string) {
  const { ctx } = await checkAdminAccess();

  const removed = await prisma.$transaction(async (tx) => {
    await tx.rentedMillPaddyReceipt.updateMany({
      where: { settlementId },
      data: { settlementId: null, isSettled: false },
    });
    await tx.rentedMillBill.updateMany({
      where: { settlementId },
      data: { settlementId: null, isSettled: false },
    });
    await tx.rentedMillByproductSale.updateMany({
      where: { settlementId },
      data: { settlementId: null, isSettled: false },
    });
    await tx.rentedMillExpense.updateMany({
      where: { settlementId },
      data: { settlementId: null, isSettled: false },
    });
    return tx.rentedMillSettlement.delete({
      where: { id: settlementId },
    });
  });

  await logMill(ctx, "DELETE", "SETTLEMENT", { id: removed.id, settlementNo: removed.settlementNo, amount: removed.netProfit });
  revalidatePath("/rented-mill", "layout");
  return {
    ok: true,
    message: "নিষ্পত্তি রেকর্ডটি বাতিল করা হয়েছে এবং সংশ্লিষ্ট লেনদেনগুলো পুনরায় অনিষ্পত্তিকৃত অবস্থায় ফেরত নেওয়া হয়েছে।",
  };
}

// ───────────────────────────── ১০. ব্যাংক ও মালিকদের মূলধন / তহবিল লেনদেন ─────────────────────────────

export async function recomputeBankBalance(bankAccountId: string) {
  const bank = await prisma.rentedMillBankAccount.findUnique({
    where: { id: bankAccountId },
    select: { openingBalance: true },
  });
  if (!bank) return 0;

  const txs = await prisma.rentedMillFundTransaction.findMany({
    where: { bankAccountId, status: { in: ["APPROVED", "PENDING"] } },
    select: { partyType: true, transactionType: true, medium: true, amount: true },
  });

  let balance = bank.openingBalance;
  for (const t of txs) {
    const isBankInflow =
      (t.partyType === "BANK" && t.transactionType === "DEPOSIT") ||
      ((t.partyType === "OWNER_1" || t.partyType === "OWNER_2") && t.medium === "BANK" && t.transactionType === "DEPOSIT");
    const isBankOutflow =
      (t.partyType === "BANK" && t.transactionType === "WITHDRAW") ||
      ((t.partyType === "OWNER_1" || t.partyType === "OWNER_2") && t.medium === "BANK" && t.transactionType === "WITHDRAW");

    if (isBankInflow) balance += t.amount;
    else if (isBankOutflow) balance -= t.amount;
  }

  await prisma.rentedMillBankAccount.update({
    where: { id: bankAccountId },
    data: { currentBalance: balance },
  });

  return balance;
}

export async function createRentedMillBankAccountAction(formData: FormData) {
  const { ctx } = await checkWriteAccess();
  const bankName = String(formData.get("bankName") || "").trim();
  const accountName = String(formData.get("accountName") || "").trim() || null;
  const accountNumber = String(formData.get("accountNumber") || "").trim();
  const branchName = String(formData.get("branchName") || "").trim() || null;
  const openingBalance = parseFloat(String(formData.get("openingBalance") || "0")) || 0;
  const notes = String(formData.get("notes") || "").trim() || null;

  if (!bankName || !accountNumber) {
    throw new Error("ব্যাংকের নাম এবং হিসাব নং দেওয়া বাধ্যতামূলক।");
  }

  const bank = await prisma.rentedMillBankAccount.create({
    data: {
      bankName,
      accountName,
      accountNumber,
      branchName,
      openingBalance,
      currentBalance: openingBalance,
      notes,
      isActive: true,
    },
  });

  await logMill(ctx, "CREATE", "BANK_ACCOUNT", bank);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `ব্যাংক হিসাব (${bank.bankName}) সফলভাবে যুক্ত করা হয়েছে।`, bank };
}

export async function updateRentedMillBankAccountAction(formData: FormData) {
  const { ctx } = await checkWriteAccess();
  const id = String(formData.get("id") || "").trim();
  const bankName = String(formData.get("bankName") || "").trim();
  const accountName = String(formData.get("accountName") || "").trim() || null;
  const accountNumber = String(formData.get("accountNumber") || "").trim();
  const branchName = String(formData.get("branchName") || "").trim() || null;
  const openingBalance = parseFloat(String(formData.get("openingBalance") || "0")) || 0;
  const notes = String(formData.get("notes") || "").trim() || null;
  const isActive = formData.get("isActive") !== "false";

  if (!id || !bankName || !accountNumber) {
    throw new Error("ব্যাংকের আইডি, নাম এবং হিসাব নং দেওয়া বাধ্যতামূলক।");
  }

  const saved = await prisma.rentedMillBankAccount.update({
    where: { id },
    data: {
      bankName,
      accountName,
      accountNumber,
      branchName,
      openingBalance,
      notes,
      isActive,
    },
  });

  await recomputeBankBalance(id);
  await logMill(ctx, "UPDATE", "BANK_ACCOUNT", saved);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: "ব্যাংক হিসাব সফলভাবে হালনাগাদ করা হয়েছে।" };
}

export async function deleteRentedMillBankAccountAction(id: string) {
  const { ctx } = await checkAdminAccess();
  const txCount = await prisma.rentedMillFundTransaction.count({ where: { bankAccountId: id } });
  if (txCount > 0) {
    const off = await prisma.rentedMillBankAccount.update({ where: { id }, data: { isActive: false } });
      await logMill(ctx, "UPDATE", "BANK_ACCOUNT", off);
    revalidatePath("/rented-mill", "layout");
    return { ok: true, message: "ব্যাংক হিসেবে লেনদেন থাকায় এটি নিষ্ক্রিয় (Inactive) করা হয়েছে।" };
  }
  const gone = await prisma.rentedMillBankAccount.delete({ where: { id } });
    await logMill(ctx, "DELETE", "BANK_ACCOUNT", gone);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: "ব্যাংক হিসাব সফলভাবে মুছে ফেলা হয়েছে।" };
}

export async function createFundTransactionAction(formData: FormData) {
  try {
    const { ctx, role } = await checkWriteAccess();

    const partyType = String(formData.get("partyType") || "BANK") as "BANK" | "OWNER_1" | "OWNER_2";
    const partnerName = String(formData.get("partnerName") || "").trim() || null;
    const transactionType = String(formData.get("transactionType") || "DEPOSIT") as "DEPOSIT" | "WITHDRAW";
    const medium = String(formData.get("medium") || "CASH") as "CASH" | "BANK";
    const bankAccountId = String(formData.get("bankAccountId") || "").trim() || null;
    const amount = parseSafeFloat(formData.get("amount"), 0);
    const date = parseSafeDate(formData.get("date"));
    const reference = String(formData.get("reference") || "").trim() || null;

    if (amount <= 0) {
      return { ok: false as const, message: "টাকার পরিমাণ ০ এর চেয়ে বেশি হতে হবে।" };
    }

    if (partyType === "BANK" && !bankAccountId) {
      return { ok: false as const, message: "ব্যাংক লেনদেনের জন্য ব্যাংক অ্যাকাউন্ট নির্বাচন করা আবশ্যক।" };
    }
    if (medium === "BANK" && !bankAccountId) {
      return { ok: false as const, message: "ব্যাংক মাধ্যমে লেনদেনের জন্য ব্যাংক অ্যাকাউন্ট নির্বাচন করা আবশ্যক।" };
    }

    const status = role === "SUPER_ADMIN" ? "APPROVED" : "PENDING";

    const { record: tx } = await createWithUniqueCode(
      async () =>
        (await prisma.rentedMillFundTransaction.findMany({ select: { transactionNo: true } })).map(
          (r) => r.transactionNo
        ),
      "RFT-",
      (transactionNo) =>
        prisma.rentedMillFundTransaction.create({
          data: {
            transactionNo,
            date,
            partyType,
            partnerName,
            transactionType,
            medium,
            bankAccountId,
            amount,
            reference,
            status,
            createdByName: ctx.user.name || "হিসাবরক্ষক",
            createdByUserId: ctx.user.id,
            ...(status === "APPROVED"
              ? {
                  approvedByName: ctx.user.name,
                  approvedByUserId: ctx.user.id,
                  approvedAt: new Date(),
                }
              : {}),
          },
        })
    );

    if (bankAccountId) {
      await recomputeBankBalance(bankAccountId);
    }

    await logMill(ctx, "CREATE", "FUND_TRANSACTION", tx);
    revalidatePath("/rented-mill", "layout");
    return {
      ok: true as const,
      message:
        status === "APPROVED"
          ? "তহবিল লেনদেন সফলভাবে সংরক্ষিত ও অনুমোদিত হয়েছে।"
          : `তহবিল লেনদেন (${tx.transactionNo}) তাৎক্ষণিকভাবে হিসাবে যুক্ত হয়েছে এবং অনুমোদনের অপেক্ষায় রয়েছে।`,
      tx,
    };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "তহবিল লেনদেন সংরক্ষণ করতে সমস্যা হয়েছে।"),
    };
  }
}

export async function updateFundTransactionAction(formData: FormData) {
  try {
    const id = String(formData.get("id") || "").trim();
    const tx = await prisma.rentedMillFundTransaction.findUnique({ where: { id } });
    if (!tx) return { ok: false as const, message: "লেনদেনটি পাওয়া যায়নি।" };

    const { ctx } = await checkEditOrDeleteAccess(tx.status);

    const partyType = String(formData.get("partyType") || tx.partyType) as "BANK" | "OWNER_1" | "OWNER_2";
    const partnerName = String(formData.get("partnerName") || "").trim() || null;
    const transactionType = String(formData.get("transactionType") || tx.transactionType) as "DEPOSIT" | "WITHDRAW";
    const medium = String(formData.get("medium") || tx.medium) as "CASH" | "BANK";
    const bankAccountId = String(formData.get("bankAccountId") || "").trim() || null;
    const amount = parseSafeFloat(formData.get("amount") || String(tx.amount), 0);
    const date = parseSafeDate(formData.get("date"), tx.date);
    const reference = String(formData.get("reference") || "").trim() || null;

    if (amount <= 0) {
      return { ok: false as const, message: "টাকার পরিমাণ ০ এর চেয়ে বেশি হতে হবে।" };
    }

    const oldBankAccountId = tx.bankAccountId;

    const saved = await prisma.rentedMillFundTransaction.update({
      where: { id },
      data: {
        partyType,
        partnerName,
        transactionType,
        medium,
        bankAccountId,
        amount,
        date,
        reference,
      },
    });

    if (tx.status !== "REJECTED") {
      if (oldBankAccountId) await recomputeBankBalance(oldBankAccountId);
      if (bankAccountId && bankAccountId !== oldBankAccountId) await recomputeBankBalance(bankAccountId);
    }

    await logMill(ctx, "UPDATE", "FUND_TRANSACTION", saved);
    revalidatePath("/rented-mill", "layout");
    return { ok: true as const, message: "তহবিল লেনদেন সফলভাবে হালনাগাদ করা হয়েছে।" };
  } catch (err) {
    return {
      ok: false as const,
      message: extractActionError(err, "তহবিল লেনদেন হালনাগাদ করতে সমস্যা হয়েছে।"),
    };
  }
}

export async function deleteFundTransactionAction(id: string) {
  const tx = await prisma.rentedMillFundTransaction.findUnique({ where: { id } });
  if (!tx) throw new Error("লেনদেনটি পাওয়া যায়নি।");

  const { ctx } = await checkEditOrDeleteAccess(tx.status);

  const bankAccountId = tx.bankAccountId;
  const wasIncluded = tx.status !== "REJECTED";

  await prisma.rentedMillFundTransaction.delete({ where: { id } });

  if (wasIncluded && bankAccountId) {
    await recomputeBankBalance(bankAccountId);
  }

  await logMill(ctx, "DELETE", "FUND_TRANSACTION", tx);
  revalidatePath("/rented-mill", "layout");
  return { ok: true, message: `তহবিল লেনদেন (${tx.transactionNo}) মুছে ফেলা হয়েছে।` };
}

