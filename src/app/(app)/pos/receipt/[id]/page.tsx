import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma, num } from "@/lib/db";
import { formatDateTime, formatMoney, formatQty } from "@/lib/format";
import { requirePermission } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";
import { ReceiptActions } from "./receipt-actions";

export const metadata: Metadata = { title: "POS রিসিট" };

const METHOD: Record<string, string> = { CASH: "নগদ", BANK: "ব্যাংক/কার্ড", MOBILE: "মোবাইল ব্যাংকিং", EXCHANGE: "এক্সচেঞ্জ ক্রেডিট", DUE: "বাকি" };

export default async function PosReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const ctx = await requirePermission("pos:sell");
  const { id } = await params;
  const p = await readParams(searchParams);
  const size: "80" | "a4" = p.size === "a4" ? "a4" : "80";
  const sale = await prisma.posSale.findFirst({ where: { id, businessId: ctx.business.id }, include: { items: true, payments: true } });
  if (!sale) notFound();
  const cur = ctx.business.currencySymbol;
  const m = (n: unknown) => formatMoney(num(n), cur);
  const thermal = size === "80";
  const b = ctx.business;

  return (
    <div>
      {/* the global print rule is A4; the receipt sets its own page size (this rule comes later, so it wins) */}
      <style>{(thermal ? "@page { size: 80mm auto; margin: 4mm; }" : "@page { size: A4 portrait; margin: 12mm; }") +
        // the app-wide print rules make every table cell 12pt bold with borders; the receipt keeps its own compact look
        `@media print { .receipt table th, .receipt table td { font-size: ${thermal ? "9pt" : "11pt"} !important; font-weight: 500 !important; padding: 1px 2px !important; border: 0 !important; background: none !important; line-height: 1.25 !important; } .receipt table th { font-weight: 700 !important; } .receipt { font-size: ${thermal ? "9pt" : "11pt"} !important; } }`}</style>
      <ReceiptActions id={sale.id} size={size} auto={p.auto === "1"} />
      <div className={`receipt mx-auto bg-white text-black ${thermal ? "w-[72mm] text-[11px] leading-snug" : "w-full max-w-[190mm] text-sm"}`} style={{ fontFamily: "inherit" }}>
        <div className="text-center">
          <div className={`font-bold ${thermal ? "text-sm" : "text-xl"}`}>{b.name}</div>
          {b.address && <div>{b.address}</div>}
          {b.mobile && <div>মোবাইল: {b.mobile}</div>}
          {b.binNumber && <div>BIN: {b.binNumber}</div>}
        </div>
        <hr className="my-1.5 border-dashed border-black" />
        <div className="flex justify-between">
          <span>বিল: <b>{sale.billNo}</b></span>
          <span>{formatDateTime(sale.createdAt)}</span>
        </div>
        <div className="flex justify-between">
          <span>ক্যাশিয়ার: {sale.soldByName}</span>
          {sale.customerName && <span>গ্রাহক: {sale.customerName}{sale.customerPhone ? ` (${sale.customerPhone})` : ""}</span>}
        </div>
        <hr className="my-1.5 border-dashed border-black" />
        <table className="w-full">
          <thead>
            <tr className="border-b border-dashed border-black text-left">
              <th className="py-0.5">পণ্য</th>
              <th className="text-right">পরিমাণ</th>
              <th className="text-right">দর</th>
              <th className="text-right">মোট</th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="py-0.5 pr-1">
                  {i.productName}
                  {i.batchNo ? <span className="block text-[9px]">ব্যাচ {i.batchNo}</span> : null}
                  {num(i.discount) > 0 ? <span className="block text-[9px]">ছাড় −{m(i.discount)}</span> : null}
                </td>
                <td className="text-right whitespace-nowrap">{formatQty(num(i.quantity))}{i.unitName ? ` ${i.unitName}` : ""}</td>
                <td className="text-right whitespace-nowrap">{m(i.unitPrice)}</td>
                <td className="text-right whitespace-nowrap">{m(i.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr className="my-1.5 border-dashed border-black" />
        <dl className="space-y-0.5">
          <Row k="সাবটোটাল" v={m(sale.subtotal)} />
          {num(sale.discount) > 0 && <Row k="ডিসকাউন্ট" v={`−${m(sale.discount)}`} />}
          {num(sale.vatAmount) > 0 && <Row k={`ভ্যাট (${num(sale.vatPercent)}%)`} v={m(sale.vatAmount)} />}
          <Row k="সর্বমোট" v={m(sale.total)} bold />
          {sale.payments.map((pm) => (
            <Row key={pm.id} k={`${METHOD[pm.method] ?? pm.method}${pm.reference ? ` (${pm.reference})` : ""}`} v={m(pm.amount)} />
          ))}
          {num(sale.cashTendered) > 0 && <Row k="গৃহীত নগদ" v={m(sale.cashTendered)} />}
          {num(sale.changeReturned) > 0 && <Row k="ফেরত" v={m(sale.changeReturned)} bold />}
          {num(sale.dueAmount) > 0 && <Row k="বাকি" v={m(sale.dueAmount)} bold />}
        </dl>
        <hr className="my-1.5 border-dashed border-black" />
        <div className="text-center">{b.invoiceFooter || "ধন্যবাদ! আবার আসবেন।"}</div>
        <div className="mt-1 text-center text-[9px]">বিক্রিত পণ্য ফেরতের জন্য এই রিসিট দেখাবেন</div>
      </div>
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-bold" : ""}`}>
      <dt>{k}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
}
