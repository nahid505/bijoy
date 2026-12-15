// ডিপো কমিশন ও ব্যয় হিসাব — pieces shared by the pages (server components).
import Link from "next/link";
import { entryDate } from "@/lib/company-depot";
import { getBengaliDateLabel, toBn } from "@/lib/format";
import { monthRange, parseDayRange, todayDhaka, type DayRange } from "@/lib/rented-mill-range";
import type { AppContext } from "@/server/auth";
import { allowedPaymentAccounts } from "@/server/party-scope";
import { pendingTotals } from "@/server/services/company-depot";
import { ReportToolbar } from "../rented-mill/report-toolbar";

export type RangeParams = { from?: string; to?: string; date?: string };

/** ?from=&to= → the range (nothing at all means today) and its label. */
export function resolveRange(sp: RangeParams): DayRange & { label: string } {
  const r = parseDayRange(sp);
  const a = getBengaliDateLabel(entryDate(r.from));
  const b = getBengaliDateLabel(entryDate(r.to));
  return { ...r, label: r.isSingle ? a : `${a} থেকে ${b} (${toBn(r.days)} দিন)` };
}

const TABS = [
  { href: "/company-depot", label: "📊 ড্যাশবোর্ড" },
  { href: "/company-depot/commissions", label: "💰 কমিশন এন্ট্রি" },
  { href: "/company-depot/expenses", label: "💸 ব্যয় এন্ট্রি" },
  { href: "/company-depot/pending", label: "⏳ অপেক্ষমান লেনদেন" },
  { href: "/company-depot/reports/profit-loss", label: "📑 লাভ-ক্ষতি রিপোর্ট" },
];

export async function CdTabs({ active, ctx }: { active: string; ctx: AppContext }) {
  const pending = (await pendingTotals(ctx.business.id, allowedPaymentAccounts(ctx))).count;
  const tabs = ctx.isOwner || ctx.user.isSuperAdmin ? [...TABS, { href: "/company-depot/settings", label: "⚙️ ক্যাশ ও হিসাবরক্ষক" }] : TABS;
  return (
    <nav className="no-print flex flex-wrap gap-1.5 border-b border-rule pb-3">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          prefetch={false}
          className={`rounded-lg px-3.5 py-2 text-sm font-bold transition ${t.href === active ? "bg-brand-600 text-white shadow-xs" : "border border-rule bg-white text-ink-700 hover:bg-ink-50"}`}
        >
          {t.label}
          {t.href === "/company-depot/pending" && pending > 0 && <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-extrabold text-white">{toBn(pending)}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** From–To bar with ← আগের দিন / পরের দিন →, quick ranges, print and Excel / CSV. */
export function CdToolbar({
  basePath,
  range,
  extra,
  title,
  businessName,
  businessAddress,
  fileName,
}: {
  basePath: string;
  range: DayRange & { label: string };
  extra?: Record<string, string>;
  title: string;
  businessName: string;
  businessAddress: string;
  fileName: string;
}) {
  const today = todayDhaka();
  const month = monthRange(today);
  const last = monthRange(today, 1);
  const q = (r: { from: string; to: string }) => `${basePath}?${new URLSearchParams({ ...extra, from: r.from, to: r.to })}`;
  const presets = [
    { label: "আজ", r: { from: today, to: today } },
    { label: "এই মাস", r: month },
    { label: "গত মাস", r: last },
  ];
  return (
    <div className="space-y-2">
      <ReportToolbar
        basePath={basePath}
        from={range.from}
        to={range.to}
        extra={extra}
        title={title}
        rangeLabel={range.label}
        millName={businessName}
        millAddress={businessAddress}
        fileName={fileName}
        exportUrl="/api/company-depot/export"
      />
      <div className="no-print flex flex-wrap items-center gap-1.5 text-xs">
        <span className="font-bold text-slate-500">দ্রুত বাছাই:</span>
        {presets.map((p) => (
          <Link
            key={p.label}
            href={q(p.r)}
            prefetch={false}
            className={`rounded-md px-2.5 py-1 font-semibold transition ${range.from === p.r.from && range.to === p.r.to ? "bg-brand-600 text-white" : "border border-rule bg-white text-ink-700 hover:bg-ink-50"}`}
          >
            {p.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function PrintHeader({ businessName, businessAddress, title, subTitle }: { businessName: string; businessAddress: string; title: string; subTitle: string }) {
  return (
    <div className="mb-4 hidden border-b border-black pb-3 text-center print:block">
      <h1 className="text-2xl font-black text-black">{businessName}</h1>
      {businessAddress && <p className="text-sm font-bold text-slate-800">{businessAddress}</p>}
      <div className="mt-2 inline-block border-y border-black px-4 py-1">
        <h2 className="text-base font-bold text-black">{title}</h2>
      </div>
      <p className="mt-1 text-xs text-slate-700">সময়কাল: {subTitle}</p>
    </div>
  );
}

export function SignatureLines() {
  return (
    <div className="hidden grid-cols-2 gap-12 pt-16 text-center text-xs text-black print:grid">
      <div className="border-t border-black pt-1 font-semibold">হিসাবরক্ষকের স্বাক্ষর</div>
      <div className="border-t border-black pt-1 font-semibold">মালিকের স্বাক্ষর</div>
    </div>
  );
}

/** The three summary cards: commission, expenses, net profit / loss. */
export function SummaryCards({ commission, expense, net, kind, resultLabel }: { commission: string; expense: string; net: string; kind: "profit" | "loss" | "even"; resultLabel: string }) {
  const result =
    kind === "profit"
      ? { box: "border-emerald-300 bg-emerald-50", text: "text-emerald-800", icon: "📈", note: "কমিশন আয় ব্যয়ের চেয়ে বেশি" }
      : kind === "loss"
        ? { box: "border-red-300 bg-red-50", text: "text-red-800", icon: "📉", note: "ব্যয় কমিশন আয়ের চেয়ে বেশি" }
        : { box: "border-slate-300 bg-slate-50", text: "text-slate-800", icon: "⚖️", note: "কমিশন ও ব্যয় সমান" };
  return (
    <div className="grid gap-3 sm:grid-cols-3 print:grid-cols-3">
      <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xs">
        <p className="text-sm font-bold text-slate-600">💰 মোট কমিশন আয়</p>
        <p className="mt-1 text-2xl font-extrabold text-emerald-700 sm:text-3xl">{commission}</p>
        <p className="mt-0.5 text-xs text-slate-500">কোম্পানি থেকে প্রাপ্ত কমিশন</p>
      </div>
      <div className="rounded-2xl border border-rose-200 bg-white p-4 shadow-2xs">
        <p className="text-sm font-bold text-slate-600">💸 মোট ব্যয়</p>
        <p className="mt-1 text-2xl font-extrabold text-rose-700 sm:text-3xl">{expense}</p>
        <p className="mt-0.5 text-xs text-slate-500">সব খাতের খরচের যোগফল</p>
      </div>
      <div className={`rounded-2xl border-2 p-4 shadow-2xs ${result.box}`}>
        <p className={`text-sm font-bold ${result.text}`}>
          {result.icon} {resultLabel}
        </p>
        <p className={`mt-1 text-2xl font-extrabold sm:text-3xl ${result.text}`}>{net}</p>
        <p className="mt-0.5 text-xs text-slate-600">{result.note}</p>
      </div>
    </div>
  );
}
