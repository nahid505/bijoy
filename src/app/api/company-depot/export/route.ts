import { NextResponse, type NextRequest } from "next/server";
import { getContext, can } from "@/server/auth";
import { businessModules } from "@/lib/business-types";
import { COMPANY_DEPOT_ACCESS } from "@/lib/permissions";
import { reportXlsxResponse } from "@/server/report-xlsx";

export const dynamic = "force-dynamic";

/** ডিপো কমিশন ও ব্যয় হিসাব: builds the xlsx from the report tables on screen; needs the view permission. */
export async function POST(req: NextRequest) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!businessModules(ctx.business.businessTypes).has("COMPANY_DEPOT") || !can(ctx, COMPANY_DEPOT_ACCESS.view)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return reportXlsxResponse(req, "company-depot-report.xlsx");
}
