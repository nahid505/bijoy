import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { ActionButton } from "@/components/forms";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { FEATURE_KEYS } from "@/lib/features";
import { isDepot } from "@/lib/depot";
import { COMPANY_DEPOT_PERMISSIONS, DEPOT_PERMISSIONS, RENTED_MILL_PERMISSIONS, RICE_MILL_PERMISSIONS } from "@/lib/permissions";
import { businessModules } from "@/lib/business-types";
import { deleteRoleAction, saveRoleAction } from "@/server/actions/business";
import { RoleForm } from "../../role-form";
import { strList } from "@/lib/dialect";

export const metadata: Metadata = { title: "রোল সম্পাদনা" };

export default async function EditRolePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("roles:manage");
  const { id } = await params;
  const role = await prisma.role.findFirst({ where: { id, businessId: ctx.business.id } });
  if (!role) notFound();
  const permissions = strList(role.permissions);
  return (
    <>
      <PageHeader
        title={role.isSystem ? `রোল: ${role.name}` : `সম্পাদনা: ${role.name}`}
        description={role.isSystem ? "মালিক রোল পরিবর্তন বা মুছা যায় না" : undefined}
        crumbs={[{ label: "রোল ও অনুমতি", href: "/roles" }, { label: role.name }]}
        actions={!role.isSystem && <ActionButton action={deleteRoleAction.bind(null, role.id)} label="মুছুন" className="btn-danger" confirmText="রোলটি মুছে ফেলতে চান?" />}
      />
      <section className="panel p-5"><RoleForm action={saveRoleAction.bind(null, role.id)} defaults={{ ...role, permissions }} readOnly={role.isSystem} offFeatures={FEATURE_KEYS.filter((k) => !ctx.features.includes(k))} depot={isDepot(ctx.business.businessType) || permissions.some((p) => (DEPOT_PERMISSIONS as string[]).includes(p))} supershop={businessModules(ctx.business.businessTypes).has("SUPERSHOP") || permissions.some((p) => p.startsWith("pos:"))} rentedMill={businessModules(ctx.business.businessTypes).has("RENTED_MILL") || permissions.some((p) => (RENTED_MILL_PERMISSIONS as string[]).includes(p))} companyDepot={businessModules(ctx.business.businessTypes).has("COMPANY_DEPOT") || permissions.some((p) => (COMPANY_DEPOT_PERMISSIONS as string[]).includes(p))} riceMill={businessModules(ctx.business.businessTypes).has("RICE_MILL") || permissions.some((p) => (RICE_MILL_PERMISSIONS as string[]).includes(p))} /></section>
    </>
  );
}
