"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface PosTab {
  href: string;
  label: string;
}

/** The tab bar itself (client: needs the current path). Which tabs appear is decided on the server in PosNav. */
export function PosNavTabs({ tabs }: { tabs: PosTab[] }) {
  const path = usePathname();
  const active = (href: string) => (href === "/pos" ? path === "/pos" : path === href || path.startsWith(`${href}/`));
  return (
    <nav className="no-print mb-4 flex flex-wrap gap-1.5 border-b border-slate-200 pb-3" aria-label="POS">
      {tabs.map((t) => (
        <Link key={t.href} prefetch={false} href={t.href} className={active(t.href) ? "btn-primary btn-sm" : "btn-secondary btn-sm"} aria-current={active(t.href) ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
