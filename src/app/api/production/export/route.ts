import { NextResponse, type NextRequest } from "next/server";
import { getContext, can } from "@/server/auth";
import { RICE_MILL_ACCESS } from "@/lib/rice-mill";
import { reportXlsxResponse } from "@/server/report-xlsx";

export const dynamic = "force-dynamic";

/** উৎপাদন / মিলিং: builds the xlsx from the production rows on screen (godown included); needs the milling view permission. */
export async function POST(req: NextRequest) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!can(ctx, RICE_MILL_ACCESS.millingView)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return reportXlsxResponse(req, "production-report.xlsx");
}
