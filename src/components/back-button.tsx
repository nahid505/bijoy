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

type NavigationLike = { currentEntry: { index: number } | null; entries(): { url: string | null }[] };

/** Entries that "back" must never land on: this page itself and, on a voucher, its own edit / print
 *  pages and entry forms (they only lead here again). */
function leadsBackHere(path: string, current: string): boolean {
  if (path === current || path === "/login") return true;
  if (!/^\/vouchers\/v\/[^/]+$/.test(current)) return false;
  return path.startsWith(`${current}/`) || /\/(new|edit)$/.test(path);
}

/** Goes back to the nearest earlier page of this app that is a different one. False: there is none. */
function goBackInApp(current: string, goBack: () => void, fallback: () => void): boolean {
  const nav = (window as Window & { navigation?: NavigationLike }).navigation;
  if (nav?.currentEntry) {
    const entries = nav.entries(); // this site's history only
    const now = nav.currentEntry.index;
    for (let i = now - 1; i >= 0; i--) {
      const url = entries[i]?.url;
      if (url && !leadsBackHere(new URL(url).pathname, current)) {
        window.history.go(i - now);
        return true;
      }
    }
    return false;
  }
  // browsers without the Navigation API cannot look at the history: go back, and check where we landed
  const referrer = document.referrer;
  const fromApp = referrer !== window.location.href && referrer.startsWith(window.location.origin + "/");
  if (window.history.length <= 1 || (pagesSeen <= 1 && !fromApp)) return false;
  goBack();
  window.setTimeout(() => {
    if (window.location.pathname === current) fallback();
  }, 700);
  return true;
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
      // never leave the app or reload this page: go back to a different page of ours, else to the list
      const toFallback = () => {
        // a page can name its own list: <span data-back-fallback="/…">
        const own = document.querySelector<HTMLElement>("[data-back-fallback]")?.dataset.backFallback;
        const target = own || getFallbackUrl(pathname);
        router.push(target === pathname ? "/dashboard" : target);
      };
      if (!goBackInApp(pathname, () => router.back(), toFallback)) toFallback();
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
