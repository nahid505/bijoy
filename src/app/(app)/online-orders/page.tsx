import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma, num } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { ORDER_STATUSES, ORDER_STATUS_LABELS, PAY_METHOD_LABELS, type OrderStatus } from "@/lib/store";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, EmptyState, PageHeader, TableWrap } from "@/components/ui";
import { can, requirePermission } from "@/server/auth";
import { isRestricted } from "@/server/party-scope";
import { markInquiryReadAction, saveStoreSettingAction } from "@/server/actions/online-orders";
import { StoreListings } from "./listings";

export const metadata: Metadata = { title: "অনলাইন অর্ডার" };

export default async function OnlineOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await requirePermission("sales:view");
  if (isRestricted(ctx)) redirect("/forbidden");
  const businessId = ctx.business.id;
  const wanted = (await searchParams).status as OrderStatus | undefined;
  const status = wanted && ORDER_STATUSES.includes(wanted) ? wanted : undefined;
  const [setting, orders, counts, messages] = await Promise.all([
    prisma.storeSetting.findUnique({ where: { businessId } }),
    prisma.onlineOrder.findMany({ where: { businessId, ...(status ? { status } : {}) }, orderBy: { createdAt: "desc" }, take: 200, include: { _count: { select: { items: true } } } }),
    prisma.onlineOrder.groupBy({ by: ["status"], where: { businessId }, _count: { _all: true } }),
    prisma.storeInquiry.findMany({ where: { businessId }, orderBy: [{ isRead: "asc" }, { createdAt: "desc" }], take: 50 }),
  ]);
  const countOf = (s: OrderStatus) => counts.find((c) => c.status === s)?._count._all ?? 0;
  const canSettings = can(ctx, "business:manage");
  const canList = can(ctx, "inventory:manage");
  const products = canList
    ? await prisma.product.findMany({
        where: { businessId, isDepotProduct: false, isActive: true },
        orderBy: [{ isPublic: "desc" }, { name: "asc" }],
        take: 1000,
        select: { id: true, name: true, isPublic: true, publicPrice: true, publicStock: true, publicUnit: true, unit: { select: { name: true } }, image: { select: { updatedAt: true } } },
      })
    : [];

  return (
    <>
      <PageHeader
        title="অনলাইন অর্ডার"
        description="পাবলিক স্টোর পেজ থেকে আসা অর্ডার ও বার্তা"
        actions={setting?.enabled && <a className="btn-secondary" href="/shop" target="_blank" rel="noreferrer">🌐 স্টোর পেজ দেখুন</a>}
      />

      <div className="mb-3 flex flex-wrap gap-2">
        <Link prefetch={false} href="/online-orders" className={status ? "btn-secondary btn-sm" : "btn-primary btn-sm"}>সব</Link>
        {ORDER_STATUSES.map((s) => (
          <Link prefetch={false} key={s} href={`/online-orders?status=${s}`} className={status === s ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>
            {ORDER_STATUS_LABELS[s]} ({countOf(s)})
          </Link>
        ))}
      </div>

      {orders.length === 0 ? (
        <EmptyState message="কোনো অর্ডার নেই" />
      ) : (
        <TableWrap>
          <table className="table w-full min-w-[44rem] text-sm">
            <thead>
              <tr><th>অর্ডার</th><th>কাস্টমার</th><th>পেমেন্ট</th><th className="text-right">আইটেম</th><th className="text-right">মোট</th><th>অবস্থা</th></tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link prefetch={false} href={`/online-orders/${o.id}`} className="font-semibold text-brand-700 underline" translate="no">{o.orderNo}</Link>
                    <div className="text-xs text-slate-500">{formatDate(o.createdAt)}</div>
                  </td>
                  <td><div>{o.customerName}</div><div className="text-xs text-slate-500">{o.customerPhone}</div></td>
                  <td>{PAY_METHOD_LABELS[o.paymentMethod]}</td>
                  <td className="text-right">{o._count.items}</td>
                  <td className="text-right font-semibold tabular-nums">{formatMoney(num(o.totalAmount), ctx.business.currencySymbol)}</td>
                  <td><Badge tone={o.status === "PENDING" ? "amber" : "slate"}>{ORDER_STATUS_LABELS[o.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      <section className="panel mt-4 p-4">
        <h2 className="mb-2 text-sm font-semibold text-ink-800">কাস্টমার বার্তা</h2>
        {messages.length === 0 && <p className="text-sm text-slate-500">কোনো বার্তা নেই</p>}
        <ul className="divide-y divide-rule">
          {messages.map((m) => (
            <li key={m.id} className="flex flex-wrap items-start gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm"><b>{m.name}</b> · <a className="underline" href={`tel:${m.phone}`}>{m.phone}</a> <span className="text-xs text-slate-500">{formatDate(m.createdAt)}</span></p>
                <p className={`whitespace-pre-wrap break-words text-sm ${m.isRead ? "text-slate-500" : "font-semibold"}`}>{m.message}</p>
              </div>
              {!m.isRead && <ActionButton action={markInquiryReadAction.bind(null, m.id)} label="পড়া হয়েছে" className="btn-secondary btn-sm" />}
            </li>
          ))}
        </ul>
      </section>

      {canList && (
        <StoreListings
          products={products.map((p) => ({ id: p.id, name: p.name, unit: p.unit.name, publicUnit: p.publicUnit, isPublic: p.isPublic, price: p.publicPrice === null ? null : num(p.publicPrice), stock: num(p.publicStock ?? 0), image: p.image?.updatedAt.getTime() ?? null }))}
        />
      )}

      {canSettings && (
        <section className="panel mt-4 max-w-3xl p-4">
          <h2 className="mb-2 text-sm font-semibold text-ink-800">স্টোর সেটিংস</h2>
          <ActionForm action={saveStoreSettingAction}>
            {ctx.user.isSuperAdmin ? (
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" name="enabled" defaultChecked={setting?.enabled} />
                এই ব্যবসার পাবলিক স্টোর (/shop) চালু
              </label>
            ) : (
              <p className="text-sm text-slate-600">স্টোর {setting?.enabled ? "চালু আছে" : "বন্ধ আছে — চালু করতে প্ল্যাটফর্ম মালিকের সাথে যোগাযোগ করুন"}</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm sm:col-span-2">স্টোরে দেখানো কোম্পানির নাম<input name="storeName" maxLength={100} className="input mt-1 w-full" defaultValue={setting?.storeName ?? ""} placeholder={ctx.business.name} /></label>
              <label className="text-sm">কল করার নম্বর<input name="phone" className="input mt-1 w-full" defaultValue={setting?.phone ?? ""} /></label>
              <label className="text-sm">WhatsApp নম্বর<input name="whatsapp" className="input mt-1 w-full" defaultValue={setting?.whatsapp ?? ""} placeholder="01XXXXXXXXX" /></label>
              <label className="text-sm">বিকাশ নম্বর<input name="bkashNumber" className="input mt-1 w-full" defaultValue={setting?.bkashNumber ?? ""} /></label>
              <label className="text-sm">নগদ (Nagad) নম্বর<input name="nagadNumber" className="input mt-1 w-full" defaultValue={setting?.nagadNumber ?? ""} /></label>
              <label className="text-sm sm:col-span-2">স্টোর পেজের ছোট পরিচিতি<textarea name="intro" rows={2} maxLength={500} className="input mt-1 w-full" defaultValue={setting?.intro ?? ""} /></label>
            </div>
            <SubmitButton>সংরক্ষণ করুন</SubmitButton>
          </ActionForm>
        </section>
      )}
    </>
  );
}
