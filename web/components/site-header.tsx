"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navigation, site } from "@/lib/site";
import { cn } from "@/lib/utils";

/** Calm, translucent header: lockup and a few links. */
export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-background/85 backdrop-blur-xl backdrop-saturate-150">
      <div className="page-shell flex h-14 items-center gap-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-brand-700 text-[0.8125rem] text-white">
            {site.projectName.slice(0, 1)}
          </span>
          <span>{site.projectName}</span>
        </Link>
        <nav aria-label="Main" className="ml-auto flex items-center gap-1">
          {navigation.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors duration-150 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                  active && "bg-surface font-medium text-foreground",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
