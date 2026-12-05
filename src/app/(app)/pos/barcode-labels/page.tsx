import type { Metadata } from "next";
import { prisma, num } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { PosNav } from "../pos-nav";
import { LabelDesigner } from "./label-designer";

export const metadata: Metadata = { title: "বারকোড লেবেল" };

export default async function BarcodeLabelsPage() {
  const ctx = await requirePermission("pos:manage");
  const products = await prisma.posProduct.findMany({
    where: { businessId: ctx.business.id, isActive: true },
    select: { id: true, name: true, barcode: true, code: true, salePrice: true },
    orderBy: { name: "asc" },
    take: 5000,
  });
  return (
    <>
      <PageHeader title="বারকোড লেবেল" description="পণ্যের Code 128 বারকোড লেবেল — থার্মাল স্টিকার রোল বা A4 শীটে প্রিন্ট। বারকোডবিহীন পণ্যে অভ্যন্তরীণ বারকোড তৈরি করা যায়।" className="mb-3" />
      <PosNav />
      <LabelDesigner products={products.map((p) => ({ id: p.id, name: p.name, barcode: p.barcode, code: p.code, price: num(p.salePrice) }))} currency={ctx.business.currencySymbol} />
    </>
  );
}
