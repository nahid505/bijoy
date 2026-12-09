"use server";

import { revalidatePath } from "next/cache";
import { UserError } from "@/lib/errors";
import { audit } from "../audit";
import { requirePermission } from "../auth";
import { closePeriod, profitPreview, reopenPeriod, savePartners, type CloseInput, type ProfitPreview } from "../services/profit-closing";

type R<T> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof UserError || e instanceof Error ? e.message : "অজানা ত্রুটি" });

export async function profitPreviewAction(from: string, to: string): Promise<R<{ preview: ProfitPreview }>> {
  try {
    const ctx = await requirePermission("accounts:manage");
    return { ok: true, preview: await profitPreview(ctx.business.id, from, to) };
  } catch (e) { return fail(e); }
}

export async function profitCloseAction(input: CloseInput): Promise<R<{ id: string }>> {
  try {
    const ctx = await requirePermission("accounts:manage");
    const r = await closePeriod({ businessId: ctx.business.id, userId: ctx.user.id }, input);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "CREATE", entity: "ProfitClosing", entityId: r.id, details: { event: "profit-closing", from: input.from, to: input.to, shares: input.shares.map((s) => ({ partnerId: s.partnerId, mode: s.mode })) } });
    revalidatePath("/accounts/profit-closing");
    return { ok: true, id: r.id };
  } catch (e) { return fail(e); }
}

/** Only a platform Super Admin may re-open a closed period. */
export async function profitReopenAction(id: string, note: string): Promise<R<object>> {
  try {
    const ctx = await requirePermission("accounts:manage");
    if (!ctx.user.isSuperAdmin) throw new UserError("শুধু সুপার অ্যাডমিন ক্লোজ করা পিরিয়ড রি-ওপেন করতে পারেন");
    const no = await reopenPeriod({ businessId: ctx.business.id, userId: ctx.user.id }, id, note);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: "ProfitClosing", entityId: id, details: { event: "profit-reopen", closingNo: no, note } });
    revalidatePath("/accounts/profit-closing");
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function savePartnersAction(list: { id?: string; name: string; sharePercent: number }[]): Promise<R<object>> {
  try {
    const ctx = await requirePermission("accounts:manage");
    await savePartners({ businessId: ctx.business.id, userId: ctx.user.id }, list);
    await audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: "BusinessPartner", details: { event: "partners", list } });
    revalidatePath("/accounts/profit-closing");
    return { ok: true };
  } catch (e) { return fail(e); }
}
