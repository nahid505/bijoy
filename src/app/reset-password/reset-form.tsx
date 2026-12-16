"use client";

// Forgot password, on one page: 1) Gmail (or mobile) → code, 2) code + new password.
import { startTransition, useActionState, useEffect, useState } from "react";
import { FormAlert } from "@/components/forms";
import { CodeInput, CodePreview, resendText, useCooldown } from "@/components/email-code";
import { requestPasswordResetAction, resetPasswordAction } from "@/server/actions/auth";

type State = { ok: boolean; message?: string; errors?: Record<string, string[]>; data?: Record<string, string> } | null;
const err = (s: State, k: string) => s?.errors?.[k]?.[0];

export function ResetPasswordForm({ identifier: initial = "" }: { identifier?: string }) {
  const [sent, request, requesting] = useActionState(requestPasswordResetAction, null as State);
  const [reset, submit, resetting] = useActionState(resetPasswordAction, null as State);
  const [identifier, setIdentifier] = useState(initial);
  const [step, setStep] = useState<"ask" | "code">(initial ? "code" : "ask");
  const { wait, start } = useCooldown();

  useEffect(() => {
    if (sent?.ok && sent.data?.identifier) {
      setIdentifier(sent.data.identifier);
      setStep("code");
      start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per answer
  }, [sent]);

  const sendCode = () => {
    const fd = new FormData();
    fd.set("identifier", identifier);
    startTransition(() => request(fd));
  };
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (step === "ask") return sendCode();
    const fd = new FormData(e.currentTarget);
    startTransition(() => submit(fd));
  };

  if (step === "ask") {
    return (
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormAlert state={sent} />
        <div>
          <label className="label" htmlFor="identifier">Gmail ঠিকানা</label>
          <input id="identifier" type="text" inputMode="email" autoComplete="username" required autoFocus className="input text-base" placeholder="you@gmail.com" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
          {err(sent, "identifier") && <p className="mt-1 text-sm text-red-600">{err(sent, "identifier")}</p>}
        </div>
        <button type="submit" className="btn-primary w-full" disabled={requesting}>{requesting ? "পাঠানো হচ্ছে…" : "কোড পাঠান"}</button>
        <p className="text-sm text-slate-500">আপনার Gmail-এ ৬ অঙ্কের কোড যাবে (১০ মিনিট বৈধ)। যাঁদের অ্যাকাউন্টে Gmail নেই, তাঁরা মোবাইল নম্বর দিতে পারেন।</p>
      </form>
    );
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormAlert state={reset ?? sent} />
      <input type="hidden" name="identifier" value={identifier} />
      <p className="break-all text-base text-slate-700">কোড পাঠানো হয়েছে: <strong>{identifier}</strong></p>
      <div>
        <label className="label" htmlFor="otp">৬ অঙ্কের কোড</label>
        <CodeInput name="otp" error={err(reset, "otp")} />
        <CodePreview code={sent?.data?.preview} />
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          <button type="button" className="font-semibold text-brand-700 disabled:text-slate-400" disabled={requesting || wait > 0} onClick={sendCode}>{resendText(wait, true)}</button>
          <button type="button" className="text-slate-500 underline" onClick={() => setStep("ask")}>ঠিকানা বদলান</button>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="newPassword">নতুন পাসওয়ার্ড</label>
        <input id="newPassword" name="newPassword" type="password" autoComplete="new-password" required className="input" />
        {err(reset, "newPassword") && <p className="mt-1 text-sm text-red-600">{err(reset, "newPassword")}</p>}
      </div>
      <div>
        <label className="label" htmlFor="confirmPassword">নতুন পাসওয়ার্ড নিশ্চিত করুন</label>
        <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required className="input" />
        {err(reset, "confirmPassword") && <p className="mt-1 text-sm text-red-600">{err(reset, "confirmPassword")}</p>}
      </div>
      <button type="submit" className="btn-primary w-full" disabled={resetting}>{resetting ? "সংরক্ষণ হচ্ছে…" : "পাসওয়ার্ড পরিবর্তন করুন"}</button>
      <p className="text-sm text-slate-500">পরিবর্তনের পর সব ডিভাইস থেকে লগআউট হয়ে যাবে।</p>
    </form>
  );
}
