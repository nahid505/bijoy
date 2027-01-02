import { NextRequest, NextResponse } from "next/server";
import { WORK_KINDS, WORK_MODULES } from "@/lib/my-daily-work";
import { withTenantContext } from "@/lib/tenant-isolation";
import { getContext } from "@/server/auth";
import { canSeeOthers, myDailyWork, workTime } from "@/server/reports/my-daily-work";

export const dynamic = "force-dynamic";

/** A cell starting with = + - @ would run as a formula in a spreadsheet. */
const cell = (v: string | number) => {
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return `"${s.replace(/"/g, '""')}"`;
};

/** The signed-in user's work (today by default); ?userId= is for a Super Admin / owner. ?format=csv downloads it. */
export async function GET(req: NextRequest) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = Object.fromEntries(req.nextUrl.searchParams.entries());
  if (q.userId && q.userId !== ctx.user.id && !canSeeOthers(ctx)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  return withTenantContext(ctx.business.id, async () => {
    const data = await myDailyWork(ctx, q);
    if (q.format !== "csv") {
      const { users: _users, ...body } = data;
      return NextResponse.json({ tenantId: ctx.business.id, ...body }, { headers: { "Cache-Control": "no-store" } });
    }
    const lines = [
      ["সময়", "ব্যবহারকারী", "ভাউচার নং", "মডিউল", "বিবরণ", "অ্যাকশন", "টাকা"],
      ...data.rows.map((r) => [workTime(r.createdAt), r.actorName, r.voucherNo ?? "", WORK_MODULES[r.module], r.label, WORK_KINDS[r.kind], r.amount ?? ""]),
    ];
    const csv = "﻿" + lines.map((l) => l.map(cell).join(",")).join("\r\n");
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="my-daily-work-${data.range.from}_${data.range.to}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
