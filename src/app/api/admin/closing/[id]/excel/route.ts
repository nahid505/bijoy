import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withBypassTenantCheck } from "@/lib/tenant-isolation";
import { assertSuperAdmin } from "@/server/super-admin";
import { closingArchive } from "@/server/services/closing";
import { closingWorkbook } from "@/server/services/closing-export";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Multi-sheet Excel of the period about to be closed. Serving it is what unlocks the next wizard step. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { await assertSuperAdmin(); } catch { return NextResponse.json({ error: "forbidden" }, { status: 403 }); }
  const { id } = await params;
  const rec = await withBypassTenantCheck(async () => await prisma.periodClosing.findUnique({ where: { id } }));
  if (!rec || rec.status !== "DRAFT") return NextResponse.json({ error: "not found" }, { status: 404 });
  const cutoff = rec.cutoffDate.toISOString().slice(0, 10);
  const archive = await closingArchive(rec.businessId, cutoff);
  if (archive.preview.digest !== rec.digest) return NextResponse.json({ error: "ডেটা বদলেছে — আবার ধাপ ২ থেকে শুরু করুন" }, { status: 409 });
  const buf = await closingWorkbook(archive);
  const name = `closing-${cutoff}.xlsx`;
  await withBypassTenantCheck(async () => await prisma.periodClosing.update({ where: { id }, data: { excelAt: new Date(), excelName: name, printAt: null } }));
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
