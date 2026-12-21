import Link from "next/link";
import { LOCKED_BADGE, LOCKED_MESSAGE } from "@/lib/entry-lock";

/** What an edit URL of an approved entry shows instead of the form. */
export function LockedEntry({ backHref, backLabel = "এন্ট্রিতে ফিরে যান" }: { backHref: string; backLabel?: string }) {
  return (
    <div className="card mx-auto mt-16 max-w-lg p-10 text-center">
      <p className="text-5xl">🔒</p>
      <p className="mt-3 font-mono text-sm font-bold tracking-wide text-credit">403 — Forbidden</p>
      <h1 className="mt-4 text-xl font-bold text-slate-800">{LOCKED_BADGE}</h1>
      <p className="mt-2 text-sm text-slate-500">{LOCKED_MESSAGE}</p>
      <div className="mt-6 flex justify-center gap-2">
        <Link prefetch={false} href={backHref} className="btn-primary">{backLabel}</Link>
      </div>
    </div>
  );
}

export function LockedBadge() {
  return <span className="inline-flex items-center whitespace-nowrap rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">🔒 {LOCKED_BADGE}</span>;
}
