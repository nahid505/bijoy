import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createBusiness } from "@/server/services/bootstrap";
import type { Ctx } from "@/server/services/accounting";
import { saveProduct } from "@/server/services/master";
import { warehouseStock } from "@/server/services/inventory";
import { productSchema, stockTransferSchema } from "@/lib/validation";
import {
  createStockTransfer,
  deleteStockTransfer,
  listStockTransfers,
  getStockTransferForPrint,
  updateStockTransfer,
  setStockTransferApproval,
  findOrphanTransferMovements,
  removeOrphanTransferMovements,
} from "@/server/services/stock-transfer";

const run = process.env.TEST_DATABASE_URL || process.env.TEST_MYSQL_URL ? describe : describe.skip;

run("Warehouse Stock Transfer Integration Tests", () => {
  let ctx: Ctx;
  let unitId: string;
  let wh1Id: string;
  let wh2Id: string;
  let productId: string;

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { name: "TransferTester", email: `trf${Date.now()}@test.local`, passwordHash: "x" },
    });
    const business = await prisma.$transaction((tx) =>
      createBusiness(tx, { name: "হস্তান্তর টেস্ট রাইস মিল", ownerUserId: user.id, businessType: "RICE_MILL" }),
    );
    ctx = { businessId: business.id, userId: user.id };
    unitId = (await prisma.unit.findFirstOrThrow({ where: { businessId: ctx.businessId, name: "কেজি" } })).id;
    wh1Id = (await prisma.warehouse.findFirstOrThrow({ where: { businessId: ctx.businessId, isDefault: true } })).id;

    const wh2 = await prisma.warehouse.create({
      data: {
        businessId: ctx.businessId,
        name: `গুদাম ২ (শুভংকর)`,
        isDefault: false,
      },
    });
    wh2Id = wh2.id;

    // Create a product with 100 kg initial stock in wh1
    productId = await saveProduct(
      ctx,
      productSchema.parse({
        name: `মিনিকেট চাল-${Date.now()}`,
        unitId,
        purchasePrice: 60,
        salePrice: 70,
        openingStock: 100,
        openingRate: 60,
        warehouseId: wh1Id,
        trackBatch: false,
      }),
    );
  });

  it("verifies initial stock in both warehouses", async () => {
    const stockWh1 = await warehouseStock(prisma as never, productId, wh1Id);
    const stockWh2 = await warehouseStock(prisma as never, productId, wh2Id);

    expect(stockWh1).toBe(100);
    expect(stockWh2).toBe(0);
  });

  it("rejects transfer when fromWarehouse and toWarehouse are the same", async () => {
    expect(() =>
      stockTransferSchema.parse({
        date: new Date().toISOString().slice(0, 10),
        fromWarehouseId: wh1Id,
        toWarehouseId: wh1Id,
        items: [{ productId, quantity: 20 }],
      }),
    ).toThrow();
  });

  it("successfully allows transfer when quantity exceeds sender warehouse stock (allows negative stock)", async () => {
    const input = stockTransferSchema.parse({
      date: new Date().toISOString().slice(0, 10),
      fromWarehouseId: wh1Id,
      toWarehouseId: wh2Id,
      items: [{ productId, quantity: 150 }], // Available is 100
    });

    const res = await createStockTransfer(ctx, input);
    expect(res.transferNo).toMatch(/^TRF-\d{5}$/);

    const stockWh1 = await warehouseStock(prisma as never, productId, wh1Id);
    const stockWh2 = await warehouseStock(prisma as never, productId, wh2Id);
    expect(stockWh1).toBe(-50);
    expect(stockWh2).toBe(150);

    // Delete this transfer to restore clean state for following tests
    await deleteStockTransfer(ctx, res.id);
  });

  it("successfully transfers stock from wh1 to wh2 and generates TRF-XXXXX", async () => {
    const input = stockTransferSchema.parse({
      date: new Date().toISOString().slice(0, 10),
      fromWarehouseId: wh1Id,
      toWarehouseId: wh2Id,
      vehicleNo: "ঢাকা মেট্রো-ট-১১৮৯",
      driverName: "রফিক",
      notes: "ছাটাইয়ের জন্য প্রেরণ",
      items: [{ productId, quantity: 40 }],
    });

    const res = await createStockTransfer(ctx, input);
    expect(res.transferNo).toMatch(/^TRF-\d{5}$/);

    // Verify warehouse stocks
    const stockWh1 = await warehouseStock(prisma as never, productId, wh1Id);
    const stockWh2 = await warehouseStock(prisma as never, productId, wh2Id);

    expect(stockWh1).toBe(60);
    expect(stockWh2).toBe(40);

    // Verify company total product stock is still 100
    const pr = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(Number(pr.stock)).toBe(100);

    // Check listStockTransfers and getStockTransferForPrint
    const list = await listStockTransfers(ctx.businessId, 10);
    expect(list.length).toBeGreaterThan(0);
    expect(list[0].transferNo).toBe(res.transferNo);
    expect(Number(list[0].items[0].quantity)).toBe(40);

    const forPrint = await getStockTransferForPrint(ctx.businessId, res.id);
    expect(forPrint).not.toBeNull();
    expect(forPrint?.transferNo).toBe(res.transferNo);
    expect(forPrint?.fromWarehouse.name).toBeDefined();
    expect(forPrint?.toWarehouse.name).toBe("গুদাম ২ (শুভংকর)");

    // Test deleting / reversing the transfer
    await deleteStockTransfer(ctx, res.id);

    // Stocks should be restored
    const stockWh1Restored = await warehouseStock(prisma as never, productId, wh1Id);
    const stockWh2Restored = await warehouseStock(prisma as never, productId, wh2Id);

    expect(stockWh1Restored).toBe(100);
    expect(stockWh2Restored).toBe(0);
  });

  it("editing a transfer replaces its stock effect instead of adding to it", async () => {
    const day = new Date().toISOString().slice(0, 10);
    const make = (from: string, to: string, quantity: number) => stockTransferSchema.parse({ date: day, fromWarehouseId: from, toWarehouseId: to, items: [{ productId, quantity }] });
    const stocks = async () => [await warehouseStock(prisma as never, productId, wh1Id), await warehouseStock(prisma as never, productId, wh2Id)];

    const res = await createStockTransfer(ctx, make(wh1Id, wh2Id, 40));
    const same = await updateStockTransfer(ctx, res.id, make(wh1Id, wh2Id, 25));
    expect(same.transferNo).toBe(res.transferNo);
    expect(await stocks()).toEqual([75, 25]);
    await updateStockTransfer(ctx, res.id, make(wh2Id, wh1Id, 10)); // direction reversed
    expect(await stocks()).toEqual([110, -10]);
    expect(await prisma.stockMovement.count({ where: { businessId: ctx.businessId, transferId: res.id } })).toBe(2);
    expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock)).toBe(100);

    // a closed period blocks the edit and leaves the stock as it was
    await prisma.business.update({ where: { id: ctx.businessId }, data: { lockDate: new Date(Date.now() + 86_400_000) } });
    await expect(updateStockTransfer(ctx, res.id, make(wh1Id, wh2Id, 5))).rejects.toThrow();
    await prisma.business.update({ where: { id: ctx.businessId }, data: { lockDate: null } });
    expect(await stocks()).toEqual([110, -10]);

    // approved: locked until the owner / super admin unlocks it
    await setStockTransferApproval(ctx, res.id, true);
    await expect(updateStockTransfer(ctx, res.id, make(wh1Id, wh2Id, 5))).rejects.toThrow("অনুমোদিত");
    await expect(deleteStockTransfer(ctx, res.id)).rejects.toThrow("অনুমোদিত");
    await setStockTransferApproval(ctx, res.id, false);
    await updateStockTransfer(ctx, res.id, make(wh1Id, wh2Id, 5));
    expect(await stocks()).toEqual([95, 5]);

    await deleteStockTransfer(ctx, res.id);
    expect(await stocks()).toEqual([100, 0]);
  });
});

run("Transfer deletion without database cascades", () => {
  let ctx: Ctx;
  let from: string;
  let to: string;
  let productId: string;

  beforeAll(async () => {
    const user = await prisma.user.create({ data: { name: "OrphanTester", email: `orf${Date.now()}@test.local`, passwordHash: "x" } });
    const business = await prisma.$transaction((tx) => createBusiness(tx, { name: "অরফান টেস্ট", ownerUserId: user.id, businessType: "RICE_MILL" }));
    ctx = { businessId: business.id, userId: user.id };
    const unitId = (await prisma.unit.findFirstOrThrow({ where: { businessId: business.id, name: "কেজি" } })).id;
    from = (await prisma.warehouse.findFirstOrThrow({ where: { businessId: business.id, isDefault: true } })).id;
    to = (await prisma.warehouse.create({ data: { businessId: business.id, name: "গুদাম খ" } })).id;
    productId = await saveProduct(ctx, productSchema.parse({ name: `চাল-${Date.now()}`, unitId, purchasePrice: 50, salePrice: 60, openingStock: 100, openingRate: 50, warehouseId: from, trackBatch: false }));
  });

  const transfer = (quantity: number) =>
    createStockTransfer(ctx, stockTransferSchema.parse({ date: new Date().toISOString().slice(0, 10), fromWarehouseId: from, toWarehouseId: to, items: [{ productId, quantity }] }));
  const stocks = async () => [await warehouseStock(prisma as never, productId, from), await warehouseStock(prisma as never, productId, to)];

  it("removes the ledger rows with the transfer", async () => {
    const t = await transfer(30);
    await deleteStockTransfer(ctx, t.id);
    expect(await prisma.stockMovement.count({ where: { businessId: ctx.businessId, transferId: t.id } })).toBe(0);
    expect(await stocks()).toEqual([100, 0]);
  });

  it("finds and cleans rows whose transfer is gone, leaving live transfers alone", async () => {
    const live = await transfer(10);
    const gone = await transfer(25);
    // what a delete left behind on a database without foreign keys: the rows point at no transfer
    await prisma.stockMovement.updateMany({ where: { businessId: ctx.businessId, transferId: gone.id }, data: { transferItemId: null } });
    await prisma.$transaction(async (tx) => {
      // MySQL has no foreign keys here; on PostgreSQL switch them off to reach the same state
      if (!process.env.TEST_MYSQL_URL) await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`);
      await tx.stockTransfer.delete({ where: { id: gone.id, businessId: ctx.businessId } });
    });

    const rows = await findOrphanTransferMovements(prisma, ctx.businessId);
    expect(rows.map((r) => r.transferId)).toEqual([gone.id, gone.id]);
    await expect(removeOrphanTransferMovements(ctx, 1)).rejects.toThrow();
    expect(await removeOrphanTransferMovements(ctx, 2)).toBe(2);
    expect(await findOrphanTransferMovements(prisma, ctx.businessId)).toHaveLength(0);
    expect(await prisma.stockMovement.count({ where: { businessId: ctx.businessId, transferId: live.id } })).toBe(2);
    expect(await stocks()).toEqual([90, 10]);
    expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock)).toBe(100);
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});
