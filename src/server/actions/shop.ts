"use server";

// The only actions a visitor without an account can call (from /shop).
import { ZodError } from "zod";
import { UserError } from "@/lib/errors";
import { getClientIp } from "../auth";
import { placeOrder, sendInquiry } from "../services/online-store";

type Result<T> = { ok: true; data: T } | { ok: false; message: string };

async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message };
    if (e instanceof ZodError) return { ok: false, message: e.errors[0]?.message ?? "তথ্য সঠিক নয়" };
    console.error(e);
    return { ok: false, message: "পাঠানো যায়নি — আবার চেষ্টা করুন" };
  }
}

export async function placeOrderAction(payload: unknown) {
  return run(async () => placeOrder(payload, await getClientIp()));
}

export async function sendInquiryAction(payload: unknown) {
  return run(async () => {
    await sendInquiry(payload, await getClientIp());
    return null;
  });
}
