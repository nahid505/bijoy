import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "@/components/forms";
import { Badge, EmptyState, FilterBar, FilterField, PageHeader, PrintHeader, TableWrap } from "@/components/ui";
import { formatDate, formatMoney, toBnDigits } from "@/lib/format";
import { WORK_KINDS, WORK_MODULES } from "@/lib/my-daily-work";
import { requireContext } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { myDailyWork, workTime } from "@/server/reports/my-daily-work";

export const metadata: Metadata = { title: "আমার সারাদিনের কাজ" };

const TONES = { create: "green", edit: "blue", delete: "red", approve: "amber" } as const;

export default async function MyDailyWorkPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireContext();
  const p = await readParams(searchParams);
  const d = await myDailyWork(ctx, p);
  const money = (n: number) => formatMoney(n, ctx.business.currencySymbol);
  const day = (s: string) => formatDate(new Date(`${s}T12:00:00+06:00`));
  const period = d.range.from === d.range.to ? day(d.range.from) : `${day(d.range.from)} – ${day(d.range.to)}`;
  const query = new URLSearchParams({ fromDate: d.range.from, toDate: d.range.to, action: d.action, module: d.module, userId: d.userId, format: "csv" });
  const cards = [
    ["মোট কাজ", toBnDigits(d.summary.total)],
    ["বিক্রয় / ক্রয় এন্ট্রি", `${toBnDigits(d.summary.sales)} / ${toBnDigits(d.summary.purchases)}`],
    ["রিসিভ / পেমেন্ট", toBnDigits(d.summary.cash)],
    ["খরচ / ধান এন্ট্রি", toBnDigits(d.summary.expensePaddy)],
    ["নতুন এন্ট্রির মোট টাকা", money(d.summary.amount)],
  ];

  return (
    <>
      <div className="no-print">
        <PageHeader
          title="আমার সারাদিনের কাজ"
          description={`${d.userName} — ${period}`}
          crumbs={[{ label: "রিপোর্ট" }, { label: "আমার সারাদিনের কাজ" }]}
          actions={
            <>
              <PrintButton label="প্রিন্ট / PDF" />
              <a href={`/api/reports/my-daily-work?${query}`} className="btn-secondary">⬇ CSV</a>
            </>
          }
        />
      </div>
      <section className="print-area">
        <PrintHeader business={ctx.business} title="সারাদিনের কাজের হিসাব" subtitle={`${d.userName} — ${period}`} />
        <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-5">
          {cards.map(([label, value]) => (
            <div key={label} className="rounded-lg border border-rule bg-white px-3.5 py-3">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="text-lg font-bold text-ink-900 tabular-nums">{value}</p>
            </div>
          ))}
        </div>
        <div className="panel">
          <div className="no-print">
            <FilterBar action="/reports/my-daily-work">
              <FilterField label="শুরু"><input type="date" name="fromDate" defaultValue={d.range.from} className="input w-40" /></FilterField>
              <FilterField label="শেষ"><input type="date" name="toDate" defaultValue={d.range.to} className="input w-40" /></FilterField>
              <FilterField label="কাজের ধরন">
                <select name="action" defaultValue={d.action} className="input w-36">
                  <option value="">সব</option>
                  {Object.entries(WORK_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </FilterField>
              <FilterField label="মডিউল">
                <select name="module" defaultValue={d.module} className="input w-40">
                  <option value="">সব</option>
                  {Object.entries(WORK_MODULES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </FilterField>
              {d.canSeeOthers && (
                <FilterField label="ব্যবহারকারী">
                  <select name="userId" defaultValue={d.userId} className="input w-48">
                    {d.users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === ctx.user.id ? " (আমি)" : ""}</option>)}
                  </select>
                </FilterField>
              )}
            </FilterBar>
          </div>
          {d.truncated && <p className="px-3 py-2 text-sm text-amber-700">অনেক বেশি কাজ — সর্বশেষ ২০০০টি দেখানো হচ্ছে, তারিখের সীমা ছোট করুন।</p>}
          {d.rows.length === 0 ? (
            <EmptyState message="এই সময়ে কোনো কাজ পাওয়া যায়নি" />
          ) : (
            <TableWrap>
              <table className="table">
                <thead>
                  <tr>
                    <th>সময়</th>
                    <th>ভাউচার নং</th>
                    <th>মডিউল</th>
                    <th>অ্যাকশন</th>
                    <th className="text-right">টাকার পরিমাণ</th>
                    <th className="no-print">রেকর্ড</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap">{workTime(r.createdAt)}</td>
                      <td className="font-semibold">{r.voucherNo ?? "—"}</td>
                      <td>
                        {WORK_MODULES[r.module]}
                        {r.label !== WORK_MODULES[r.module] && <span className="block text-xs text-slate-500">{r.label}</span>}
                      </td>
                      <td><Badge tone={TONES[r.kind]}>{WORK_KINDS[r.kind]}</Badge></td>
                      <td className="whitespace-nowrap text-right tabular-nums">{r.amount === null ? "—" : money(r.amount)}</td>
                      <td className="no-print">
                        {r.href ? <Link prefetch={false} href={r.href} className="font-semibold text-brand-700 hover:underline">দেখুন →</Link> : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </div>
      </section>
    </>
  );
}
