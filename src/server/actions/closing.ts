"use server";

// হিসাব সমাপনী — Super Admin only. Every step re-checks the super admin; the destructive step also
// needs the Excel file served, the print confirmed, an unchanged data fingerprint and the typed phrase.
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { withBypassTenantCheck } from "@/lib/tenant-isolation";
import { audit } from "../audit";
import { assertSuperAdmin } from "../super-admin";
import { CONFIRM_PHRASE, closingPreview, isDay, runClosing, type ClosingPreview } from "../services/closing";

type R<T> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof UserError || e instanceof Error ? e.message : "অজানা ত্রুটি" });

export async function closingPreviewAction(businessId: string, cutoff: string): Promise<R<{ preview: ClosingPreview }>> {
  try {
    await assertSuperAdmin();
    if (!isDay(cutoff)) throw new UserError("ক্লোজিং তারিখ দিন");
    return { ok: true, preview: await closingPreview(businessId, cutoff) };
  } catch (e) { return fail(e); }
}

/** Step 2 → 3: freeze the fingerprint of what will be deleted. */
export async function closingPrepareAction(businessId: string, cutoff: string): Promise<R<{ id: string }>> {
  try {
    const admin = await assertSuperAdmin();
    const p = await closingPreview(businessId, cutoff);
    if (p.blockers.length) throw new UserError(p.blockers[0]);
    const rec = await withBypassTenantCheck(async () => await
      prisma.periodClosing.create({ data: { businessId, cutoffDate: new Date(`${cutoff}T00:00:00.000Z`), digest: p.digest, createdById: admin.id } }),
    );
    return { ok: true, id: rec.id };
  } catch (e) { return fail(e); }
}

export async function closingConfirmPrintAction(id: string): Promise<R<object>> {
  try {
    await assertSuperAdmin();
    const r = await withBypassTenantCheck(async () => await prisma.periodClosing.updateMany({ where: { id, status: "DRAFT", excelAt: { not: null } }, data: { printAt: new Date() } }));
    if (r.count === 0) throw new UserError("আগে Excel ফাইল ডাউনলোড করুন");
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function closingRunAction(id: string, phrase: string): Promise<R<{ message: string }>> {
  try {
    const admin = await assertSuperAdmin();
    const rec = await withBypassTenantCheck(async () => await prisma.periodClosing.findUnique({ where: { id } }));
    if (!rec) throw new UserError("ক্লোজিং রেকর্ড পাওয়া যায়নি");
    const cutoff = rec.cutoffDate.toISOString().slice(0, 10);
    if (phrase.trim() !== CONFIRM_PHRASE(cutoff)) throw new UserError(`নিশ্চিতকরণ লেখা মেলেনি — হুবহু লিখুন: ${CONFIRM_PHRASE(cutoff)}`);
    const summary = await runClosing({ businessId: rec.businessId, userId: admin.id }, id);
    await audit({ businessId: rec.businessId, userId: admin.id, action: "DELETE", entity: "PeriodClosing", entityId: id, details: { event: "period-closing", ...JSON.parse(JSON.stringify(summary)) } });
    return { ok: true, message: `${cutoff} পর্যন্ত হিসাব সমাপনী সম্পন্ন — ${summary.removed.vouchers}টি ভাউচার সরানো হয়েছে` };
  } catch (e) { return fail(e); }
}
