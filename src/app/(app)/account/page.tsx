import type { Metadata } from "next";
import Link from "next/link";
import { DetailRow, PageHeader } from "@/components/ui";
import { can, requireContext } from "@/server/auth";
import { prisma } from "@/lib/db";
import { otpAvailable } from "@/server/sms/otp";
import { emailOtpAvailable } from "@/server/services/email-otp";
import { ChangePasswordForm, GmailForm, ProfileForm, SecurityPrefsForm } from "./password-form";

export const metadata: Metadata = { title: "অ্যাকাউন্ট সেটিং" };

export default async function AccountPage() {
  const ctx = await requireContext();
  const prefs = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { loginOtpEnabled: true, loginAlertEnabled: true, email: true, emailVerifiedAt: true } });
  const mailReady = emailOtpAvailable();
  const canManageAccounts = can(ctx, "accounts:manage");
  return (
    <>
      <PageHeader title="অ্যাকাউন্ট সেটিং" description="আপনার প্রোফাইল ও লগইন নিরাপত্তা" />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">প্রোফাইল</h2></div>
          <div className="p-4">
            <dl className="mb-4 divide-y divide-rule">
              <DetailRow label="মোবাইল">{ctx.user.mobile ?? "—"}</DetailRow>
              <DetailRow label="ইমেইল">{ctx.user.email ?? "—"}</DetailRow>
              <DetailRow label="বর্তমান ব্যবসা">{ctx.business.name}</DetailRow>
              <DetailRow label="রোল">{ctx.roleName}</DetailRow>
              <DetailRow label="সদস্য ব্যবসা">{ctx.businesses.map((b) => b.name).join(", ")}</DetailRow>
            </dl>
            <ProfileForm name={ctx.user.name} mobile={ctx.user.mobile} />
          </div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">পাসওয়ার্ড পরিবর্তন</h2></div>
          <div className="p-4"><ChangePasswordForm codeRequired={mailReady && !!prefs.email} /></div>
        </section>
        <section className="panel" id="gmail">
          <div className="panel-head"><h2 className="panel-title">Gmail অ্যাকাউন্ট</h2></div>
          <div className="space-y-3 p-4">
            <p className="break-all text-base">
              {prefs.email ? <>বর্তমান: <strong>{prefs.email}</strong> — {prefs.emailVerifiedAt ? <span className="font-semibold text-emerald-700">যাচাইকৃত</span> : <span className="font-semibold text-amber-700">যাচাই হয়নি</span>}</> : <span className="font-semibold text-amber-700">কোনো Gmail যুক্ত নেই — পাসওয়ার্ড রিসেটের জন্য যুক্ত করুন</span>}
            </p>
            <GmailForm email={prefs.email} available={mailReady} />
          </div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">লগইন নিরাপত্তা</h2></div>
          <div className="p-4"><SecurityPrefsForm loginOtpEnabled={prefs.loginOtpEnabled} loginAlertEnabled={prefs.loginAlertEnabled} smsAvailable={otpAvailable()} hasMobile={!!ctx.user.mobile} /></div>
        </section>
        {canManageAccounts && (
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title">হিসাব খাত ও গ্রুপ সেটিং</h2></div>
            <div className="space-y-3 p-4">
              <p className="text-sm text-slate-600">ব্যবসার মূল প্যারেন্ট গ্রুপ, সাব-গ্রুপ এবং হিসাব খাতের নাম ও কাঠামো পরিচালনা করুন।</p>
              <div className="flex flex-wrap gap-2">
                <Link prefetch={false} href="/settings/account-groups" className="btn-primary">হিসাব গ্রুপ ব্যবস্থাপনা</Link>
                <Link prefetch={false} href="/accounts" className="btn-secondary">সকল লেজার (হিসাব খাত)</Link>
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
