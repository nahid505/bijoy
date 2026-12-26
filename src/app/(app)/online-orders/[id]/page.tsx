import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma, num } from "@/lib/db";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { NEXT_STATUSES, ORDER_STATUS_LABELS, PAY_METHOD_LABELS } from "@/lib/store";
import { ActionButton, ActionForm, PrintButton, SubmitButton } from "@/components/forms";
import { Badge, PageHeader } from "@/components/ui";
import { can, requirePermission } from "@/server/auth";
import { isRestricted } from "@/server/party-scope";
import { convertOrderAction, setOrderStatusAction } from "@/server/actions/online-orders";
import { orderVoucher } from "@/server/services/online-store";

export const metadata: Metadata = { title: "অনলাইন অর্ডার" };

/** One order: the printable invoice, status changes and the one-click sale. */
export default async function OnlineOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("sales:view");
  if (isRestricted(ctx)) redirect("/forbidden");
  const order = await prisma.onlineOrder.findFirst({ where: { id: (await params).id, businessId: ctx.business.id }, include: { items: true } });
  if (!order) notFound();
  const [voucher, accounts, stock] = await Promise.all([
    orderVoucher(ctx.business.id, order.voucherId),
    prisma.account.findMany({ where: { businessId: ctx.business.id, kind: { in: ["CASH", "BANK"] }, isActive: true }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.product.findMany({ where: { businessId: ctx.business.id, id: { in: order.items.map((i) => i.productId) } }, select: { id: true, stock: true } }),
  ]);
  const short = order.items.filter((i) => num(i.quantity) > num(stock.find((p) => p.id === i.productId)?.stock ?? 0));
  const manage = can(ctx, "sales:create");
  const money = (n: number) => formatMoney(n, ctx.business.currencySymbol);

  return (
    <>
      <div className="no-print">
        <PageHeader
          title={`অর্ডার ${order.orderNo}`}
          crumbs={[{ label: "অনলাইন অর্ডার", href: "/online-orders" }, { label: order.orderNo }]}
          actions={<PrintButton label="ইনভয়েস প্রিন্ট" />}
        />
        <div className="panel mb-4 flex flex-wrap items-center gap-2 p-3">
          <span className="text-sm">অবস্থা:</span>
          <Badge tone={order.status === "PENDING" ? "amber" : "slate"}>{ORDER_STATUS_LABELS[order.status]}</Badge>
          {manage && NEXT_STATUSES[order.status].map((s) => (
            <ActionButton
              key={s}
              action={setOrderStatusAction.bind(null, order.id, s)}
              label={s === "CANCELLED" ? "অর্ডার বাতিল" : `${ORDER_STATUS_LABELS[s]} করুন`}
              className={s === "CANCELLED" ? "btn-danger btn-sm" : "btn-secondary btn-sm"}
              confirmText={s === "CANCELLED" ? "অর্ডারটি বাতিল করতে চান?" : undefined}
            />
          ))}
        </div>
        {voucher ? (
          <p className="panel mb-4 p-3 text-sm">
            ✓ বিক্রয়ে রূপান্তর হয়েছে — ভাউচার <Link prefetch={false} className="font-semibold underline" href={`/vouchers/v/${voucher.id}`}>{voucher.voucherNo}</Link>
          </p>
        ) : (
          manage && order.status !== "CANCELLED" && (
            <div className="panel mb-4 p-3">
              {short.length > 0 && (
                <p className="mb-2 rounded-lg bg-amber-50 p-2 text-sm font-semibold text-amber-800">
                  ⚠ স্টক কম: {short.map((i) => i.productName).join(", ")} — রূপান্তর করলে স্টক ঋণাত্মক হবে
                </p>
              )}
              <ActionForm action={convertOrderAction.bind(null, order.id)} className="flex flex-wrap items-end gap-3">
                <label className="text-sm">
                  টাকা যে হিসাবে জমা হলো
                  <select name="accountId" className="input mt-1 w-56" required defaultValue={accounts[0]?.id}>
                    {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </label>
                <SubmitButton>বিক্রয় ও স্টকে রূপান্তর করুন</SubmitButton>
              </ActionForm>
              <p className="mt-2 text-xs text-slate-500">আজকের তারিখে পূর্ণ পরিশোধিত বিক্রয় ভাউচার হবে এবং স্টক কমবে। টাকা হাতে পাওয়ার পরে করুন।</p>
            </div>
          )
        )}
      </div>

      <article className="panel max-w-3xl p-5 print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <header className="mb-4 flex items-start justify-between gap-4 border-b border-rule pb-3">
          <div>
            <h2 className="text-lg font-bold">{ctx.business.name}</h2>
            {ctx.business.address && <p className="text-xs">{ctx.business.address}</p>}
            {ctx.business.mobile && <p className="text-xs">{ctx.business.mobile}</p>}
          </div>
          <div className="text-right text-sm">
            <p className="font-bold">ইনভয়েস (অনলাইন অর্ডার)</p>
            <p translate="no">{order.orderNo}</p>
            <p>{formatDate(order.createdAt)}</p>
          </div>
        </header>
        <div className="mb-3 text-sm">
          <p><b>{order.customerName}</b> · <a href={`tel:${order.customerPhone}`}>{order.customerPhone}</a></p>
          <p className="whitespace-pre-wrap break-words">{order.customerAddress}</p>
          {order.note && <p className="text-slate-600">নোট: {order.note}</p>}
          <p>পেমেন্ট: {PAY_METHOD_LABELS[order.paymentMethod]}</p>
        </div>
        <table className="table w-full text-sm">
          <thead>
            <tr><th>পণ্য</th><th className="text-right">পরিমাণ</th><th className="text-right">দর</th><th className="text-right">মোট</th></tr>
          </thead>
          <tbody>
            {order.items.map((i) => (
              <tr key={i.id}>
                <td>{i.productName}</td>
                <td className="text-right tabular-nums">{formatQty(num(i.quantity))} {i.unitName}</td>
                <td className="text-right tabular-nums">{money(num(i.price))}</td>
                <td className="text-right tabular-nums">{money(num(i.amount))}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={3} className="text-right font-bold">সর্বমোট</td>
              <td className="text-right font-bold tabular-nums">{money(num(order.totalAmount))}</td>
            </tr>
          </tbody>
        </table>
      </article>
    </>
  );
}
