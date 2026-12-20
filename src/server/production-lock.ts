// An approved (VERIFIED) production batch is locked: only the owner or a super admin changes or deletes it.
// The accountant who entered it, or any other member, cannot — in the screens or by calling the actions / opening the edit URL directly.

export const APPROVED_PRODUCTION_MESSAGE = "অনুমোদিত উৎপাদন হিসাবরক্ষক সম্পাদনা করতে পারবেন না";

type Who = { isOwner: boolean; user: { isSuperAdmin: boolean } };

/** true when this production voucher is approved and `who` is not allowed to change it. */
export function isProductionLockedFor(voucher: { type: string; verificationStatus: string | null }, who: Who): boolean {
  return voucher.type === "PRODUCTION" && voucher.verificationStatus === "VERIFIED" && !(who.isOwner || who.user.isSuperAdmin);
}
