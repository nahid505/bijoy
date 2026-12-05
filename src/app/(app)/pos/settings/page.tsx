import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { POS_ROLES } from "@/server/services/pos";
import { PosNav } from "../pos-nav";
import { CreateRolesForm } from "./roles-form";

export const metadata: Metadata = { title: "POS ভূমিকা" };

export default async function PosSettingsPage() {
  const ctx = await requirePermission("pos:manage");
  const existing = new Set((await prisma.role.findMany({ where: { businessId: ctx.business.id, name: { in: POS_ROLES.map((r) => r.name) } }, select: { name: true } })).map((r) => r.name));
  return (
    <>
      <PageHeader title="POS ভূমিকা" description="সুপারশপে কে কী করতে পারবেন। ভূমিকা তৈরি করে ব্যবহারকারী পাতা থেকে মানুষকে সেই ভূমিকা দিন।" className="mb-3" />
      <PosNav />
      <div className="card max-w-2xl space-y-3 p-4">
        <ul className="space-y-2 text-sm">
          {POS_ROLES.map((r) => (
            <li key={r.name} className="rounded-md bg-slate-50 p-3">
              <p className="font-semibold">{r.name} {existing.has(r.name) ? <span className="text-xs font-normal text-emerald-700">✓ আছে</span> : <span className="text-xs font-normal text-amber-700">এখনও নেই</span>}</p>
              <p className="text-slate-600">{r.description}</p>
            </li>
          ))}
        </ul>
        {ctx.isOwner ? <CreateRolesForm /> : <p className="text-sm text-slate-500">শুধু ব্যবসার মালিক ভূমিকা তৈরি করতে পারেন।</p>}
      </div>
    </>
  );
}
