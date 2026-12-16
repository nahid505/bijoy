// Email sending helper using nodemailer with SMTP credentials (Gmail: smtp.gmail.com with an App Password).
import nodemailer from "nodemailer";

export type OtpMailPurpose = "REGISTRATION" | "PASSWORD_RESET" | "PASSWORD_CHANGE" | "EMAIL_VERIFY";

export interface SendOtpEmailOptions {
  to: string;
  otp: string;
  userName?: string;
  purpose?: OtpMailPurpose;
  minutes?: number;
}

export interface SendMailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

const SUBJECTS: Record<OtpMailPurpose, string> = {
  REGISTRATION: "নতুন অ্যাকাউন্ট যাচাই",
  PASSWORD_RESET: "পাসওয়ার্ড রিসেট",
  PASSWORD_CHANGE: "পাসওয়ার্ড পরিবর্তন",
  EMAIL_VERIFY: "Gmail যাচাই",
};

/** True when SMTP credentials are set. */
export const smtpConfigured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const bn = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/** Sends the 6-digit verification code. Without SMTP nothing is sent and success is false. */
export async function sendOtpEmail({ to, otp, userName, purpose = "PASSWORD_RESET", minutes = 10 }: SendOtpEmailOptions): Promise<SendMailResult> {
  if (!smtpConfigured()) return { success: false, error: "SMTP কনফিগার করা নেই" };
  const host = process.env.SMTP_HOST!;
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER!;
  const pass = process.env.SMTP_PASS!;
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const from = process.env.SMTP_FROM || `"বিজয় লেনদেন" <${user}>`;
  const subject = SUBJECTS[purpose];

  const html = `<!DOCTYPE html>
<html lang="bn">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${subject}</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#f8fafc;margin:0;padding:24px;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
    <div style="background:#0f172a;padding:24px;text-align:center;">
      <h1 style="color:#fff;margin:0;font-size:22px;">বিজয় লেনদেন</h1>
    </div>
    <div style="padding:32px 24px;color:#1e293b;">
      <h2 style="font-size:19px;margin-top:0;">${subject} — ভেরিফিকেশন কোড</h2>
      <p style="font-size:15px;line-height:1.6;">${userName ? `প্রিয় <strong>${escapeHtml(userName)}</strong>,` : "প্রিয় গ্রাহক,"}<br>আপনার ৬ অঙ্কের কোড:</p>
      <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:18px;text-align:center;margin:24px 0;">
        <span style="font-size:34px;font-weight:800;letter-spacing:8px;color:#047857;font-family:monospace;">${otp}</span>
      </div>
      <p style="font-size:14px;color:#475569;margin-bottom:0;">কোডটির মেয়াদ <strong>${bn(minutes)} মিনিট</strong>। কাউকে জানাবেন না। আপনি অনুরোধ না করে থাকলে এই ইমেইল উপেক্ষা করুন।</p>
    </div>
  </div>
</body>
</html>`;

  try {
    const transporter = nodemailer.createTransport({ host, port, secure, auth: { user, pass } });
    const info = await transporter.sendMail({
      from,
      to,
      subject: `বিজয় লেনদেন - ${subject} কোড`,
      text: `আপনার বিজয় লেনদেন "${subject}" কোড: ${otp}। মেয়াদ ${bn(minutes)} মিনিট। কাউকে জানাবেন না।`,
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (err) {
    const error = err instanceof Error ? err.message : "ইমেইল পাঠানো সম্ভব হয়নি";
    console.error("[mail]", error);
    return { success: false, error };
  }
}
