"use client";

// The verification code box of the Gmail OTP forms: "কোড পাঠান" / Resend with a 60 s cooldown, and on a local
// server without SMTP the code itself (preview).
import { useEffect, useState } from "react";
import { useToast } from "@/components/toaster";
import type { ActionState } from "@/server/action-utils";

const bn = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/** 60 s countdown; `start()` after a code was sent. */
export function useCooldown(initial = 0) {
  const [wait, setWait] = useState(initial);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  return { wait, start: () => setWait(60) };
}

export const resendText = (wait: number, sent: boolean) => (wait > 0 ? `আবার পাঠান (${bn(wait)} সে.)` : sent ? "আবার কোড পাঠান" : "কোড পাঠান");

export function CodePreview({ code }: { code?: string | null }) {
  if (!code) return null;
  return (
    <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-base font-semibold text-amber-800 ring-1 ring-amber-200" data-testid="code-preview">
      লোকাল টেস্ট (ইমেইল কনফিগার নেই) — কোড: <span className="font-mono tracking-widest">{code}</span>
    </p>
  );
}

export function CodeInput({ name, error }: { name: string; error?: string }) {
  return (
    <>
      <input id={name} name={name} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input text-center text-xl tracking-[0.4em]" placeholder="••••••" />
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </>
  );
}

/** `fields` are the ids of the inputs whose values the send action needs (e.g. "email", "currentPassword"). */
export function EmailCodeField({ name, fields, send, label = "Gmail-এ পাঠানো কোড" }: {
  name: string;
  fields: string[];
  send: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  label?: string;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const { wait, start } = useCooldown();

  async function request() {
    const fd = new FormData();
    for (const f of fields) fd.set(f, (document.getElementById(f) as HTMLInputElement | null)?.value ?? "");
    setBusy(true);
    try {
      const r = await send(null, fd);
      if (!r) return;
      const firstError = r.errors ? Object.values(r.errors)[0]?.[0] : undefined;
      toast(firstError ?? r.message ?? "", r.ok ? "success" : "error");
      if (r.ok) {
        setSent(true);
        setPreview(r.data?.preview ?? null);
        start();
        document.getElementById(name)?.focus();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <div className="flex gap-2">
        <div className="flex-1"><CodeInput name={name} /></div>
        <button type="button" className="btn-secondary shrink-0" disabled={busy || wait > 0} onClick={request}>
          {busy ? "পাঠানো হচ্ছে…" : resendText(wait, sent)}
        </button>
      </div>
      <CodePreview code={preview} />
    </div>
  );
}
