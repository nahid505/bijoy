import { can, getContext } from "@/server/auth";
import { PosNavTabs, type PosTab } from "./pos-nav-tabs";

/** Tab bar shared by every /pos page (hidden when printing). A salesman sees the counter tabs, the accountant all of them. */
export async function PosNav() {
  const ctx = await getContext();
  if (!ctx) return null;
  const sell = can(ctx, "pos:sell");
  const manage = can(ctx, "pos:manage");
  const reports = can(ctx, "pos:reports");
  const tabs: (PosTab | false)[] = [
    sell && { href: "/pos", label: "🧾 কাউন্টার" },
    sell && { href: "/pos/sales", label: "বিল তালিকা" },
    sell && { href: "/pos/returns", label: "রিটার্ন / এক্সচেঞ্জ" },
    sell && { href: "/pos/shifts", label: "শিফট" },
    manage && { href: "/pos/products", label: "পণ্য" },
    manage && { href: "/pos/suppliers", label: "সরবরাহকারী" },
    manage && { href: "/pos/purchases", label: "ক্রয়" },
    manage && { href: "/pos/production", label: "উৎপাদন" },
    manage && { href: "/pos/stock", label: "স্টক" },
    manage && { href: "/pos/expiry", label: "মেয়াদ সতর্কতা" },
    manage && { href: "/pos/cash", label: "ক্যাশ বুক" },
    reports && { href: "/pos/reports/daily", label: "দৈনিক রিপোর্ট" },
    reports && { href: "/pos/reports/monthly", label: "মাসিক রিপোর্ট" },
    manage && { href: "/pos/barcode-labels", label: "বারকোড লেবেল" },
    ctx.isOwner && { href: "/pos/settings", label: "ভূমিকা" },
  ];
  return <PosNavTabs tabs={tabs.filter((t): t is PosTab => !!t)} />;
}
