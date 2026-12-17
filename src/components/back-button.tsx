"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useT } from "@/components/lang";

/**
 * Calculates a safe fallback URL when there is no browser history or when
 * navigating back would exit the application.
 */
function getFallbackUrl(pathname: string): string {
  if (!pathname || pathname === "/dashboard" || pathname === "/") return "/dashboard";
  if (pathname === "/depot/deliveries") return "/dashboard";
  if (pathname.startsWith("/depot/deliveries")) return "/depot/deliveries";
  if (pathname.startsWith("/depot/dealers")) return "/depot/dealers";
  if (pathname.startsWith("/depot/products")) return "/depot/products";
  if (pathname.startsWith("/depot/expenses")) return "/depot/expenses";
  if (pathname.startsWith("/depot/collections")) return "/depot/collections";
  if (pathname.startsWith("/depot/payments")) return "/depot/payments";
  if (pathname.startsWith("/depot/stock-in")) return "/depot/stock-in";
  if (pathname.startsWith("/depot/stock-adjust")) return "/depot/stock-adjust";
  // a voucher can be a sale, purchase, receipt… of any business: no single list is right for it
  if (pathname.startsWith("/vouchers") || pathname.startsWith("/depot")) return "/dashboard";

  // Generic parent segment fallback: e.g. /customers/new -> /customers
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length > 1) {
    return "/" + segments.slice(0, -1).join("/");
  }
  return "/dashboard";
}

// pages opened inside the app since the last full load (for browsers without the Navigation API)
let lastPath = "";
let pagesSeen = 0;

/** True when the previous history entry is a page of this app, so "back" returns to where the user came from. */
function hasInAppHistory(): boolean {
  const nav = (window as Window & { navigation?: { canGoBack: boolean } }).navigation;
  if (nav) return nav.canGoBack; // counts only this site's entries
  if (window.history.length <= 1) return false;
  return pagesSeen > 1 || document.referrer.startsWith(window.location.origin + "/");
}

/**
 * Standalone BackButton component that can be used anywhere in the app.
 */
export function BackButton({
  fallbackHref,
  label,
  className = "",
}: {
  fallbackHref?: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useT();

  const handleBack = () => {
    if (typeof window !== "undefined") {
      if (fallbackHref) {
        router.push(fallbackHref);
        return;
      }
      // never leave the app: go back only to a page of ours, else to the fallback
      if (hasInAppHistory()) {
        router.back();
      } else {
        router.push(getFallbackUrl(pathname));
      }
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      className={`group inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 hover:text-gray-900 shadow-sm transition-colors cursor-pointer ${className}`}
      aria-label={label ?? t("পেছনে যান")}
      title={label ?? t("পেছনে যান")}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-4 w-4 shrink-0 text-gray-600 transition-transform group-hover:-translate-x-0.5"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M19 12H5" />
        <path d="M12 19l-7-7 7-7" />
      </svg>
      <span>{label ?? t("পেছনে যান")}</span>
    </button>
  );
}

/**
 * Top Back Bar rendered inside the main content container above pages.
 * Hides on dashboard and root home page.
 */
export function TopBackBar() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname && pathname !== lastPath) {
      lastPath = pathname;
      pagesSeen += 1;
    }
  }, [pathname]);

  // Do not show back button on dashboard or root page
  if (!pathname || pathname === "/dashboard" || pathname === "/") {
    return null;
  }

  return (
    <div className="no-print mb-2.5 flex items-center">
      <BackButton />
    </div>
  );
}
