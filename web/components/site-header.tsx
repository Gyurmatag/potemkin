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
  { href: "/onboarding", label: "Sites", match: (path: string) => path.startsWith("/onboarding") },
  { href: "/findings", label: "Findings", match: (path: string) => path.startsWith("/findings") },
  { href: "/ledger", label: "Ledger", match: (path: string) => path.startsWith("/ledger") },
  { href: "/status", label: "Status", match: (path: string) => path.startsWith("/status") },
] as const;

/** The product's sections, for a visitor. */
const publicNavigation = [
  { href: "/#product", label: "Product", match: () => false },
  { href: "/#how-it-works", label: "How it works", match: () => false },
  { href: "/#plans", label: "Plans", match: () => false },
  { href: "/demo", label: "Demo", match: (path: string) => path.startsWith("/demo") },
  { href: "/status", label: "Status", match: (path: string) => path.startsWith("/status") },
] as const;

/**
 * The header: the wordmark, where you can go, and one or two actions on the right. White, frosted,
 * a hairline underneath; the content scrolls underneath it.
 */
export type HeaderUser = { email: string; name: string | null; operator: boolean };

export function SiteHeader({ user }: { user: HeaderUser | null; chainId?: string | null }) {
  const pathname = usePathname();
  const signedIn = user !== null;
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
              <Account user={user} />
              <SignOut />
            </>
          ) : (
            <>
              <Button asChild variant="outline" size="lg" className="h-10 px-4.5">
                <Link href="/login">Log in</Link>
              </Button>
              <Button asChild size="lg" className="h-10 px-4.5">
                <Link href="/signup?next=/onboarding">Get started</Link>
              </Button>
            </>
          )}
        </div>
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-line" />
    </header>
  );
}

/** The signed-in identity: an initial in a circle, the email on hover; "Operator" for the passcode. */
function Account({ user }: { user: HeaderUser }) {
  const label = user.operator ? "Operator" : (user.name ?? user.email);
  const initial = (user.operator ? "O" : (user.name ?? user.email)).trim().charAt(0).toUpperCase() || "?";
  return (
    <Link
      href="/settings"
      className="hidden items-center gap-2.5 rounded-full py-1 pr-3 pl-1 transition-colors hover:bg-paper lg:flex"
      title={`${user.operator ? "Signed in with the console access code" : user.email}. Settings and your Grok key.`}
    >
      <span aria-hidden className="grid size-8 place-items-center rounded-full bg-paper text-[0.8125rem] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--line)]">
        {initial}
      </span>
      <span className="max-w-[12rem] truncate text-[0.875rem] text-ink-2">{label}</span>
    </Link>
  );
}

function SignOut() {
  return (
    <Button
      variant="outline"
      size="lg"
      className="h-10 px-4.5"
      onClick={async () => {
        await Promise.allSettled([
          fetch("/api/console/logout", { method: "POST" }),
          fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
        ]);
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
