import "server-only";
import { prisma } from "@/lib/db";
import { round2, round3, round4 } from "@/lib/calc";
import { formatQty } from "@/lib/format";
import { UserError } from "@/lib/errors";
import type { StockTransferInput } from "@/lib/validation";
import { assertNotLocked, type Ctx, type Tx } from "./accounting";
import { lockProducts, warehouseStock } from "./inventory";
import { revalueProducts } from "./posting";
import { audit } from "../audit";
import { assertUnlocked } from "../entry-lock";

export const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 };

/** The item lines of a transfer and, per line, stock out of the sender godown and into the receiver. */
async function writeLines(tx: Tx, businessId: string, transferId: string, input: StockTransferInput, productMap: Map<string, { avgCost: unknown; purchasePrice: unknown }>) {
  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    const p = productMap.get(item.productId)!;
    const unitCost = Number(p.avgCost) > 0 ? Number(p.avgCost) : Number(p.purchasePrice);
    const qty = round3(item.quantity);

    const transferItem = await tx.stockTransferItem.create({
      data: {
        transferId,
        productId: item.productId,
        quantity: qty,
        unitCost: round4(unitCost),
        batchNo: item.batchNo?.trim() || null,
        lineNo: i + 1,
      },
    });

    // Stock out from sender warehouse
    await tx.stockMovement.create({
      data: {
        businessId: businessId,
        productId: item.productId,
        warehouseId: input.fromWarehouseId,
        transferId,
        transferItemId: transferItem.id,
        type: "TRANSFER_OUT",
        date: input.date,
        quantityIn: 0,
        quantityOut: qty,
        unitCost: round4(unitCost),
        value: round2(qty * unitCost),
        batchNo: item.batchNo?.trim() || null,
      },
    });

    // Stock in to destination warehouse
    await tx.stockMovement.create({
      data: {
        businessId: businessId,
        productId: item.productId,
        warehouseId: input.toWarehouseId,
        transferId,
        transferItemId: transferItem.id,
        type: "TRANSFER_IN",
        date: input.date,
        quantityIn: qty,
        quantityOut: 0,
        unitCost: round4(unitCost),
        value: round2(qty * unitCost),
        batchNo: item.batchNo?.trim() || null,
      },
    });
  }
}

const APPROVED = "VERIFIED";

/** Approve (lock) or unlock a transfer. The caller checks that the user is the owner / a super admin. */
export async function setStockTransferApproval(ctx: Ctx, transferId: string, approved: boolean) {
  const transfer = await prisma.stockTransfer.findFirst({ where: { id: transferId, businessId: ctx.businessId } });
  if (!transfer) throw new UserError("মাল হস্তান্তরের রেকর্ড পাওয়া যায়নি");
  await prisma.stockTransfer.update({ where: { id: transfer.id }, data: { status: approved ? APPROVED : "COMPLETED" } });
  await audit({ businessId: ctx.businessId, userId: ctx.userId, action: "UPDATE", entity: "StockTransfer", entityId: transfer.id, details: { transferNo: transfer.transferNo, approved } });
}

export async function createStockTransfer(ctx: Ctx, input: StockTransferInput) {
  if (input.fromWarehouseId === input.toWarehouseId) {
    throw new UserError("প্রেরক ও প্রাপক গুদাম একই হতে পারবে না");
  }

  return prisma.$transaction(async (tx) => {
    await assertNotLocked(tx, ctx.businessId, input.date);

    // Verify warehouses belong to business
    const fromWh = await tx.warehouse.findFirst({
      where: { id: input.fromWarehouseId, businessId: ctx.businessId },
    });
    if (!fromWh) throw new UserError("প্রেরক গুদামটি পাওয়া যায়নি");

    const toWh = await tx.warehouse.findFirst({
      where: { id: input.toWarehouseId, businessId: ctx.businessId },
    });
    if (!toWh) throw new UserError("প্রাপক গুদামটি পাওয়া যায়নি");

    // Lock products for concurrent safety
    const productIds = [...new Set(input.items.map((i) => i.productId))];
    await lockProducts(tx, productIds);

    // Fetch product details
    const products = await tx.product.findMany({
      where: { id: { in: productIds }, businessId: ctx.businessId },
      include: { unit: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    // Check available stock in fromWarehouse for each product
    // Sum requested quantity per product in case same product added on multiple lines
    const qtyByProduct = new Map<string, number>();
    for (const item of input.items) {
      qtyByProduct.set(item.productId, round3((qtyByProduct.get(item.productId) ?? 0) + item.quantity));
    }

    for (const pId of qtyByProduct.keys()) {
      const p = productMap.get(pId);
      if (!p) throw new UserError("নির্বাচিত পণ্য পাওয়া যায়নি");
    }

    // Generate sequence number TRF-00001
    const counter = await tx.counter.upsert({
      where: { businessId_key: { businessId: ctx.businessId, key: "STOCK_TRANSFER" } },
      create: { businessId: ctx.businessId, key: "STOCK_TRANSFER", value: 1 },
      update: { value: { increment: 1 } },
    });
    const transferNo = `TRF-${String(counter.value).padStart(5, "0")}`;

    // Create StockTransfer
    const transfer = await tx.stockTransfer.create({
      data: {
        businessId: ctx.businessId,
        transferNo,
        date: input.date,
        fromWarehouseId: input.fromWarehouseId,
        toWarehouseId: input.toWarehouseId,
        vehicleNo: input.vehicleNo?.trim() || null,
        driverName: input.driverName?.trim() || null,
        notes: input.notes?.trim() || null,
        createdById: ctx.userId,
      },
    });

    await writeLines(tx, ctx.businessId, transfer.id, input, productMap);

    // Recalculate stock and ensure no negative stock across the whole timeline
    await revalueProducts(tx, ctx.businessId, productIds);

    await audit({
      businessId: ctx.businessId,
      userId: ctx.userId,
      action: "CREATE",
      entity: "StockTransfer",
      entityId: transfer.id,
      details: {
        transferNo,
        fromWarehouse: fromWh.name,
        toWarehouse: toWh.name,
        itemsCount: input.items.length,
      },
    });

    return { id: transfer.id, transferNo };
  }, TX_OPTIONS);
}

/**
 * Edits a transfer in place (same TRF number): the old lines and their stock movements are removed and the new ones written in the
 * same transaction, then every product touched before or after is replayed, so nothing is counted twice.
 */
export async function updateStockTransfer(ctx: Ctx, transferId: string, input: StockTransferInput) {
  if (input.fromWarehouseId === input.toWarehouseId) {
    throw new UserError("প্রেরক ও প্রাপক গুদাম একই হতে পারবে না");
  }

  return prisma.$transaction(async (tx) => {
    const old = await tx.stockTransfer.findFirst({ where: { id: transferId, businessId: ctx.businessId }, include: { items: true } });
    if (!old) throw new UserError("মাল হস্তান্তরের রেকর্ড পাওয়া যায়নি");
    assertUnlocked(old);
    // neither the old day nor the new one may be inside the closed period
    await assertNotLocked(tx, ctx.businessId, old.date, input.date);

    const [fromWh, toWh] = await Promise.all([
      tx.warehouse.findFirst({ where: { id: input.fromWarehouseId, businessId: ctx.businessId } }),
      tx.warehouse.findFirst({ where: { id: input.toWarehouseId, businessId: ctx.businessId } }),
    ]);
    if (!fromWh) throw new UserError("প্রেরক গুদামটি পাওয়া যায়নি");
    if (!toWh) throw new UserError("প্রাপক গুদামটি পাওয়া যায়নি");

    const newIds = [...new Set(input.items.map((i) => i.productId))];
    const allIds = [...new Set([...old.items.map((i) => i.productId), ...newIds])];
    await lockProducts(tx, allIds);
    const products = await tx.product.findMany({ where: { id: { in: newIds }, businessId: ctx.businessId } });
    if (products.length !== newIds.length) throw new UserError("নির্বাচিত পণ্য পাওয়া যায়নি");

    await tx.stockMovement.deleteMany({ where: { businessId: ctx.businessId, transferId: old.id } });
    await tx.stockTransferItem.deleteMany({ where: { transferId: old.id } });
    await tx.stockTransfer.update({
      where: { id: old.id },
      data: {
        date: input.date,
        fromWarehouseId: input.fromWarehouseId,
        toWarehouseId: input.toWarehouseId,
        vehicleNo: input.vehicleNo?.trim() || null,
        driverName: input.driverName?.trim() || null,
        notes: input.notes?.trim() || null,
      },
    });
    await writeLines(tx, ctx.businessId, old.id, input, new Map(products.map((p) => [p.id, p])));
    await revalueProducts(tx, ctx.businessId, allIds);

    await audit({
      businessId: ctx.businessId,
      userId: ctx.userId,
      action: "UPDATE",
      entity: "StockTransfer",
      entityId: old.id,
      details: {
        transferNo: old.transferNo,
        before: { date: old.date.toISOString(), fromWarehouseId: old.fromWarehouseId, toWarehouseId: old.toWarehouseId, items: old.items.map((i) => ({ productId: i.productId, quantity: Number(i.quantity) })) },
        after: { date: input.date.toISOString(), fromWarehouseId: input.fromWarehouseId, toWarehouseId: input.toWarehouseId, items: input.items.map((i) => ({ productId: i.productId, quantity: i.quantity })) },
      },
    });

    return { id: old.id, transferNo: old.transferNo };
  }, TX_OPTIONS);
}

export async function deleteStockTransfer(ctx: Ctx, transferId: string) {
  return prisma.$transaction(async (tx) => {
    const transfer = await tx.stockTransfer.findFirst({
      where: { id: transferId, businessId: ctx.businessId },
      include: { items: true, fromWarehouse: true, toWarehouse: true },
    });
    if (!transfer) throw new UserError("মাল হস্তান্তরের রেকর্ড পাওয়া যায়নি");

    assertUnlocked(transfer);
    await assertNotLocked(tx, ctx.businessId, transfer.date);

    // the ledger rows may name a product the item lines no longer do
    const moved = await tx.stockMovement.findMany({ where: { businessId: ctx.businessId, transferId: transfer.id }, select: { productId: true } });
    const productIds = [...new Set([...transfer.items, ...moved].map((i) => i.productId))];
    await lockProducts(tx, productIds);

    // Delete explicitly: the production MySQL tables have no foreign keys, so nothing cascades there
    await tx.stockMovement.deleteMany({ where: { businessId: ctx.businessId, transferId: transfer.id } });
    await tx.stockTransferItem.deleteMany({ where: { transferId: transfer.id } });
    await tx.stockTransfer.delete({ where: { id: transfer.id } });

    // Replay products timeline after removing the movements
    await revalueProducts(tx, ctx.businessId, productIds);

    await audit({
      businessId: ctx.businessId,
      userId: ctx.userId,
      action: "DELETE",
      entity: "StockTransfer",
      entityId: transfer.id,
      details: {
        transferNo: transfer.transferNo,
        fromWarehouse: transfer.fromWarehouse.name,
        toWarehouse: transfer.toWarehouse.name,
      },
    });

    return { success: true };
  }, TX_OPTIONS);
}

/**
 * Ledger rows of transfers that no longer exist (deleted before the rows were removed with them).
 * A row counts only when it is a transfer movement and its transfer record is missing.
 */
export async function findOrphanTransferMovements(db: Tx | typeof prisma, businessId: string) {
  const rows = await db.stockMovement.findMany({
    where: { businessId, type: { in: ["TRANSFER_IN", "TRANSFER_OUT"] } },
    select: { id: true, transferId: true },
  });
  const ids = [...new Set(rows.flatMap((r) => (r.transferId ? [r.transferId] : [])))];
  const alive = new Set((await db.stockTransfer.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((t) => t.id));
  const orphanIds = rows.filter((r) => !r.transferId || !alive.has(r.transferId)).map((r) => r.id);
  if (orphanIds.length === 0) return [];
  return db.stockMovement.findMany({
    where: { id: { in: orphanIds } },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    include: { product: { select: { name: true } }, warehouse: { select: { name: true } } },
  });
}

/**
 * Removes those rows and replays the stock of the products they touched. The removed rows are written to the audit log in
 * full. `expected` is the number of rows the user saw and confirmed; if it changed meanwhile nothing is deleted.
 */
export async function removeOrphanTransferMovements(ctx: Ctx, expected: number) {
  return prisma.$transaction(async (tx) => {
    const rows = await findOrphanTransferMovements(tx, ctx.businessId);
    if (rows.length !== expected) throw new UserError("তালিকা বদলে গেছে — পাতাটি রিফ্রেশ করে আবার দেখুন");
    if (rows.length === 0) return 0;
    await assertNotLocked(tx, ctx.businessId, ...rows.map((r) => r.date));

    const productIds = [...new Set(rows.map((r) => r.productId))];
    await lockProducts(tx, productIds);
    await tx.stockMovement.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
    const transferIds = [...new Set(rows.flatMap((r) => (r.transferId ? [r.transferId] : [])))];
    await tx.stockTransferItem.deleteMany({ where: { transferId: { in: transferIds } } });
    await revalueProducts(tx, ctx.businessId, productIds);

    await audit({
      businessId: ctx.businessId,
      userId: ctx.userId,
      action: "DELETE",
      entity: "StockTransfer",
      entityId: "orphan-cleanup",
      details: {
        removed: rows.map(({ product, warehouse, ...m }) => ({
          ...m,
          productName: product.name,
          warehouseName: warehouse.name,
          date: m.date.toISOString(),
          createdAt: m.createdAt.toISOString(),
          expiryDate: m.expiryDate?.toISOString() ?? null,
          quantityIn: Number(m.quantityIn),
          quantityOut: Number(m.quantityOut),
          unitCost: Number(m.unitCost),
          value: Number(m.value),
        })),
      },
    });
    return rows.length;
  }, TX_OPTIONS);
}

export async function listStockTransfers(businessId: string, limit = 50) {
  return prisma.stockTransfer.findMany({
    where: { businessId },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: limit,
    include: {
      fromWarehouse: { select: { id: true, name: true } },
      toWarehouse: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
      items: {
        include: {
          product: {
            select: { id: true, name: true, code: true, unit: { select: { name: true } } },
          },
        },
        orderBy: { lineNo: "asc" },
      },
    },
  });
}

export async function getStockTransferForPrint(businessId: string, transferId: string) {
  return prisma.stockTransfer.findFirst({
    where: { id: transferId, businessId },
    include: {
      business: true,
      fromWarehouse: true,
      toWarehouse: true,
      createdBy: { select: { id: true, name: true } },
      items: {
        include: {
          product: {
            select: { id: true, name: true, code: true, unit: { select: { name: true } } },
          },
        },
        orderBy: { lineNo: "asc" },
      },
    },
  });
}
