import "server-only";
// গোডাউন (warehouse) filter shared by the purchase / sales reports.
//   ?warehouseId=            (empty / ALL)  → all godowns together (যৌথ)
//   ?warehouseId=NONE                       → only entries with no godown ("অনির্ধারিত")
//   ?warehouseId=<id>                       → that godown only
// An inventory line's godown is the line's own warehouse, else its voucher's; neither → unassigned (never an error).
import { prisma } from "@/lib/db";

export const NO_GODOWN = "NONE";
export const UNASSIGNED_GODOWN = "অনির্ধারিত / সাধারণ";
export const ALL_GODOWNS = "সব গোডাউন (যৌথ)";

export type GodownSel = { kind: "all" } | { kind: "none" } | { kind: "one"; id: string };

export function godownSel(param?: string | null): GodownSel {
  const v = (param ?? "").trim();
  if (!v || v.toUpperCase() === "ALL") return { kind: "all" };
  if (v === NO_GODOWN) return { kind: "none" };
  return { kind: "one", id: v };
}

/** Does an effective godown id (line warehouse ?? voucher warehouse) belong to the selection? */
export function godownMatches(sel: GodownSel, effectiveId: string | null | undefined): boolean {
  if (sel.kind === "all") return true;
  if (sel.kind === "none") return !effectiveId;
  return effectiveId === sel.id;
}

export const godownName = (name?: string | null) => name || UNASSIGNED_GODOWN;

export async function listGodowns(businessId: string) {
  return prisma.warehouse.findMany({ where: { businessId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}

/** "সব গোডাউন (যৌথ)" / the godown's name / "অনির্ধারিত / সাধারণ" — for headings, print and exports. */
export async function godownLabel(businessId: string, sel: GodownSel): Promise<string> {
  if (sel.kind === "all") return ALL_GODOWNS;
  if (sel.kind === "none") return UNASSIGNED_GODOWN;
  const w = await prisma.warehouse.findFirst({ where: { id: sel.id, businessId }, select: { name: true } });
  return w?.name ?? ALL_GODOWNS; // an unknown id behaves like "all"
}

/** An unknown id is treated as "all" so a stale link never shows an empty report. */
export async function resolveGodown(businessId: string, param?: string | null): Promise<GodownSel> {
  const sel = godownSel(param);
  if (sel.kind !== "one") return sel;
  const ok = await prisma.warehouse.findFirst({ where: { id: sel.id, businessId }, select: { id: true } });
  return ok ? sel : { kind: "all" };
}

/** Share of a voucher's line value that falls in the selection (voucher-level discount / VAT / paid follow it). */
export function share(matched: number, all: number, matchedCount: number, allCount: number): number {
  if (allCount === 0 || matchedCount === allCount) return 1;
  if (all > 0) return matched / all;
  return matchedCount / allCount;
}
