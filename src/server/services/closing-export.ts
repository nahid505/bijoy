import "server-only";
import type { Archive, ArchiveTable, TableCell } from "./closing";
import { toDateInput } from "@/lib/format";

const used = new Set<string>();
function sheetName(raw: string) {
  const base = raw.replace(/[\\/*?:[\]]/g, " ").trim().slice(0, 28) || "Sheet";
  let n = base, i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
}

/** Multi-sheet workbook: summary, every chapter table, then the raw vouchers / stock movements. */
export async function closingWorkbook(a: Archive): Promise<Buffer> {
  used.clear();
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Bijoy Lenden";

  const head = (ws: import("exceljs").Worksheet, title: string) => {
    ws.addRow([a.business.name]).font = { bold: true, size: 14 };
    ws.addRow([title]).font = { bold: true, size: 12 };
    ws.addRow([`সময়কাল: ${a.from} থেকে ${a.to}`]);
    ws.addRow([]);
  };
  const cellValue = (v: TableCell) => (v === null || v === undefined ? null : v);
  const addTable = (ws: import("exceljs").Worksheet, t: ArchiveTable, withTitle: boolean) => {
    if (withTitle) ws.addRow([t.title]).font = { bold: true };
    const h = ws.addRow(t.columns.map((c) => c.label));
    h.font = { bold: true };
    h.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE3E9F1" } }; c.border = { bottom: { style: "thin" } }; });
    for (const r of t.rows) ws.addRow(t.columns.map((c) => cellValue(r[c.key])));
    if (t.totals) {
      const row = ws.addRow(t.columns.map((c) => cellValue(t.totals![c.key])));
      row.font = { bold: true };
      row.eachCell((c) => (c.border = { top: { style: "double" } }));
    }
    ws.addRow([]);
  };
  const fmtCols = (ws: import("exceljs").Worksheet, cols: ArchiveTable["columns"]) => {
    cols.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.format === "money" || c.format === "qty" ? 16 : c.format === "date" ? 13 : Math.max(16, c.label.length + 6);
      if (c.format === "money") col.numFmt = "#,##0.00;[Red]-#,##0.00";
      if (c.format === "qty") col.numFmt = "#,##0.###";
      if (c.format === "date") col.numFmt = "dd-mm-yyyy";
    });
  };

  const sum = wb.addWorksheet(sheetName("সারসংক্ষেপ"));
  head(sum, "হিসাব সমাপনী — সারসংক্ষেপ");
  for (const s of a.summary) {
    const r = sum.addRow([s.label, s.value]);
    if (s.money) r.getCell(2).numFmt = "#,##0.00";
  }
  sum.getColumn(1).width = 34; sum.getColumn(2).width = 20;

  for (const ch of a.chapters) {
    for (const t of ch.tables) {
      const ws = wb.addWorksheet(sheetName(`${ch.no}-${t.title}`));
      head(ws, `অধ্যায় ${ch.no}: ${t.title}`);
      addTable(ws, t, false);
      fmtCols(ws, t.columns);
    }
  }
  for (const t of a.extraSheets) {
    const ws = wb.addWorksheet(sheetName(t.title));
    head(ws, t.title);
    addTable(ws, t, false);
    fmtCols(ws, t.columns);
  }
  void toDateInput;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
