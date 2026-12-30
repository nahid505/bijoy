"use client";

// Date-range bar + print / Excel / CSV buttons shared by all ভাড়া অটো মিল report pages.
// The exports read the report tables that are on screen (.rented-mill-report-table), so what is exported
// is always what the user is looking at for the selected range.
import { useState } from "react";
import Link from "next/link";
import { shiftRange } from "@/lib/rented-mill-range";

type Cell = string | number;

interface ExportPayload {
  title: string;
  millName: string;
  millAddress: string;
  rangeLabel: string;
  sheets: { name: string; rows: Cell[][] }[];
}

const BN = "০১২৩৪৫৬৭৮৯";
const toEn = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

function cellValue(raw: string): Cell {
  const text = toEn(raw.replace(/\s+/g, " ").trim());
  const plain = text.replace(/[৳,\s]/g, "");
  if (/^-?\d+(\.\d+)?$/.test(plain) && !/^0\d/.test(plain)) return Number(plain);
  return text;
}

export function scrapeTables(): { name: string; rows: Cell[][] }[] {
  const tables = Array.from(document.querySelectorAll<HTMLTableElement>("table.rented-mill-report-table"));
  return tables.map((t, i) => {
    const heading = t.closest("div")?.parentElement?.querySelector("h2")?.textContent?.trim();
    const rows: Cell[][] = [];
    t.querySelectorAll<HTMLTableRowElement>("tr").forEach((tr) => {
      const row: Cell[] = [];
      Array.from(tr.children).forEach((c) => {
        const cell = c as HTMLTableCellElement;
        if (cell.classList.contains("no-print")) return;
        row.push(cellValue(cell.innerText || cell.textContent || ""));
        for (let k = 1; k < (cell.colSpan || 1); k++) row.push("");
      });
      // a column of row actions is also dropped from colSpan'd footers: keep the row only when it has content
      if (row.some((v) => v !== "")) rows.push(row);
    });
    return { name: heading || `রিপোর্ট ${i + 1}`, rows };
  });
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Posts the scraped tables to the module's xlsx route and saves the file. */
export async function downloadReportXlsx(body: ExportPayload, fileName: string, exportUrl = "/api/rented-mill/export") {
  const res = await fetch(exportUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(String(res.status));
  download(await res.blob(), fileName);
}

const csvEscape = (v: Cell) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function ReportToolbar({
  basePath,
  from,
  to,
  extra = {},
  title,
  rangeLabel,
  millName,
  millAddress,
  fileName,
  sheets,
  exportUrl = "/api/rented-mill/export",
  children,
}: {
  basePath: string;
  from: string;
  to: string;
  /** other query params that must survive a date change (e.g. category) */
  extra?: Record<string, string>;
  title: string;
  rangeLabel: string;
  millName: string;
  millAddress: string;
  fileName: string;
  /** rows to export when the on-screen tables hold inputs (otherwise the visible tables are read) */
  sheets?: { name: string; rows: (string | number)[][] }[];
  /** where the Excel file is built (each module has its own access check) */
  exportUrl?: string;
  children?: React.ReactNode;
}) {
  const [busy, setBusy] = useState<"xlsx" | "csv" | null>(null);
  const single = from === to;
  const prev = shiftRange({ from, to }, -1);
  const next = shiftRange({ from, to }, 1);

  const href = (r: { from: string; to: string }) => {
    const p = new URLSearchParams({ ...extra, from: r.from, to: r.to });
    return `${basePath}?${p.toString()}`;
  };

  const payload = (): ExportPayload => ({
    title,
    millName,
    millAddress,
    rangeLabel,
    sheets: sheets ?? scrapeTables(),
  });

  async function exportXlsx() {
    setBusy("xlsx");
    try {
      await downloadReportXlsx(payload(), `${fileName}-${from}${single ? "" : `_${to}`}.xlsx`, exportUrl);
    } catch {
      alert("Excel ফাইল তৈরি করা যায়নি, আবার চেষ্টা করুন।");
    } finally {
      setBusy(null);
    }
  }

  function exportCsv() {
    setBusy("csv");
    try {
      const p = payload();
      const lines: string[] = [
        csvEscape(p.millName),
        csvEscape(p.title),
        csvEscape(`সময়কাল: ${p.rangeLabel}`),
        "",
      ];
      p.sheets.forEach((s) => {
        if (p.sheets.length > 1) lines.push(csvEscape(s.name));
        s.rows.forEach((r) => lines.push(r.map(csvEscape).join(",")));
        lines.push("");
      });
      // BOM so Excel opens the Bangla text as UTF-8
      download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `${fileName}-${from}${single ? "" : `_${to}`}.csv`);
    } finally {
      setBusy(null);
    }
  }

  const navBtn =
    "inline-flex items-center gap-1 rounded-lg border border-rule bg-white px-3 py-2 text-sm font-bold text-ink-900 shadow-2xs hover:bg-ink-50";
  const actBtn =
    "inline-flex items-center gap-1.5 rounded-lg border border-rule bg-white px-3 py-2 text-sm font-semibold text-ink-900 shadow-2xs hover:bg-ink-50 disabled:opacity-60";
  const dateInput = "rounded-lg border border-rule bg-white px-3 py-2 text-sm font-semibold text-ink-900";

  return (
    <div className="no-print flex flex-col gap-3 rounded-xl border border-rule bg-slate-50 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <Link href={href(prev)} className={navBtn} title={single ? "আগের দিন" : "আগের সমান সময়কাল"}>
          ← আগের দিন
        </Link>

        <form method="GET" action={basePath} className="flex flex-wrap items-end gap-3">
          {Object.entries(extra).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <label className="block text-xs font-bold text-slate-600">
            শুরুর তারিখ (From Date)
            <input type="date" name="from" defaultValue={from} required className={`mt-1 block ${dateInput}`} />
          </label>
          <label className="block text-xs font-bold text-slate-600">
            শেষের তারিখ (To Date)
            <input type="date" name="to" defaultValue={to} required className={`mt-1 block ${dateInput}`} />
          </label>
          <button type="submit" className="btn-primary text-sm">
            রিপোর্ট দেখুন
          </button>
        </form>

        <Link href={href(next)} className={navBtn} title={single ? "পরের দিন" : "পরের সমান সময়কাল"}>
          পরের দিন →
        </Link>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {children}
          <button type="button" onClick={() => window.print()} className={actBtn}>
            🖨️ প্রিন্ট / PDF
          </button>
          <button type="button" onClick={exportXlsx} disabled={busy !== null} className={actBtn}>
            📗 {busy === "xlsx" ? "তৈরি হচ্ছে…" : "Excel (XLSX)"}
          </button>
          <button type="button" onClick={exportCsv} disabled={busy !== null} className={actBtn}>
            📄 CSV
          </button>
        </div>
      </div>
      {!single && (
        <p className="text-xs font-semibold text-slate-500">
          নির্বাচিত সময়কাল: <b className="text-ink-900">{rangeLabel}</b> — আগের/পরের বাটনে একই দৈর্ঘ্যের সময়কালে যাবে।
        </p>
      )}
    </div>
  );
}
