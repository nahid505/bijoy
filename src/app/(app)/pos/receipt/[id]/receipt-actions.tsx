"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Opens the print dialog once (when the counter asked for it) and returns to the counter afterwards. */
export function ReceiptActions({ id, size, auto }: { id: string; size: "80" | "a4"; auto: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!auto) return;
    const back = () => router.push("/pos");
    window.addEventListener("afterprint", back, { once: true });
    const t = window.setTimeout(() => window.print(), 350);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", back);
    };
  }, [auto, router]);
  return (
    <div className="no-print mb-4 flex flex-wrap items-center gap-2">
      <button type="button" className="btn-primary" onClick={() => window.print()}>
        🖨 প্রিন্ট
      </button>
      <Link prefetch={false} href={`/pos/receipt/${id}?size=${size === "80" ? "a4" : "80"}`} className="btn-secondary">
        {size === "80" ? "A4 আকারে দেখুন" : "৮০ মিমি থার্মাল আকারে দেখুন"}
      </Link>
      <Link prefetch={false} href="/pos" className="btn-ghost">
        ← কাউন্টারে ফিরুন (নতুন বিল)
      </Link>
    </div>
  );
}
