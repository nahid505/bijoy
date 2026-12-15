import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/server/auth";
import { FEATURE_KEYS } from "@/lib/features";
import { isDepot } from "@/lib/depot";
import { businessModules } from "@/lib/business-types";
import { saveRoleAction } from "@/server/actions/business";
import { RoleForm } from "../role-form";

export const metadata: Metadata = { title: "নতুন রোল" };

export default async function NewRolePage() {
  const ctx = await requirePermission("roles:manage");
  const off = FEATURE_KEYS.filter((k) => !ctx.features.includes(k));
  return (
    <>
      <PageHeader title="নতুন রোল" crumbs={[{ label: "রোল ও অনুমতি", href: "/roles" }, { label: "নতুন" }]} />
      <section className="panel p-5"><RoleForm action={saveRoleAction.bind(null, null)} offFeatures={off} depot={isDepot(ctx.business.businessType)} riceMill={businessModules(ctx.business.businessTypes).has("RICE_MILL")} supershop={businessModules(ctx.business.businessTypes).has("SUPERSHOP")} rentedMill={businessModules(ctx.business.businessTypes).has("RENTED_MILL")} companyDepot={businessModules(ctx.business.businessTypes).has("COMPANY_DEPOT")} /></section>
    </>
  );
}
