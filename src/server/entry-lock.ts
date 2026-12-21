import "server-only";
import { isApproved, LOCKED_MESSAGE, type ApprovalFields } from "@/lib/entry-lock";
import { ForbiddenError } from "./auth";

/** Refuses (403) any change to an approved entry. Call it inside the service / action, before writing. */
export function assertUnlocked(entry: ApprovalFields | null | undefined): void {
  if (entry && isApproved(entry)) throw new ForbiddenError(LOCKED_MESSAGE);
}
