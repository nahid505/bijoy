// One rule for every module: an approved entry is locked. Nobody edits or deletes it directly; the owner / a super admin
// first unlocks it (an explicit, audited step), corrects it, and it is approved again. Safe to import in client code.

export const LOCKED_BADGE = "অনুমোদিত ও লক করা";
export const LOCKED_MESSAGE = "এন্ট্রিটি অনুমোদিত ও লক করা — সম্পাদনা বা মুছে ফেলা যাবে না। সংশোধন দরকার হলে মালিক বা সুপার অ্যাডমিন আগে লক খুলবেন।";
export const UNLOCK_DENIED_MESSAGE = "অনুমোদিত এন্ট্রির লক শুধু মালিক বা সুপার অ্যাডমিন খুলতে পারবেন";

/** Approval is recorded differently per module: verificationStatus (vouchers, attendance), status (transfers, mill, depot) or verified. */
export type ApprovalFields = { verificationStatus?: string | null; status?: string | null; verified?: boolean | null };

export function isApproved(e: ApprovalFields): boolean {
  return e.verified === true || e.verificationStatus === "VERIFIED" || e.status === "APPROVED" || e.status === "VERIFIED";
}

export function canUnlock(who: { isOwner: boolean; user: { isSuperAdmin: boolean } }): boolean {
  return who.isOwner || who.user.isSuperAdmin;
}
