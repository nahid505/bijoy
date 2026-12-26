import "server-only";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { prisma, num } from "@/lib/db";
import { round2, round3 } from "@/lib/calc";
import { VOUCHER_TYPES } from "@/lib/accounting";
import { formatDate, formatMoney, formatQty, toBnDigits } from "@/lib/format";
import { ActionButton } from "@/components/forms";
import { Badge, EmptyState, FilterBar, FilterField, PageHeader, Pagination, SortHeader, TableWrap } from "@/components/ui";
import { can, requirePermission } from "./auth";
import { pageOf, readParams, totalPages, type SearchParams } from "./params";
import { deleteProductAction, saveDepotProductAction, saveProductAction, toggleProductAction } from "./actions/masters";
import { ProductForm } from "@/app/(app)/products/product-form";
import { availableBatches } from "./services/inventory";
import { businessToday } from "./services/notifications";
import { expiryStatus } from "@/lib/expiry";
import { ExpiryBadge } from "@/components/expiry-badge";
import { ci, rawRows, sql } from "@/lib/dialect";
import { commissionText, DEPOT_ACCESS, isDepot } from "@/lib/depot";
import { digitVariants, toAsciiDigits } from "@/lib/digits";
import { getT } from "./i18n";

const MOVE_LABELS: Record<string, string> = {
  OPENING: "প্রারম্ভিক", PURCHASE: "ক্রয়", SALE: "বিক্রয়", SALES_RETURN: "বিক্রয় ফেরত", PURCHASE_RETURN: "ক্রয় ফেরত", ADJUSTMENT_IN: "সমন্বয় (আগমন)", ADJUSTMENT_OUT: "সমন্বয় (বাহির)",
  PRODUCTION_IN: "উৎপাদন", PRODUCTION_OUT: "উৎপাদনে ব্যবহার", DEPOT_OUT: "ডিও ডেলিভারি",
  TRANSFER_IN: "হস্তান্তর (আগমন)", TRANSFER_OUT: "হস্তান্তর (প্রেরণ)",
};

export async function ProductListPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("inventory:view");
  const t = await getT();
  const p = await readParams(searchParams);
  const { page, skip, take } = pageOf(p);
  const cur = ctx.business.currencySymbol;
  const q = p.q?.trim();
  const businessId = ctx.business.id;
  const lowIds = p.low
    ? (await rawRows<{ id: string }>(prisma, sql`SELECT "id" FROM "Product" WHERE "businessId" = ${businessId} AND "isDepotProduct" = false AND ("stock" <= "minStock" OR "stock" <= 0)`)).map((r) => r.id)
    : null;
  const negIds = p.negative
    ? (await rawRows<{ id: string }>(prisma, sql`SELECT "id" FROM "Product" WHERE "businessId" = ${businessId} AND "isDepotProduct" = false AND "stock" < 0`)).map((r) => r.id)
    : null;
  const where: Prisma.ProductWhereInput = {
    businessId,
    isDepotProduct: false, // depot (dealership) products: /depot/products
    ...(q ? { OR: [...digitVariants(q).map((v) => ({ name: ci(v) })), { code: ci(toAsciiDigits(q)) }, { barcode: { contains: toAsciiDigits(q) } }] } : {}),
    ...(p.category ? { categoryId: p.category } : {}),
    ...(p.brand ? { brandId: p.brand } : {}),
    ...(p.status === "inactive" ? { isActive: false } : p.status === "all" ? {} : { isActive: true }),
    ...(lowIds ? { id: { in: lowIds } } : {}),
    ...(negIds ? { id: { in: negIds } } : {}),
  };
  const [rows, total, categories, brands, value, negCount] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: p.sort === "stock" ? { stock: p.dir === "desc" ? "desc" : "asc" } : p.sort === "price" ? { salePrice: p.dir === "desc" ? "desc" : "asc" } : p.sort === "code" ? { code: p.dir === "desc" ? "desc" : "asc" } : { name: p.dir === "desc" ? "desc" : "asc" },
      skip,
      take,
      include: { unit: true, category: true, brand: true },
    }),
    prisma.product.count({ where }),
    prisma.category.findMany({ where: { businessId }, orderBy: { name: "asc" } }),
    prisma.brand.findMany({ where: { businessId }, orderBy: { name: "asc" } }),
    rawRows<{ v: string | null; n: bigint }>(prisma, sql`SELECT SUM("stock" * "avgCost")::text AS v, COUNT(*) AS n FROM "Product" WHERE "businessId" = ${businessId} AND "isActive" = true AND "isDepotProduct" = false`),
    prisma.product.count({ where: { businessId, isDepotProduct: false, stock: { lt: 0 } } }),
  ]);

  // nearest expiry among in-stock batches of the products on this page
  const today = businessToday();
  const nearestRows = await prisma.productBatch.groupBy({
    by: ["productId"],
    where: { productId: { in: rows.filter((r) => r.trackBatch).map((r) => r.id) }, quantity: { gt: 0 }, expiryDate: { not: null } },
    _min: { expiryDate: true },
    _count: true,
  });
  const nearest = new Map(nearestRows.map((n) => [n.productId, { expiry: n._min.expiryDate!, batches: n._count }]));

  return (
    <>
      <PageHeader
        title="সকল পণ্য"
        description={`সক্রিয় পণ্য ${formatQty(Number(value[0]?.n ?? 0))} টি · মজুদ মূল্য ${formatMoney(num(value[0]?.v), cur)}`}
        crumbs={[{ label: "পণ্য" }, { label: "সকল পণ্য" }]}
        actions={can(ctx, "inventory:manage") && <Link prefetch={false} href="/products/new" className="btn-primary">+ নতুন পণ্য</Link>}
      />
      <section className="panel">
        <FilterBar action="/products">
          <FilterField label="খুঁজুন"><input name="q" defaultValue={q} placeholder={t("নাম, কোড, বারকোড…")} className="input w-56" /></FilterField>
          <FilterField label="ক্যাটাগরি">
            <select name="category" defaultValue={p.category ?? ""} className="input w-40"><option value="">{t("সব")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </FilterField>
          <FilterField label="ব্র্যান্ড">
            <select name="brand" defaultValue={p.brand ?? ""} className="input w-36"><option value="">{t("সব")}</option>{brands.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </FilterField>
          <FilterField label="অবস্থা">
            <select name="status" defaultValue={p.status ?? "active"} className="input w-28"><option value="active">{t("সক্রিয়")}</option><option value="inactive">{t("নিষ্ক্রিয়")}</option><option value="all">{t("সব")}</option></select>
          </FilterField>
          <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" name="low" value="1" defaultChecked={!!p.low} /> {t("কম মজুদ")}</label>
          <label className={`flex items-center gap-1.5 pb-2 text-sm font-semibold cursor-pointer ${negCount > 0 ? "text-red-700" : "text-slate-500"}`}>
            <input type="checkbox" name="negative" value="1" defaultChecked={!!p.negative} />
            ⚠️ {t("নেগেটিভ স্টক")} {negCount > 0 ? `(${toBnDigits(negCount)})` : ""}
          </label>
        </FilterBar>
        {rows.length === 0 ? <EmptyState /> : (
          <TableWrap>
            <table className="table">
              <thead><tr><SortHeader basePath="/products" params={p} field="name" label="পণ্য" /><th>{t("ক্যাটাগরি / ব্র্যান্ড")}</th><th className="num">{t("ক্রয়মূল্য (গড়)")}</th><SortHeader basePath="/products" params={p} field="price" label="বিক্রয়মূল্য" className="num" /><th className="num">{t("পাইকারি")}</th><SortHeader basePath="/products" params={p} field="stock" label="মজুদ" className="num" /><th className="num">{t("মজুদ মূল্য")}</th><th>{t("মেয়াদ (নিকটতম ব্যাচ)")}</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const stock = num(r.stock);
                  const low = stock <= num(r.minStock);
                  const isNeg = stock < 0;
                  return (
                    <tr key={r.id} className={isNeg ? "bg-red-50/40" : ""}>
                      <td>
                        <Link prefetch={false} href={`/products/${r.id}`} className="font-semibold text-brand-700 hover:underline">{r.name}</Link>
                        <span className="block text-xs text-slate-400">{[r.code, r.barcode].filter(Boolean).join(" · ")}</span>
                      </td>
                      <td className="text-xs">{r.category?.name ?? "—"}{r.brand ? ` / ${r.brand.name}` : ""}</td>
                      <td className="num">{formatMoney(num(r.avgCost) || num(r.purchasePrice), cur)}</td>
                      <td className="num">{formatMoney(num(r.salePrice), cur)}</td>
                      <td className="num">{num(r.wholesalePrice) ? formatMoney(num(r.wholesalePrice), cur) : "—"}</td>
                      <td className="num"><Badge tone={isNeg ? "red" : stock === 0 ? "slate" : low ? "amber" : "green"}>{isNeg ? `-${formatQty(Math.abs(stock))}` : formatQty(stock)} {r.unit.name}</Badge></td>
                      <td className="num">{formatMoney(round2(stock * num(r.avgCost)), cur)}</td>
                      <td>
                        {!r.trackBatch ? <span className="text-xs text-slate-300">—</span> : nearest.get(r.id) ? (
                          <Link prefetch={false} href={`/products/batches?product=${r.id}`} className="inline-flex flex-col gap-0.5">
                            <ExpiryBadge status={expiryStatus(nearest.get(r.id)!.expiry, today, ctx.business.expiryWarningDays)} />
                            <span className="text-[11px] text-slate-500">{formatDate(nearest.get(r.id)!.expiry)} · {toBnDigits(nearest.get(r.id)!.batches)} ব্যাচ</span>
                          </Link>
                        ) : <span className="text-xs text-slate-400">মজুদে ব্যাচ নেই</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
        <Pagination basePath="/products" params={p} page={page} totalPages={totalPages(total)} total={total} />
      </section>
    </>
  );
}

/** kind DEPOT: /depot/products/[id] — a depot product (the other kind redirects to its own address). */
export async function ProductDetailPage({ id, kind = "GENERAL" }: { id: string; kind?: "GENERAL" | "DEPOT" }) {
  const depot = kind === "DEPOT";
  const ctx = await requirePermission(depot ? DEPOT_ACCESS.productsView : "inventory:view");
  const t = await getT();
  const cur = ctx.business.currencySymbol;
  const pr = await prisma.product.findFirst({ where: { id, businessId: ctx.business.id }, include: { unit: true, category: true, brand: true } });
  if (!pr) notFound();
  if (pr.isDepotProduct !== depot) redirect(`${pr.isDepotProduct ? "/depot/products" : "/products"}/${pr.id}`);
  const base = depot ? "/depot/products" : "/products";
  const [moves, perWarehouse] = await Promise.all([
    prisma.stockMovement.findMany({
      where: { productId: pr.id },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      include: {
        voucher: { select: { id: true, voucherNo: true, type: true } },
        transfer: { select: { id: true, transferNo: true } },
        warehouse: { select: { name: true } },
      },
      take: 2000,
    }),
    prisma.stockMovement.groupBy({ by: ["warehouseId"], where: { productId: pr.id }, _sum: { quantityIn: true, quantityOut: true } }),
  ]);
  const batches = pr.trackBatch ? await availableBatches(prisma, ctx.business.id, [pr.id]) : [];
  const warehouses = await prisma.warehouse.findMany({ where: { businessId: ctx.business.id } });
  let running = 0;
  const card = moves.map((m) => {
    running = round3(running + num(m.quantityIn) - num(m.quantityOut));
    return { ...m, running };
  });
  const manage = can(ctx, depot ? DEPOT_ACCESS.products : "inventory:manage");
  const prices = { depotCommissionType: pr.depotCommissionType, depotCommissionRate: num(pr.depotCommissionRate), purchasePrice: num(pr.purchasePrice) };

  return (
    <>
      <PageHeader
        title={pr.name}
        description={[pr.code && `${t("কোড")} ${pr.code}`, pr.barcode && `${t("বারকোড")} ${pr.barcode}`, pr.category?.name, pr.brand?.name].filter(Boolean).join(" · ") || t("পণ্যের বিবরণ ও স্টক কার্ড")}
        crumbs={depot ? [{ label: "ডিপো ব্যবস্থাপনা" }, { label: "ডিপো পণ্য তালিকা", href: base }, { label: pr.name }] : [{ label: "পণ্য", href: "/products" }, { label: pr.name }]}
        actions={
          manage && (
            <>
              <Link prefetch={false} href={`${base}/${pr.id}/edit`} className="btn-secondary">{t("সম্পাদনা")}</Link>
              <ActionButton action={toggleProductAction.bind(null, pr.id, !pr.isActive)} label={pr.isActive ? t("নিষ্ক্রিয়") : t("সক্রিয়")} className="btn-secondary" />
              <ActionButton action={deleteProductAction.bind(null, pr.id)} label={t("মুছুন")} className="btn-danger" confirmText={t("পণ্যটি মুছে ফেলতে চান?")} />
            </>
          )
        }
      />
      <section className="panel mb-4">
        <div className="grid grid-cols-2 divide-x divide-y divide-rule sm:grid-cols-6 sm:divide-y-0">
          {(depot
            ? [
                [t("বর্তমান ডিপো স্টক"), `${num(pr.stock) < 0 ? `-${formatQty(Math.abs(num(pr.stock)))}` : formatQty(num(pr.stock))} ${pr.unit.name}`, num(pr.stock) < 0],
                [t("কোম্পানি ক্রয় মূল্য / ডিপি"), formatMoney(num(pr.purchasePrice), cur), false],
                [t("ডিলার বিক্রয় রেট"), formatMoney(num(pr.salePrice), cur), false],
                [t("কমিশন"), commissionText(prices, (n) => formatMoney(n, cur)), false],
                [t("মজুদ মূল্য (গড় দরে)"), formatMoney(round2(num(pr.stock) * num(pr.avgCost)), cur), false],
                [t("ন্যূনতম মজুদ"), `${formatQty(num(pr.minStock))} ${pr.unit.name}`, false],
              ]
            : [
                [t("বর্তমান মজুদ"), `${num(pr.stock) < 0 ? `-${formatQty(Math.abs(num(pr.stock)))}` : formatQty(num(pr.stock))} ${pr.unit.name}`, num(pr.stock) < 0],
                [t("গড় ক্রয়মূল্য"), formatMoney(num(pr.avgCost), cur), false],
                [t("মজুদ মূল্য"), formatMoney(round2(num(pr.stock) * num(pr.avgCost)), cur), false],
                [t("সর্বশেষ ক্রয়মূল্য"), formatMoney(num(pr.purchasePrice), cur), false],
                [t("বিক্রয় / পাইকারি"), `${formatMoney(num(pr.salePrice), cur)} / ${formatMoney(num(pr.wholesalePrice), cur)}`, false],
                [t("ন্যূনতম মজুদ"), `${formatQty(num(pr.minStock))} ${pr.unit.name}`, false],
              ]
          ).map(([l, v, neg]) => (
            <div key={l as string} className="px-4 py-3"><p className="text-[11px] text-slate-500">{l as string}</p><p className={`text-sm font-bold tabular-nums ${neg ? "text-red-600" : "text-ink-900"}`}>{v as string}</p></div>
          ))}
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-4">
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">{t("গুদামভিত্তিক মজুদ")}</h2></div>
          <table className="table"><tbody>
            {warehouses.map((w) => {
              const s = perWarehouse.find((x) => x.warehouseId === w.id);
              const whStock = num(s?._sum.quantityIn) - num(s?._sum.quantityOut);
              const isWhNeg = whStock < 0;
              return (
                <tr key={w.id}>
                  <td>{w.name}</td>
                  <td className={`num ${isWhNeg ? "text-red-600 font-bold tabular-nums" : ""}`}>
                    {isWhNeg ? `-${formatQty(Math.abs(whStock))}` : formatQty(whStock)} {pr.unit.name}
                  </td>
                </tr>
              );
            })}
          </tbody></table>
          {pr.trackBatch && (
            <>
              <div className="panel-head border-t border-rule"><h2 className="panel-title">{t("ব্যাচ ও মেয়াদ")}</h2></div>
              {batches.length === 0 ? <EmptyState message={t("কোনো ব্যাচ নেই")} /> : (
                <table className="table"><tbody>
                  {batches.map((b) => {
                    const isBatchNeg = b.quantity < 0;
                    return (
                      <tr key={`${b.warehouseId}-${b.batchNo}`}>
                        <td>{b.batchNo}<span className="block text-xs text-slate-500">{b.expiryDate ? `${t("মেয়াদ")} ${formatDate(b.expiryDate)}` : t("মেয়াদ নেই")}</span><ExpiryBadge status={expiryStatus(b.expiryDate, businessToday(), ctx.business.expiryWarningDays)} /></td>
                        <td className={`num ${isBatchNeg ? "text-red-600 font-bold tabular-nums" : ""}`}>{isBatchNeg ? `-${formatQty(Math.abs(b.quantity))}` : formatQty(b.quantity)} {pr.unit.name}</td>
                      </tr>
                    );
                  })}
                </tbody></table>
              )}
            </>
          )}
        </section>
        <section className="panel lg:col-span-3">
          <div className="panel-head"><h2 className="panel-title">{t("স্টক কার্ড (মজুদ খতিয়ান)")}</h2></div>
          {card.length === 0 ? <EmptyState message={t("কোনো স্টক লেনদেন নেই")} /> : (
            <TableWrap>
              <table className="table">
                <thead><tr><th>{t("তারিখ")}</th><th>{t("ভাউচার")}</th><th>{t("ধরন")}</th><th>{t("গুদাম / ব্যাচ")}</th><th className="num">{t("আগমন")}</th><th className="num">{t("নির্গমন")}</th><th className="num">{t("দর")}</th><th className="num">{t("ব্যালেন্স")}</th></tr></thead>
                <tbody>
                  {card.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{formatDate(m.date)}</td>
                      <td>
                        {m.voucher ? (
                          <Link prefetch={false} href={`/vouchers/v/${m.voucher.id}`} className="text-brand-700 hover:underline">{m.voucher.voucherNo}</Link>
                        ) : m.transfer ? (
                          <Link prefetch={false} href={`/products/stock-transfer#${m.transfer.transferNo}`} className="text-brand-700 hover:underline">{m.transfer.transferNo}</Link>
                        ) : "—"}
                      </td>
                      <td>{m.voucher ? t(VOUCHER_TYPES[m.voucher.type].label) : t(MOVE_LABELS[m.type])}</td>
                      <td className="text-xs">{m.warehouse.name}{m.batchNo ? ` · ${m.batchNo}` : ""}</td>
                      <td className="num text-brand-700">{num(m.quantityIn) ? formatQty(num(m.quantityIn)) : ""}</td>
                      <td className="num text-credit">{num(m.quantityOut) ? formatQty(num(m.quantityOut)) : ""}</td>
                      <td className="num">{formatMoney(num(m.unitCost), cur)}</td>
                      <td className={`num font-semibold tabular-nums ${m.running < 0 ? "text-red-600 font-bold" : ""}`}>
                        {m.running < 0 ? `-${formatQty(Math.abs(m.running))}` : formatQty(m.running)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </section>
      </div>
    </>
  );
}

/** kind DEPOT: /depot/products/new and /depot/products/[id]/edit — the depot product form. */
export async function ProductEditPage({ id, kind = "GENERAL" }: { id: string | null; kind?: "GENERAL" | "DEPOT" }) {
  const depot = kind === "DEPOT";
  const ctx = await requirePermission(depot ? DEPOT_ACCESS.products : "inventory:manage");
  const t = await getT();
  const base = depot ? "/depot/products" : "/products";
  const businessId = ctx.business.id;
  const [pr, categories, brands, units, warehouses] = await Promise.all([
    id ? prisma.product.findFirst({ where: { id, businessId } }) : null,
    prisma.category.findMany({ where: { businessId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.brand.findMany({ where: { businessId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.unit.findMany({ where: { businessId, baseUnitId: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.warehouse.findMany({ where: { businessId }, orderBy: [{ isDefault: "desc" }, { name: "asc" }], select: { id: true, name: true, isDefault: true } }),
  ]);
  if (id && !pr) notFound();
  if (pr && pr.isDepotProduct !== depot) redirect(`${pr.isDepotProduct ? "/depot/products" : "/products"}/${pr.id}/edit`);
  const hasTransactions = pr ? (await prisma.voucherItem.count({ where: { productId: pr.id } })) > 0 : false;
  const openingVoucher = id
    ? await prisma.voucher.findUnique({
        where: { businessId_sourceKey: { businessId, sourceKey: `opening:product:${id}` } },
        select: { warehouseId: true },
      })
    : null;
  const defaultWarehouse = warehouses.find((w) => w.isDefault) ?? warehouses[0];
  const initialWarehouseId = openingVoucher?.warehouseId ?? defaultWarehouse?.id ?? "";
  // "পাবলিক পেজে দেখান": where this business has a store, and for the platform owner (who sets one up)
  const showShop = !depot && (ctx.user.isSuperAdmin || !!(await prisma.storeSetting.findUnique({ where: { businessId }, select: { businessId: true } })));
  const shopImage = showShop && pr ? (await prisma.productImage.findUnique({ where: { productId: pr.id }, select: { data: true } }))?.data ?? null : null;
  return (
    <>
      <PageHeader
        title={pr ? `${t("সম্পাদনা:")} ${pr.name}` : depot ? t("নতুন ডিপো পণ্য") : t("নতুন পণ্য")}
        description={depot ? t("ডিলারি (ডিপো) পণ্য — শুধু ডিপোর স্টক ইন, ডেলিভারি চালান ও ডিপো স্টক সমন্বয়ে আসবে; সাধারণ বিক্রয় ও পসে আসবে না") : undefined}
        crumbs={depot ? [{ label: "ডিপো ব্যবস্থাপনা" }, { label: "ডিপো পণ্য তালিকা", href: base }, { label: pr?.name ?? "নতুন" }] : [{ label: "পণ্য", href: "/products" }, { label: pr?.name ?? "নতুন" }]}
      />
      <section className="panel max-w-4xl p-5">
        <ProductForm
          action={(depot ? saveDepotProductAction : saveProductAction).bind(null, id)}
          variant={depot ? "depot" : "general"}
          currency={ctx.business.currencySymbol}
          categories={categories}
          brands={brands}
          units={units}
          warehouses={warehouses}
          hasTransactions={hasTransactions}
          showDepotFlag={isDepot(ctx.business.businessType)}
          showShop={showShop}
          cancelHref={pr ? `${base}/${pr.id}` : base}
          defaults={
            pr
              ? {
                  name: pr.name, code: pr.code, barcode: pr.barcode, categoryId: pr.categoryId, brandId: pr.brandId, unitId: pr.unitId,
                  purchasePrice: num(pr.purchasePrice), salePrice: num(pr.salePrice), wholesalePrice: num(pr.wholesalePrice), depotCommissionRate: num(pr.depotCommissionRate),
                  depotCommissionType: pr.depotCommissionType, isDepotProduct: pr.isDepotProduct,
                  minStock: num(pr.minStock), openingStock: num(pr.openingStock), openingRate: num(pr.openingRate),
                  warehouseId: initialWarehouseId,
                  trackBatch: pr.trackBatch,
                  packSize: num(pr.packSize) || 24,
                  isPublic: pr.isPublic,
                  publicPrice: pr.publicPrice === null ? null : num(pr.publicPrice),
                  publicStock: num(pr.publicStock ?? 0),
                  shopImage,
                }
              : {
                  warehouseId: initialWarehouseId,
                }
          }
        />
      </section>
    </>
  );
}
