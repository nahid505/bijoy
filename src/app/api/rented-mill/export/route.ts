import { NextResponse, type NextRequest } from "next/server";
import { getContext } from "@/server/auth";
import { getRentedMillSettings, resolveRentedMillRole } from "@/lib/rented-mill";
import { reportXlsxResponse } from "@/server/report-xlsx";

export const dynamic = "force-dynamic";

/** Builds the xlsx from the report tables the browser is showing; same access rule as the report pages. */
export async function POST(req: NextRequest) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const settings = await getRentedMillSettings();
  if (resolveRentedMillRole(ctx, settings) === "GUEST") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return reportXlsxResponse(req, "rented-mill-report.xlsx");
}
