"use server";

import { revalidatePath } from "next/cache";
import { guard, parseJsonPayload, toResult, type ActionState } from "../action-utils";
import { assertPermission, ForbiddenError } from "../auth";
import { flash } from "../flash";
import { canUnlock } from "@/lib/entry-lock";
import { stockTransferSchema } from "@/lib/validation";
import { createStockTransfer, deleteStockTransfer, removeOrphanTransferMovements, setStockTransferApproval, updateStockTransfer } from "../services/stock-transfer";

/** Every page that shows stock, including each product's stock card. */
function revalidateStock() {
  revalidatePath("/products/stock-transfer");
  revalidatePath("/products/stock");
  revalidatePath("/products");
  revalidatePath("/products/[id]", "page");
  revalidatePath("/depot/products/[id]", "page");
}

export async function removeOrphanTransferRowsAction(expected: number): Promise<ActionState> {
  const result = await guard(async () => {
    const ctx = await assertPermission("inventory:manage");
    if (!canUnlock(ctx)) throw new ForbiddenError("শুধু মালিক বা সুপার অ্যাডমিন এই পরিষ্কার করতে পারবেন");
    await removeOrphanTransferMovements(ctx.svc, expected);
  });
  if (!result.ok) return toResult(result);
  revalidateStock();
  return { ok: true };
}

export async function saveStockTransferAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await guard(async () => {
    const ctx = await assertPermission("inventory:manage");
    const input = parseJsonPayload(stockTransferSchema, fd);
    const res = await createStockTransfer(ctx.svc, input);
    await flash(`গুদাম মাল হস্তান্তর সফলভাবে সম্পন্ন হয়েছে (চালান: ${res.transferNo})`);
    return res;
  });
  if (!result.ok) return toResult(result);
  revalidateStock();
  return { ok: true, data: { transferNo: result.data.transferNo } };
}

export async function updateStockTransferAction(transferId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await guard(async () => {
    const ctx = await assertPermission("inventory:manage");
    const input = parseJsonPayload(stockTransferSchema, fd);
    const res = await updateStockTransfer(ctx.svc, transferId, input);
    await flash(`মাল হস্তান্তর চালান ${res.transferNo} সংশোধন হয়েছে, স্টক নতুন পরিমাণ অনুযায়ী সমন্বয় হয়েছে`);
    return res;
  });
  if (!result.ok) return toResult(result);
  revalidateStock();
  return { ok: true, data: { transferNo: result.data.transferNo } };
}

export async function approveStockTransferAction(transferId: string, approved: boolean): Promise<ActionState> {
  const result = await guard(async () => {
    const ctx = await assertPermission("inventory:manage");
    if (!canUnlock(ctx)) throw new ForbiddenError("শুধু মালিক বা সুপার অ্যাডমিন অনুমোদন দিতে বা লক খুলতে পারবেন");
    await setStockTransferApproval(ctx.svc, transferId, approved);
  });
  if (!result.ok) return toResult(result);
  revalidatePath("/products/stock-transfer");
  return { ok: true };
}

export async function deleteStockTransferAction(transferId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const result = await guard(async () => {
    const ctx = await assertPermission("inventory:manage");
    await deleteStockTransfer(ctx.svc, transferId);
    await flash("মাল হস্তান্তর সফলভাবে বাতিল ও স্টক রিভার্স করা হয়েছে");
  });
  if (!result.ok) return toResult(result);
  revalidateStock();
  return { ok: true };
}
