"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Route-level boundary for /rented-mill/**.
 * In production Next.js replaces the real message with a generic one, so the only handle on the
 * real cause is the digest: search for it in the server log (cPanel > Setup Node.js App > stderr.log).
 */
export default function RentedMillError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[RentedMillError]", error?.digest ?? "", error);
  }, [error]);

  return (
    <div className="card mx-auto mt-12 max-w-lg p-8 text-center shadow-md">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-3xl">⚠️</div>
      <h1 className="mt-4 text-xl font-bold text-slate-800">মিল ভাড়া মডিউলে সমস্যা হয়েছে</h1>
      <p className="mt-2 text-sm text-slate-500">
        পেজ রিফ্রেশ করে আবার চেষ্টা করুন। সমস্যা থাকলে নিচের Digest কোডসহ অ্যাডমিনকে জানান।
      </p>
      <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/80 p-3.5 text-left">
        <p className="text-xs font-semibold text-amber-800">ত্রুটির বিবরণ</p>
        {error?.message && (
          <p className="mt-1 font-mono text-xs leading-relaxed text-amber-950 break-words whitespace-pre-wrap select-all">
            {error.message}
          </p>
        )}
        {error?.digest && (
          <p className="mt-1.5 font-mono text-[11px] text-slate-600 select-all">Digest: {error.digest}</p>
        )}
        <p className="mt-2 text-[11px] text-slate-500">
          সার্ভার লগে (stderr.log) এই Digest খুঁজলে আসল কারণ (Prisma কোড, কলাম, stack) পাওয়া যাবে।
        </p>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={reset} className="btn-primary">
          আবার চেষ্টা করুন
        </button>
        <Link prefetch={false} href="/" className="btn-secondary">
          হোম পেজে ফিরুন
        </Link>
      </div>
    </div>
  );
}
