"use client";

// Print / Excel / CSV buttons of the production list. The rows (with the selected গোডাউন) are built on the server for
// the whole filtered list, so the files hold exactly what the filters show — not only the visible page.
import { useState } from "react";

type Cell = string | number;

const csvEscape = (v: Cell) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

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

export function ProductionExport({ title, business, address, rangeLabel, godown, rows = [], sheets, fileName }: {
  title: string; business: string; address: string; rangeLabel: string; godown: string; rows?: Cell[][];
  /** several tables: one Excel sheet each, one after the other in the CSV (replaces `rows`) */
  sheets?: { name: string; rows: Cell[][] }[]; fileName: string;
}) {
  const tables = sheets ?? [{ name: "উৎপাদন", rows }];
  const [busy, setBusy] = useState<"xlsx" | "csv" | null>(null);
  const range = `${rangeLabel} · গোডাউন: ${godown}`;
  const btn = "inline-flex items-center gap-1.5 rounded-lg border border-rule bg-white px-3 py-2 text-base font-semibold text-ink-900 shadow-2xs hover:bg-ink-50 disabled:opacity-60";

  async function xlsx() {
    setBusy("xlsx");
    try {
      const res = await fetch("/api/production/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, millName: business, millAddress: address, rangeLabel: range, sheets: tables }),
      });
      if (!res.ok) throw new Error(String(res.status));
      download(await res.blob(), `${fileName}.xlsx`);
    } catch {
      alert("Excel ফাইল তৈরি করা যায়নি, আবার চেষ্টা করুন।");
    } finally {
      setBusy(null);
    }
  }

  function csv() {
    setBusy("csv");
    try {
      const lines = [csvEscape(business), csvEscape(title), csvEscape(`সময়কাল: ${range}`), ...tables.flatMap((s) => ["", ...(sheets ? [csvEscape(s.name)] : []), ...s.rows.map((r) => r.map(csvEscape).join(","))])];
      download(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `${fileName}.csv`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => window.print()} className={btn}>🖨️ প্রিন্ট / PDF</button>
      <button type="button" onClick={xlsx} disabled={busy !== null} className={btn}>📗 {busy === "xlsx" ? "তৈরি হচ্ছে…" : "Excel (XLSX)"}</button>
      <button type="button" onClick={csv} disabled={busy !== null} className={btn}>📄 CSV</button>
    </div>
  );
}
