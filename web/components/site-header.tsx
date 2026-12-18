"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FacadeMark } from "@/components/brand-mark";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

/** The console's screens. Kept here; lib/site.ts `navigation` predates them. */
const consoleNavigation = [
  { href: "/", label: "Theater" },
  { href: "/ledger", label: "Ledger" },
  { href: "/status", label: "Status" },
] as const;

/**
 * Floating glass chrome: the facade mark, the wordmark and three pills. No hard bottom border: a
 * soft scroll-edge fade where content passes underneath (apple-design, materials).
 */
export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="glass-chrome sticky top-0 z-40">
      <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center gap-6 px-5 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg text-[0.9375rem] font-semibold tracking-[-0.01em] text-ink outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <FacadeMark className="size-7" />
          <span>{site.projectName}</span>
        </Link>
        <nav aria-label="Main" className="ml-auto flex items-center gap-1">
          {consoleNavigation.map((item) => {
            const active = item.href === "/" ? pathname === "/" || pathname.startsWith("/sessions") : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-sm text-muted-foreground transition-[color,background-color,box-shadow,transform] duration-150 ease-apple outline-none hover:bg-veil hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] active:duration-100",
                  active && "bg-brand-tint font-medium text-brand-ink shadow-[inset_0_0_0_1px_rgba(110,123,255,0.32)] hover:bg-brand-tint hover:text-brand-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
      {/* scroll-edge effect: the material fades into the page instead of ending on a line */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-full h-6 bg-gradient-to-b from-[rgba(7,9,18,0.55)] to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-[linear-gradient(90deg,transparent,rgba(110,123,255,0.28)_30%,rgba(199,125,255,0.22)_70%,transparent)]"
      />
    </header>
  );
}
