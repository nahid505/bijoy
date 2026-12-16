// Gmail OTP: sign-up, forgot password, change password — real server actions against the test database.
// SMTP is empty, so the local preview hands the code back instead of mailing it.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const req = vi.hoisted(() => ({ headers: new Headers(), cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  headers: async () => req.headers,
  cookies: async () => ({
    get: (name: string) => (req.cookies.has(name) ? { name, value: req.cookies.get(name)! } : undefined),
    set: (name: string, value: string) => void req.cookies.set(name, value),
    delete: (name: string) => void req.cookies.delete(name),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { prisma } from "@/lib/db";
import {
  changePasswordAction, loginAction, registerAction, requestPasswordChangeOtpAction, requestPasswordResetAction,
  requestRegistrationEmailOtpAction, resetPasswordAction,
} from "@/server/actions/auth";
import { EMAIL_OTP_MAX_ATTEMPTS, issueEmailOtp, verifyEmailOtp } from "@/server/services/email-otp";

const run = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const PASSWORD = "Dokan-2026x";
const NEXT = "Naya-Pass-2026";
const stamp = Date.now().toString(36);
const gmail = (tag: string) => `${tag}.${stamp}@gmail.com`;
const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};
async function call<T>(fn: () => Promise<T>) {
  try {
    return { value: await fn(), redirect: null as string | null };
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { value: null, redirect: (e as { url: string }).url };
    throw e;
  }
}

run("Gmail OTP", () => {
  const saved = { preview: process.env.EMAIL_OTP_PREVIEW, host: process.env.SMTP_HOST };
  beforeAll(() => {
    process.env.EMAIL_OTP_PREVIEW = "true";
    delete process.env.SMTP_HOST;
  });
  afterAll(() => {
    process.env.EMAIL_OTP_PREVIEW = saved.preview ?? "";
    if (saved.host) process.env.SMTP_HOST = saved.host;
  });

  it("codes: cooldown, attempt limit, single use, expiry, a new code replaces the old one", async () => {
    const email = gmail("rules");
    const t0 = new Date();
    const first = (await issueEmailOtp(prisma, "REGISTRATION", email, {}, t0)).preview!;
    expect(first).toMatch(/^\d{6}$/);
    expect((await prisma.emailOtp.findFirstOrThrow({ where: { email } })).codeHash).not.toContain(first);
    await expect(issueEmailOtp(prisma, "REGISTRATION", email, {}, new Date(t0.getTime() + 5_000))).rejects.toThrow(/অপেক্ষা/);

    const t1 = new Date(t0.getTime() + 61_000);
    const second = (await issueEmailOtp(prisma, "REGISTRATION", email, {}, t1)).preview!;
    if (first !== second) expect(await verifyEmailOtp(prisma, "REGISTRATION", email, first, t1)).toBe(false);
    expect(await verifyEmailOtp(prisma, "PASSWORD_RESET", email, second, t1)).toBe(false); // bound to its purpose
    expect(await verifyEmailOtp(prisma, "REGISTRATION", email, second, new Date(t1.getTime() + 11 * 60_000))).toBe(false);
    expect(await verifyEmailOtp(prisma, "REGISTRATION", email, second, t1)).toBe(true);
    expect(await verifyEmailOtp(prisma, "REGISTRATION", email, second, t1)).toBe(false);

    const third = (await issueEmailOtp(prisma, "REGISTRATION", email, {}, new Date(t1.getTime() + 61_000))).preview!;
    const wrong = third === "000000" ? "111111" : "000000";
    for (let i = 0; i < EMAIL_OTP_MAX_ATTEMPTS; i++) expect(await verifyEmailOtp(prisma, "REGISTRATION", email, wrong, new Date(t1.getTime() + 62_000))).toBe(false);
    expect(await verifyEmailOtp(prisma, "REGISTRATION", email, third, new Date(t1.getTime() + 62_000))).toBe(false); // locked out
  });

  it("sign up, reset and change the password with codes mailed to the Gmail", async () => {
    const email = gmail("owner");
    const mobile = `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    const base = { businessName: "জিমেইল স্টোর", ownerName: "মালিক", mobile, password: PASSWORD, confirmPassword: PASSWORD };

    expect((await registerAction(null, form({ ...base, email: "someone@yahoo.com" })))?.errors?.email).toBeTruthy();
    const sent = await requestRegistrationEmailOtpAction(null, form({ email }));
    expect((await registerAction(null, form({ ...base, email, emailOtp: "" })))?.ok).toBe(false);
    expect(await prisma.user.count({ where: { email } })).toBe(0); // nothing exists before the code is verified
    expect((await call(() => registerAction(null, form({ ...base, email, emailOtp: sent!.data!.preview })))).redirect).toBe("/dashboard");
    expect((await prisma.user.findUniqueOrThrow({ where: { email } })).emailVerifiedAt).not.toBeNull();

    // change password while signed in
    expect((await requestPasswordChangeOtpAction(null, form({ currentPassword: "wrong-pass-1" })))?.ok).toBe(false);
    const change = await requestPasswordChangeOtpAction(null, form({ currentPassword: PASSWORD }));
    const input = { currentPassword: PASSWORD, newPassword: NEXT, confirmPassword: NEXT };
    expect((await changePasswordAction(null, form(input)))?.ok).toBe(false); // no code
    expect((await changePasswordAction(null, form({ ...input, otp: change!.data!.preview })))?.ok).toBe(true);

    // forgot password
    req.cookies.clear();
    const unknown = await requestPasswordResetAction(null, form({ identifier: gmail("nobody") }));
    const known = await requestPasswordResetAction(null, form({ identifier: email }));
    expect(unknown?.message).toBe(known?.message); // no account enumeration
    expect(unknown?.data?.preview).toBeFalsy();
    const reset = { identifier: email, newPassword: PASSWORD, confirmPassword: PASSWORD };
    expect((await call(() => resetPasswordAction(null, form({ ...reset, otp: "12345" })))).value?.ok).toBe(false);
    expect((await call(() => resetPasswordAction(null, form({ ...reset, otp: known!.data!.preview })))).redirect).toBe("/login");
    expect((await call(() => loginAction(null, form({ email, password: PASSWORD, next: "/dashboard" })))).redirect).toBe("/dashboard");
  });
});
