import { beforeAll, describe, expect, it } from "vitest";
import { prisma, num } from "@/lib/db";
import { createBusiness } from "@/server/services/bootstrap";
import type { Ctx } from "@/server/services/accounting";
import { saveProduct } from "@/server/services/master";
import { productSchema } from "@/lib/validation";
import { convertOrderToSale, getPublicStore, placeOrder, publicImage, publicProducts, productImageData, removeProductImage, saveListing, saveProductImage, sendInquiry, setOrderStatus } from "@/server/services/online-store";
import { unitsPerPublicUnit } from "@/lib/store";

const run = process.env.TEST_DATABASE_URL || process.env.TEST_MYSQL_URL ? describe : describe.skip;

run("Online store", () => {
  let ctx: Ctx;
  let shown: string;
  let hidden: string;
  let cashId: string;
  const mobile = () => `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

  beforeAll(async () => {
    await prisma.storeSetting.updateMany({ data: { enabled: false } });
    const user = await prisma.user.create({ data: { name: "StoreTester", email: `shop${Date.now()}@test.local`, passwordHash: "x" } });
    const business = await prisma.$transaction((tx) => createBusiness(tx, { name: "স্টোর টেস্ট", ownerUserId: user.id }));
    ctx = { businessId: business.id, userId: user.id };
    const unitId = (await prisma.unit.findFirstOrThrow({ where: { businessId: ctx.businessId, baseUnitId: null } })).id;
    const make = (name: string, extra: object) =>
      saveProduct(ctx, productSchema.parse({ name, unitId, purchasePrice: 60, salePrice: 80, openingStock: 10, openingRate: 60, ...extra }));
    shown = await make("খোলা পণ্য", { isPublic: true, publicPrice: 75, publicStock: 20 });
    hidden = await make("গোপন পণ্য", {});
    await prisma.productImage.create({ data: { productId: hidden, data: "data:image/png;base64,AAAA" } });
    cashId = (await prisma.account.findFirstOrThrow({ where: { businessId: ctx.businessId, kind: "CASH" } })).id;
    await prisma.storeSetting.create({ data: { businessId: ctx.businessId, enabled: true } });
  });

  it("shows only public products and no cost or stock figures", async () => {
    expect((await getPublicStore())?.businessId).toBe(ctx.businessId);
    const list = await publicProducts(ctx.businessId);
    expect(list.map((p) => p.id)).toEqual([shown]);
    expect(Object.keys(list[0]).sort()).toEqual(["category", "id", "image", "name", "price", "stock", "unit"]);
    expect(list[0].price).toBe(75);
    expect(list[0].stock).toBe(20); // the online quantity, not the warehouse's 10
    expect(await publicImage(hidden)).toBeNull();
  });

  it("prices the order on the server and refuses hidden products", async () => {
    const base = { name: "ক্রেতা", phone: mobile(), address: "ঢাকা, মিরপুর ১০", paymentMethod: "COD" };
    const r = await placeOrder({ ...base, items: [{ productId: shown, quantity: 2, price: 1 }] }, null);
    expect(r.total).toBe(150);
    await expect(placeOrder({ ...base, items: [{ productId: hidden, quantity: 1 }] }, null)).rejects.toThrow();
    await expect(placeOrder({ ...base, phone: "123", items: [{ productId: shown, quantity: 1 }] }, null)).rejects.toThrow();
  });

  it("limits repeated messages from one number", async () => {
    const m = { name: "ক্রেতা", phone: mobile(), message: "দাম কত?" };
    for (let i = 0; i < 5; i++) await sendInquiry(m, null);
    await expect(sendInquiry(m, null)).rejects.toThrow(/অল্প সময়ে/);
  });

  it("turns an order into one paid sale, only once, and keeps a sold order from being cancelled", async () => {
    const r = await placeOrder({ name: "ক্রেতা", phone: mobile(), address: "চট্টগ্রাম, আগ্রাবাদ", paymentMethod: "BKASH", items: [{ productId: shown, quantity: 3 }] }, null);
    const order = await prisma.onlineOrder.findFirstOrThrow({ where: { businessId: ctx.businessId, orderNo: r.orderNo } });
    const { voucher } = await convertOrderToSale(ctx, order.id, cashId, new Date(new Date().toISOString().slice(0, 10)));
    expect(num(voucher.amount)).toBe(225);
    expect(num((await prisma.product.findUniqueOrThrow({ where: { id: shown } })).stock)).toBe(7);
    await expect(convertOrderToSale(ctx, order.id, cashId, new Date())).rejects.toThrow(/আগেই/);
    await expect(setOrderStatus(ctx.businessId, order.id, "CANCELLED")).rejects.toThrow(/ভাউচার/);
    await expect(setOrderStatus(ctx.businessId, order.id, "PENDING")).rejects.toThrow();
    await setOrderStatus(ctx.businessId, order.id, "DELIVERED");
  });


  const online = async () => num((await prisma.product.findUniqueOrThrow({ where: { id: shown } })).publicStock ?? 0);
  const buy = (quantity: number) => placeOrder({ name: "ক্রেতা", phone: mobile(), address: "খুলনা, সদর রোড", paymentMethod: "COD", items: [{ productId: shown, quantity }] }, null);

  it("reserves the online quantity, refuses more than is left, and returns it on cancel once", async () => {
    await saveListing(ctx.businessId, shown, { isPublic: true, publicPrice: 75, publicStock: 4 });
    await expect(buy(5)).rejects.toThrow(/সর্বোচ্চ 4/);
    expect(await online()).toBe(4);
    const results = await Promise.allSettled([buy(3), buy(3)]); // two shoppers, only one can have it
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await online()).toBe(1);
    const no = (results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<{ orderNo: string }>).value.orderNo;
    const order = await prisma.onlineOrder.findFirstOrThrow({ where: { businessId: ctx.businessId, orderNo: no } });
    await setOrderStatus(ctx.businessId, order.id, "CANCELLED");
    await expect(setOrderStatus(ctx.businessId, order.id, "CANCELLED")).rejects.toThrow();
    expect(await online()).toBe(4);
    await buy(4);
    await expect(buy(1)).rejects.toThrow(/স্টক শেষ/);
  });

  it("needs a public rate to list a product", async () => {
    await expect(saveListing(ctx.businessId, hidden, { isPublic: true, publicPrice: null })).rejects.toThrow(/পাবলিক রেট/);
  });

  it("keeps only real JPG / PNG / WEBP pictures, for the business's own products", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    await expect(saveProductImage(ctx.businessId, shown, Buffer.from("<svg onload=alert(1)>"))).rejects.toThrow(/JPG/);
    await expect(saveProductImage(ctx.businessId, shown, Buffer.concat([png, Buffer.alloc(3 * 1024 * 1024)]))).rejects.toThrow(/৩ MB/);
    await expect(saveProductImage("another-business", shown, png)).rejects.toThrow(/পাওয়া যায়নি/);
    await saveProductImage(ctx.businessId, shown, png);
    expect(await productImageData(ctx.businessId, shown)).toMatch(/^data:image\/png;base64,/);
    expect((await publicProducts(ctx.businessId))[0].image).toContain(shown);
    await removeProductImage(ctx.businessId, shown);
    expect((await publicProducts(ctx.businessId))[0].image).toBeNull();
  });

  it("sells in the store unit and takes the matching base quantity out of stock", async () => {
    expect(unitsPerPublicUnit("৫০ কেজি বস্তা", "কেজি")).toBe(50);
    expect(unitsPerPublicUnit("ডজন", "পিস")).toBe(12);
    expect(unitsPerPublicUnit("বড় বস্তা", "কেজি")).toBeNull();
    const unit = (await prisma.product.findUniqueOrThrow({ where: { id: shown }, select: { unit: { select: { name: true } } } })).unit.name;
    await saveListing(ctx.businessId, shown, { isPublic: true, publicPrice: 2000, publicStock: 5, publicUnit: "বড় বস্তা" });
    expect((await publicProducts(ctx.businessId))[0].unit).toBe("বড় বস্তা");
    const { orderNo } = await buy(2);
    const order = await prisma.onlineOrder.findFirstOrThrow({ where: { businessId: ctx.businessId, orderNo }, include: { items: true } });
    expect(order.items[0].unitName).toBe("বড় বস্তা");
    const account = await prisma.account.findFirstOrThrow({ where: { businessId: ctx.businessId, kind: "CASH" } });
    const before = num((await prisma.product.findUniqueOrThrow({ where: { id: shown } })).stock);
    await expect(convertOrderToSale(ctx, order.id, account.id, new Date())).rejects.toThrow(unit);
    // 2 sacks of 55: 4000 / 110 does not divide into paisa, the total must still be exact
    const { voucher } = await convertOrderToSale(ctx, order.id, account.id, new Date(), { [order.items[0].id]: 110 });
    expect(Number(voucher.amount)).toBe(4000);
    expect(before - num((await prisma.product.findUniqueOrThrow({ where: { id: shown } })).stock)).toBe(110);
  });
});
