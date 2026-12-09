import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getContext } from "@/server/auth";
import { getRentedMillSettings, resolveRentedMillRole } from "@/lib/rented-mill";

export const dynamic = "force-dynamic";

type Cell = string | number;

const clean = (s: unknown, max = 200) => String(s ?? "").slice(0, max);
// a cell that starts with = + - @ would run as a formula when the sheet is opened (text stays text in xlsx, but be safe)
const safeText = (s: string) => (/^[=+@]/.test(s) ? `'${s}` : s);

/** Builds the xlsx from the report tables the browser is showing; same access rule as the report pages. */
export async function POST(req: NextRequest) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const settings = await getRentedMillSettings();
  if (resolveRentedMillRole(ctx, settings) === "GUEST") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const sheetsIn: { name: string; rows: Cell[][] }[] = Array.isArray(body?.sheets) ? body.sheets.slice(0, 6) : [];
  if (sheetsIn.length === 0) return NextResponse.json({ error: "no data" }, { status: 400 });

  const wb = new ExcelJS.Workbook();
  wb.creator = "বিজয় লেনদেন";
  const used = new Set<string>();

  sheetsIn.forEach((s, i) => {
    let name = clean(s.name, 28).replace(/[\\/?*[\]:]/g, " ").trim() || `রিপোর্ট ${i + 1}`;
    while (used.has(name)) name = `${name.slice(0, 25)} ${i + 1}`;
    used.add(name);
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 5 }] });
    const rows = (Array.isArray(s.rows) ? s.rows : []).slice(0, 5000);
    const cols = Math.max(1, ...rows.map((r) => (Array.isArray(r) ? r.length : 0)));

    ws.addRow([clean(body.millName)]).font = { bold: true, size: 14 };
    ws.addRow([clean(body.millAddress)]);
    ws.addRow([clean(body.title)]).font = { bold: true, size: 12 };
    ws.addRow([`সময়কাল: ${clean(body.rangeLabel)}`]);
    ws.addRow([]);
    for (let r = 1; r <= 4; r++) ws.mergeCells(r, 1, r, cols);

    rows.forEach((r, idx) => {
      const row = ws.addRow((Array.isArray(r) ? r : []).map((v) => (typeof v === "number" ? v : safeText(clean(v, 500)))));
      if (idx === 0) {
        row.font = { bold: true };
        row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      }
      row.eachCell((c) => {
        c.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
        if (typeof c.value === "number") c.alignment = { horizontal: "right" };
      });
    });
    for (let c = 1; c <= cols; c++) ws.getColumn(c).width = c === 2 ? 34 : 18;
  });

  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="rented-mill-report.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
