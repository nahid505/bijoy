// The "লেনদেনের ধরন" filter of ledger statements (URL ?txn=…).
export const TXN_FILTERS = [
  { key: "PURCHASE", label: "ক্রয়", voucherTypes: ["PURCHASE"] },
  // a depot delivery challan is a sale to the dealer
  { key: "SALE", label: "বিক্রয়", voucherTypes: ["SALES", "DEPOT_DELIVERY"] },
  { key: "PAYMENT", label: "পেমেন্ট", voucherTypes: ["PAYMENT"] },
  { key: "RECEIVE", label: "রিসিভ", voucherTypes: ["RECEIPT"] },
] as const;

export const txnFilter = (key: string | undefined) => TXN_FILTERS.find((f) => f.key === key);
