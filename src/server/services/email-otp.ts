import "server-only";
// One-time codes over e-mail (Gmail): sign-up, password reset, password change, adding / changing the Gmail.
//
//  • 6 digits from crypto.randomInt; only an HMAC of the code is stored (EmailOtp.codeHash)
//  • valid 10 minutes, 5 wrong tries per code, single use (consumed atomically)
//  • a new code invalidates older ones; 60 s resend cooldown; 5 codes / hour per address and
//    purpose; 20 / hour per client address (when known through a trusted proxy)
//  • without SMTP, a LOCAL (non-production) server with EMAIL_OTP_PREVIEW=true shows the code on screen
import { randomInt } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { UserError } from "@/lib/errors";
import { toBnDigits } from "@/lib/format";
import { sendOtpEmail, smtpConfigured } from "@/lib/mail";
import { otpHash, safeEqual } from "../sms/secret";
import { reserveAttempt } from "./login-guard";

export type EmailOtpPurpose = "REGISTRATION" | "PASSWORD_RESET" | "PASSWORD_CHANGE" | "EMAIL_VERIFY";

export const EMAIL_OTP_MINUTES = 10;
export const EMAIL_OTP_MAX_ATTEMPTS = 5;
export const EMAIL_OTP_COOLDOWN_SECONDS = 60;

const previewAllowed = () => process.env.NODE_ENV !== "production" && process.env.EMAIL_OTP_PREVIEW === "true";

/** True when a code can reach the person: SMTP is set up, or the local preview is on. */
export const emailOtpAvailable = () => smtpConfigured() || previewAllowed();

/** A live server always verifies the Gmail; a local one only when it can deliver codes. */
export const emailOtpRequired = () => process.env.NODE_ENV === "production" || emailOtpAvailable();

export const isGmail = (email: string) => /^[^\s@]+@(gmail|googlemail)\.com$/i.test(email.trim());

const hashOf = (purpose: EmailOtpPurpose, email: string, code: string) => otpHash(`email:${purpose}`, email, code);
const normalize = (email: string) => email.trim().toLowerCase();

/**
 * Creates a code and mails it. `deliver: false` does everything except sending — used for unknown accounts so
 * that the limits and messages are the same whether or not an account exists.
 * Returns `preview` (the code) only on a local server without SMTP.
 */
export async function issueEmailOtp(
  db: PrismaClient,
  purpose: EmailOtpPurpose,
  rawEmail: string,
  opts: { clientIp?: string | null; userName?: string; deliver?: boolean } = {},
  now = new Date(),
): Promise<{ preview: string | null }> {
  const email = normalize(rawEmail);
  if (!emailOtpAvailable()) throw new UserError("সার্ভারে ইমেইল পাঠানো কনফিগার করা নেই — প্রশাসকের সাথে যোগাযোগ করুন");

  const last = await db.emailOtp.findFirst({ where: { email, purpose }, orderBy: { createdAt: "desc" } });
  const age = last ? now.getTime() - last.createdAt.getTime() : Infinity;
  if (age < EMAIL_OTP_COOLDOWN_SECONDS * 1000) {
    throw new UserError(`নতুন কোডের জন্য ${toBnDigits(Math.ceil((EMAIL_OTP_COOLDOWN_SECONDS * 1000 - age) / 1000))} সেকেন্ড অপেক্ষা করুন`);
  }
  const perEmail = await reserveAttempt(db, `eotp:${purpose}:${email}`, { max: 5, windowMs: 60 * 60_000, lockMs: 60 * 60_000 }, now);
  const perIp = opts.clientIp ? await reserveAttempt(db, `eotp:ip:${opts.clientIp}`, { max: 20, windowMs: 60 * 60_000, lockMs: 60 * 60_000 }, now) : null;
  if (perEmail || perIp) throw new UserError("অনেকবার কোড চাওয়া হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।");

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.emailOtp.updateMany({ where: { email, purpose, consumedAt: null }, data: { consumedAt: now } }); // older codes stop working
  const otp = await db.emailOtp.create({
    data: { purpose, email, codeHash: hashOf(purpose, email, code), expiresAt: new Date(now.getTime() + EMAIL_OTP_MINUTES * 60_000), createdAt: now },
  });
  if (opts.deliver === false) return { preview: null };
  if (!smtpConfigured()) {
    console.log(`[mail preview] ${purpose} code for ${email}: ${code}`);
    return { preview: code };
  }
  const sent = await sendOtpEmail({ to: email, otp: code, userName: opts.userName, purpose, minutes: EMAIL_OTP_MINUTES });
  if (!sent.success) {
    await db.emailOtp.update({ where: { id: otp.id }, data: { consumedAt: now } });
    throw new UserError("ইমেইল পাঠানো যায়নি — একটু পরে আবার চেষ্টা করুন");
  }
  return { preview: null };
}

/** Checks a code. Wrong codes count against the attempt limit; a correct code works once. */
export async function verifyEmailOtp(db: PrismaClient, purpose: EmailOtpPurpose, rawEmail: string, rawCode: string, now = new Date()): Promise<boolean> {
  const email = normalize(rawEmail);
  const code = String(rawCode ?? "").replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).trim();
  if (!email || !/^\d{6}$/.test(code)) return false;
  const otp = await db.emailOtp.findFirst({ where: { email, purpose, consumedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } });
  if (!otp) return false;
  // count the try first (atomic), so parallel guesses cannot exceed the limit
  const counted = await db.emailOtp.updateMany({ where: { id: otp.id, consumedAt: null, attempts: { lt: EMAIL_OTP_MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
  if (counted.count === 0) return false;
  if (!safeEqual(otp.codeHash, hashOf(purpose, email, code))) return false;
  const used = await db.emailOtp.updateMany({ where: { id: otp.id, consumedAt: null }, data: { consumedAt: now } });
  return used.count === 1; // a second use of the same code fails here
}
