import "server-only";
// Combined / average view of several milling batches: the same numbers as the single batch page (/production/[id]) —
// FIFO raw cost and the average selling rate come from millingProfitAnalysis — added up per product.
import { num, prisma } from "@/lib/db";
import { round2, round3 } from "@/lib/calc";
import { bagUnits, lineBags, millingProfitAnalysis, toKg } from "./rice-mill";
import { isPackagingInput, packagingProductIds } from "./packaging-lines";

const WEIGHT = /কেজি|kg|মণ|mon|টন|ton|গ্রাম|gram/i;

/** Empty packing bags consumed by a batch: counted in pieces — never weight, so never part of paddy, yield or loss. */
export interface BatchPackagingRow {
  productId: string;
  name: string;
  qty: number;
  cost: number;
}

export interface BatchInputRow {
  productId: string;
  name: string;
  kg: number;
  bags: number;
  /** cost of the lines that have a bag count — the base of the per-bag rate */
  baggedCost: number;
  cost: number;
}

export interface BatchOutputRow {
  productId: string;
  name: string;
  code: string | null;
  kg: number;
  bags: number;
  baggedRevenue: number;
  revenue: number;
}

export async function combinedBatchSummary(businessId: string, voucherIds: string[]) {
  const [vouchers, bagOf, bagProducts] = await Promise.all([
    prisma.voucher.findMany({
      where: { businessId, type: "PRODUCTION", id: { in: voucherIds } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      include: {
        items: {
          orderBy: { lineNo: "asc" },
          include: {
            product: { select: { name: true, code: true, unitId: true, unit: { select: { id: true, name: true } } } },
            unit: { select: { name: true, baseUnitId: true } },
            warehouse: { select: { name: true } },
          },
        },
      },
    }),
    bagUnits(businessId),
    packagingProductIds(businessId),
  ]);

  const inputs = new Map<string, BatchInputRow>();
  const outputs = new Map<string, BatchOutputRow>();
  const packaging = new Map<string, BatchPackagingRow>();
  const godowns = new Set<string>();
  let nonWeightLines = 0;

  // a few batches at a time: each analysis walks the stock movements of its raw material
  for (let start = 0; start < vouchers.length; start += 4) {
    const chunk = vouchers.slice(start, start + 4);
    const analyses = await Promise.all(chunk.map((v) => millingProfitAnalysis(businessId, v.id)));
    chunk.forEach((v, n) => {
      const analysis = analyses[n];
      for (const i of v.items) {
        if (i.warehouse?.name) godowns.add(i.warehouse.name);
        const unit = i.product.unit.name;
        const isPackaging = i.direction < 0 && isPackagingInput(bagProducts, { productId: i.productId, unit, name: i.product.name });
        if (isPackaging) {
          const cost = analysis?.rawInputs.find((r) => r.id === i.id)?.fifoCost ?? num(i.costAmount);
          const row = packaging.get(i.productId) ?? { productId: i.productId, name: i.product.name, qty: 0, cost: 0 };
          row.qty = round3(row.qty + num(i.baseQuantity));
          row.cost = round2(row.cost + cost);
          packaging.set(i.productId, row);
          continue;
        }
        if (!WEIGHT.test(unit)) nonWeightLines++;
        const kg = round3(toKg(num(i.baseQuantity), unit));
        const extra = i as { emptyBagProductId?: string | null; bagCount?: number | null; totalBags?: number | null };
        const noBag = i.direction > 0 && (!extra.emptyBagProductId || extra.emptyBagProductId === "NONE");
        const bags = noBag ? null : extra.bagCount ? Number(extra.bagCount) : extra.totalBags ? Number(extra.totalBags) : lineBags(i, bagOf);

        if (i.direction < 0) {
          const cost = analysis?.rawInputs.find((r) => r.id === i.id)?.fifoCost ?? num(i.costAmount);
          const row = inputs.get(i.productId) ?? { productId: i.productId, name: i.product.name, kg: 0, bags: 0, baggedCost: 0, cost: 0 };
          row.kg = round3(row.kg + kg);
          row.cost = round2(row.cost + cost);
          if (bags) {
            row.bags = round2(row.bags + bags);
            row.baggedCost = round2(row.baggedCost + cost);
          }
          inputs.set(i.productId, row);
        } else if (i.direction > 0) {
          const revenue = analysis?.items.find((it) => it.id === i.id)?.potentialRevenue ?? 0;
          const row = outputs.get(i.productId) ?? { productId: i.productId, name: i.product.name, code: i.product.code, kg: 0, bags: 0, baggedRevenue: 0, revenue: 0 };
          row.kg = round3(row.kg + kg);
          row.revenue = round2(row.revenue + revenue);
          if (bags) {
            row.bags = round2(row.bags + bags);
            row.baggedRevenue = round2(row.baggedRevenue + revenue);
          }
          outputs.set(i.productId, row);
        }
      }
    });
  }

  const inputRows = [...inputs.values()].sort((a, b) => b.kg - a.kg);
  const outputRows = [...outputs.values()].sort((a, b) => b.kg - a.kg);
  const inKg = round3(inputRows.reduce((s, r) => s + r.kg, 0));
  const inBags = round2(inputRows.reduce((s, r) => s + r.bags, 0));
  const rawCost = round2(inputRows.reduce((s, r) => s + r.cost, 0));
  const packagingRows = [...packaging.values()].sort((a, b) => b.qty - a.qty);
  const packagingQty = round3(packagingRows.reduce((s, r) => s + r.qty, 0));
  const packagingCost = round2(packagingRows.reduce((s, r) => s + r.cost, 0));
  const totalCost = round2(rawCost + packagingCost);
  const outKg = round3(outputRows.reduce((s, r) => s + r.kg, 0));
  const outBags = round2(outputRows.reduce((s, r) => s + r.bags, 0));
  const revenue = round2(outputRows.reduce((s, r) => s + r.revenue, 0));
  const profit = round2(revenue - totalCost);
  const lossKg = round3(inKg - outKg);

  return {
    count: vouchers.length,
    voucherNos: vouchers.map((v) => v.voucherNo),
    godowns: [...godowns],
    nonWeightLines,
    inputs: inputRows,
    outputs: outputRows,
    inKg,
    inBags,
    rawCost,
    packaging: packagingRows,
    packagingQty,
    packagingCost,
    totalCost,
    outKg,
    outBags,
    revenue,
    profit,
    marginPct: revenue > 0 ? round2((profit / revenue) * 100) : 0,
    perBatchProfit: vouchers.length ? round2(profit / vouchers.length) : 0,
    lossKg,
    lossPct: inKg > 0 ? round2((lossKg / inKg) * 100) : 0,
  };
}
