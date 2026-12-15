import { formatMoney } from "@/lib/format";
import { FilterField } from "@/components/ui";
import { NO_GODOWN } from "@/server/reports/godown";

/** The গোডাউন filter of the daily purchase / sales reports: all godowns together, one godown, or the unassigned entries. */
export function GodownSelect({ godowns, value, withNone = true }: { godowns: { id: string; name: string }[]; value?: string; withNone?: boolean }) {
  const known = value && ((withNone && value === NO_GODOWN) || godowns.some((g) => g.id === value)) ? value : "";
  return (
    <FilterField label="গোডাউন (Godown / Warehouse)">
      <select name="warehouseId" id="warehouseId" defaultValue={known} className="input w-56 text-base">
        <option value="">সব গোডাউন (যৌথ)</option>
        {godowns.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        {withNone && <option value={NO_GODOWN}>অনির্ধারিত / সাধারণ</option>}
      </select>
    </FilterField>
  );
}

/** "&warehouseId=…" for links that keep the selection (empty when "all"). */
export const godownQuery = (value?: string) => (value ? `&warehouseId=${encodeURIComponent(value)}` : "");

/** Selected godown, shown on screen and on the printed sheet. */
export function GodownBanner({ label, filtered }: { label: string; filtered: boolean }) {
  return (
    <p className="text-sm font-bold text-black" id="godown-banner">
      গোডাউন: <span className={filtered ? "rounded bg-amber-100 px-1.5 py-0.5 print:bg-transparent" : ""}>{label}</span>
    </p>
  );
}

/** Combined view: what each godown contributed. Hidden when one godown is selected or there is only one. */
export function GodownBreakdown({ rows, currency, columns }: { rows: { godown: string; cells: (number | string)[] }[]; currency: string; columns: string[] }) {
  if (rows.length < 2) return null;
  const totals = columns.map((_, i) => rows.reduce((s, r) => s + (typeof r.cells[i] === "number" ? (r.cells[i] as number) : 0), 0));
  const th = "border border-black px-2 py-1 font-bold text-black bg-slate-100 print:bg-slate-100";
  const td = "border border-black px-2 py-1 font-semibold text-black";
  return (
    <section aria-labelledby="sec-godown" className="print:break-inside-avoid" id="godown-breakdown">
      <h3 id="sec-godown" className="mb-1.5 text-sm font-bold text-ink-900 print:text-black">গোডাউনভিত্তিক সারসংক্ষেপ (যৌথ)</h3>
      <table className="w-full border-collapse border border-black text-sm">
        <thead>
          <tr>
            <th className={`${th} text-left`}>গোডাউন</th>
            {columns.map((c) => <th key={c} className={`${th} text-right`}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.godown}>
              <td className={td}>{r.godown}</td>
              {r.cells.map((c, i) => <td key={i} className={`${td} whitespace-nowrap text-right tabular-nums`}>{typeof c === "number" ? (columns[i].includes("টাকা") || columns[i].includes("মোট") ? formatMoney(c, currency) : String(c)) : c}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-bold">
            <td className={td}>সর্বমোট</td>
            {totals.map((t, i) => <td key={i} className={`${td} whitespace-nowrap text-right tabular-nums`}>{columns[i].includes("টাকা") || columns[i].includes("মোট") ? formatMoney(t, currency) : String(t)}</td>)}
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
