// Online store (/shop): labels and rules shared by the public page and the dashboard. Client-safe.

export const ORDER_STATUSES = ["PENDING", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "নতুন",
  CONFIRMED: "নিশ্চিত",
  SHIPPED: "পাঠানো হয়েছে",
  DELIVERED: "ডেলিভারি সম্পন্ন",
  CANCELLED: "বাতিল",
};

/** the only allowed status changes */
export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["SHIPPED", "DELIVERED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "CANCELLED"],
  DELIVERED: [],
  CANCELLED: [],
};

export const PAY_METHODS = ["COD", "BKASH", "NAGAD"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = { COD: "ক্যাশ অন ডেলিভারি", BKASH: "বিকাশ", NAGAD: "নগদ (Nagad)" };

/** shown on /shop when neither the store settings nor the business gives a name */
export const DEFAULT_STORE_NAME = "আল্লাহর দান এন্টারপ্রাইজ";

/** offered for a store product's unit; any other text can be typed */
export const PUBLIC_UNITS = ["কেজি", "২৫ কেজি বস্তা", "৫০ কেজি বস্তা", "৫৫ কেজি বস্তা", "পিস", "ডজন", "লিটার"] as const;

/**
 * How many base units one online unit holds, when the names say so: the same unit, "৫০ কেজি বস্তা" of a product
 * kept in কেজি, a dozen of পিস. null = cannot tell, the person converting the order has to enter it.
 */
export function unitsPerPublicUnit(publicUnit: string, baseUnit: string): number | null {
  const clean = (s: string) => s.trim().toLowerCase().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const unit = clean(publicUnit);
  const base = clean(baseUnit);
  if (unit === base) return 1;
  if (["কেজি", "kg"].includes(base)) {
    const m = /^(\d+(?:\.\d+)?)?\s*(?:কেজি|kg)(?![a-z])/.exec(unit);
    return m ? Number(m[1] ?? 1) || null : null;
  }
  if (["পিস", "pcs", "pc"].includes(base) && unit === "ডজন") return 12;
  return null;
}

export const MAX_CART_LINES = 30;
export const MAX_QUANTITY = 1000;

/** wa.me needs the country code without "+"; BD numbers start with 01 */
export const waNumber = (mobile: string) => (mobile.startsWith("01") ? `88${mobile}` : mobile);
