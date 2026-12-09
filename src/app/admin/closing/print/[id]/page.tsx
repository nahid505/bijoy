import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { formatDate, formatMoney, formatQty, toBnDigits } from "@/lib/format";
import { withBypassTenantCheck } from "@/lib/tenant-isolation";
import { requireSuperAdmin } from "@/server/super-admin";
import { closingArchive, type ArchiveTable, type TableCell } from "@/server/services/closing";
import { PrintButton } from "@/components/forms";

export const metadata: Metadata = { title: "হিসাব সমাপনী — বই-স্টাইল প্রিন্ট" };
export const dynamic = "force-dynamic";

function cell(v: TableCell, f?: string) {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return formatDate(v);
  if (typeof v === "number") return f === "qty" ? formatQty(v) : formatMoney(v, "");
  return v;
}

function Table({ t }: { t: ArchiveTable }) {
  const right = (f?: string) => f === "money" || f === "qty";
  return (
    <section className="mb-5">
      <h3 className="mb-1 text-[11pt] font-bold">{t.title}</h3>
      <table className="w-full border-collapse text-[9pt]">
        <thead>
          <tr>{t.columns.map((c) => <th key={c.key} className={`border border-black bg-slate-100 px-1 py-0.5 ${right(c.format) ? "text-right" : "text-left"}`}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {t.rows.length === 0 && <tr><td colSpan={t.columns.length} className="border border-black px-1 py-1 text-center">— কোনো লেনদেন নেই —</td></tr>}
          {t.rows.map((r, i) => (
            <tr key={i} className="break-inside-avoid">{t.columns.map((c) => <td key={c.key} className={`border border-black px-1 py-0.5 ${right(c.format) ? "whitespace-nowrap text-right tabular-nums" : ""}`}>{cell(r[c.key], c.format)}</td>)}</tr>
          ))}
        </tbody>
        {t.totals && (
          <tfoot>
            <tr className="font-bold break-inside-avoid">{t.columns.map((c) => <td key={c.key} className={`border border-black px-1 py-0.5 ${right(c.format) ? "whitespace-nowrap text-right tabular-nums" : ""}`}>{cell(t.totals![c.key], c.format)}</td>)}</tr>
          </tfoot>
        )}
      </table>
    </section>
  );
}

export default async function ClosingPrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const { id } = await params;
  const rec = await withBypassTenantCheck(async () => await prisma.periodClosing.findUnique({ where: { id } }));
  if (!rec || rec.status !== "DRAFT") notFound();
  const a = await closingArchive(rec.businessId, rec.cutoffDate.toISOString().slice(0, 10));
  const period = `${formatDate(a.from)} — ${formatDate(a.to)}`;

  // every chapter is a table whose <thead> (company + chapter) repeats on each printed page
  const Chapter = ({ title, children, first }: { title: string; children: React.ReactNode; first?: boolean }) => (
    <table className={`book-chapter w-full ${first ? "" : "break-before-page"}`}>
      <thead><tr><th className="border-b-2 border-black pb-1 text-left text-[10pt] font-bold"><span>{a.business.name}</span><span className="float-right">{title}</span></th></tr></thead>
      <tbody><tr><td className="pt-3 align-top">{children}</td></tr></tbody>
    </table>
  );

  return (
    <div className="mx-auto max-w-[210mm] bg-white font-sans text-black">
      <style>{`
        @page { size: A4 portrait; margin: 15mm 12mm 15mm 20mm; @bottom-center { content: "পৃষ্ঠা " counter(page) " / " counter(pages); font-size: 9pt; } }
        @media print { header { display: none !important; } main { padding: 0 !important; max-width: none !important; } .no-print { display: none !important; } body { background: #fff; } .break-before-page { break-before: page; } .book-chapter thead { display: table-header-group; } }
      `}</style>
      <div className="no-print mb-4 flex items-center gap-3 border-b px-2 py-3">
        <PrintButton label="প্রিন্ট / PDF সংরক্ষণ" className="btn-primary" />
        <p className="text-sm text-slate-600">প্রিন্ট ডায়ালগে “Save as PDF” বেছে নিয়ে সংরক্ষণ করুন। সংরক্ষণ হলে উইজার্ডে ফিরে টিক দিন।</p>
      </div>

      <Chapter title="প্রচ্ছদ ও সারসংক্ষেপ" first>
        <div className="py-8 text-center">
          <h1 className="text-[22pt] font-bold">{a.business.name}</h1>
          {a.business.address && <p className="mt-1 text-[11pt]">{a.business.address}</p>}
          {a.business.mobile && <p className="text-[10pt]">মোবাইল: {toBnDigits(a.business.mobile)}</p>}
          <h2 className="mt-10 text-[16pt] font-bold">হিসাব সমাপনী আর্কাইভ</h2>
          <p className="mt-1 text-[12pt]">সময়কাল: {period}</p>
        </div>
        <table className="mx-auto w-4/5 border-collapse text-[11pt]">
          <tbody>
            {a.summary.map((s) => (
              <tr key={s.label}><td className="border border-black px-2 py-1 font-semibold">{s.label}</td><td className="border border-black px-2 py-1 text-right tabular-nums">{typeof s.value === "number" ? formatMoney(s.value, a.business.currency) : s.value}</td></tr>
            ))}
          </tbody>
        </table>
      </Chapter>

      {a.chapters.map((ch) => (
        <Chapter key={ch.no} title={`অধ্যায় ${toBnDigits(ch.no)}: ${ch.title}`}>
          {ch.tables.length === 0 ? <p className="py-6 text-center">— এই অধ্যায়ে কোনো তথ্য নেই —</p> : ch.tables.map((t) => <Table key={t.key} t={t} />)}
          {ch.no === 5 && (
            <div className="mt-16 grid grid-cols-2 gap-16 text-center text-[10pt] break-inside-avoid">
              <div><div className="border-t border-black pt-1">মালিকের স্বাক্ষর ও তারিখ</div></div>
              <div><div className="border-t border-black pt-1">হিসাবরক্ষকের স্বাক্ষর ও তারিখ</div></div>
            </div>
          )}
        </Chapter>
      ))}
    </div>
  );
}
