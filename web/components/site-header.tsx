"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FacadeMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import type { ConnectionStatus } from "@/components/theater/model";
import { useTheater } from "@/hooks/use-theater";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

/** The console's screens, for a signed-in operator. */
const consoleNavigation = [
  { href: "/", label: "Theater", match: (path: string) => path === "/" || path.startsWith("/sessions") },
  { href: "/findings", label: "Findings", match: (path: string) => path.startsWith("/findings") },
  { href: "/ledger", label: "Ledger", match: (path: string) => path.startsWith("/ledger") },
  { href: "/status", label: "Status", match: (path: string) => path.startsWith("/status") },
] as const;

/** The product's sections, for a visitor. */
const publicNavigation = [
  { href: "/#product", label: "Product", match: () => false },
  { href: "/#how-it-works", label: "How it works", match: () => false },
  { href: "/#install", label: "Install", match: () => false },
  { href: "/status", label: "Status", match: (path: string) => path.startsWith("/status") },
] as const;

/**
 * The header: the wordmark, where you can go, and one or two actions on the right. White, frosted,
 * a hairline underneath; the content scrolls underneath it.
 */
export function SiteHeader({ signedIn }: { signedIn: boolean; chainId?: string | null }) {
  const pathname = usePathname();
  const navigation = signedIn ? consoleNavigation : publicNavigation;
  return (
    <header className="glass-chrome sticky top-0 z-40">
      <div className="mx-auto flex h-(--header-h) w-full max-w-[1440px] items-center gap-8 px-5 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md text-[1.1875rem] font-semibold tracking-[-0.03em] text-ink outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <FacadeMark className="size-6" />
          <span>{site.projectName}</span>
        </Link>
        <nav aria-label="Main" className="hidden h-full items-center gap-1 md:flex">
          {navigation.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center rounded-full px-3.5 text-[0.9375rem] text-ink-2 transition-colors duration-150 ease-apple outline-none hover:bg-paper hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50",
                  active && "bg-paper text-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {signedIn ? (
            <>
              <StreamState />
              <SignOut />
            </>
          ) : (
            <>
              <Button asChild variant="outline" size="lg" className="h-10 px-4.5">
                <Link href="/login">Log in</Link>
              </Button>
              <Button asChild size="lg" className="h-10 px-4.5">
                <Link href="/onboarding">Get started</Link>
              </Button>
            </>
          )}
        </div>
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-line" />
    </header>
  );
}

function SignOut() {
  return (
    <Button
      variant="outline"
      size="lg"
      className="h-10 px-4.5"
      onClick={async () => {
        await fetch("/api/console/logout", { method: "POST" });
        window.location.assign("/");
      }}
    >
      Sign out
    </Button>
  );
}

const STREAM_LABEL: Record<ConnectionStatus, string> = {
  open: "Live",
  connecting: "Connecting",
  reconnecting: "Reconnecting",
  closed: "Offline",
};

/** The Theater WebSocket's real state: the dot breathes only while it is open. */
function StreamState() {
  const { state } = useTheater();
  const live = state.connection === "open";
  return (
    <span
      className="mr-2 hidden h-10 items-center gap-2 rounded-full px-3 text-[0.875rem] font-medium sm:flex"
      title="The Theater event stream (WebSocket)"
    >
      <span aria-hidden className="live-dot" data-live={live ? "true" : "false"} />
      <span className={live ? "text-ink" : "text-warn"} aria-live="polite">
        {STREAM_LABEL[state.connection]}
      </span>
    </span>
  );
}
