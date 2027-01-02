import Link from "next/link";

/** Dashboard entry to the user's own day (/reports/my-daily-work). */
export function MyDailyWorkCard() {
  return (
    <Link
      prefetch={false}
      href="/reports/my-daily-work"
      className="no-print mb-4 flex min-h-[44px] items-center gap-3 rounded-lg border border-rule bg-white px-4 py-3 transition hover:border-brand-500 hover:bg-brand-50"
    >
      <span aria-hidden className="text-2xl">🗒️</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-ink-900">আমার সারাদিনের কাজ</span>
        <span className="block text-xs text-slate-500">আজ আপনি যা যোগ, সম্পাদনা, মুছে ফেলা বা অনুমোদন করেছেন</span>
      </span>
      <span aria-hidden className="font-bold text-brand-700">→</span>
    </Link>
  );
}
