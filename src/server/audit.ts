import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { withBypassTenantCheck } from "@/lib/tenant-isolation";
import { getClientIp } from "./auth";

export type AuditAction = "CREATE" | "UPDATE" | "DELETE" | "LOGIN" | "LOGOUT" | "LOGIN_FAILED";

export async function audit(params: {
  businessId?: string | null;
  userId: string | null;
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  details?: Prisma.InputJsonValue;
}) {
  try {
    const ipAddress = await getClientIp();
    let details = params.details;
    // the actor's name is kept with the entry, so it still reads after the user is renamed or removed
    if (params.userId && (details === undefined || (typeof details === "object" && details !== null && !Array.isArray(details)))) {
      const actor = await withBypassTenantCheck(() => prisma.user.findUnique({ where: { id: params.userId! }, select: { name: true } })).catch(() => null);
      if (actor?.name) details = { ...(details as Prisma.InputJsonObject | undefined), actorName: actor.name };
    }
    await withBypassTenantCheck(() =>
      prisma.auditLog.create({
        data: {
          businessId: params.businessId ?? null,
          userId: params.userId,
          action: params.action,
          entity: params.entity,
          entityId: params.entityId ?? null,
          details,
          ipAddress,
        },
      })
    );
  } catch (err) {
    console.error("audit log failed", err); // auditing must never break the main operation
  }
}
