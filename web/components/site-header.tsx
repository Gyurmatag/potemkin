"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { FacadeMark } from "@/components/brand-mark";
import { formatClock, formatUtcClock } from "@/components/theater/format";
import type { ConnectionStatus } from "@/components/theater/model";
import { useTheater } from "@/hooks/use-theater";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

/** The console's screens. Kept here; lib/site.ts `navigation` predates them. */
const consoleNavigation = [
  { href: "/", label: "Theater", match: (path: string) => path === "/" || path.startsWith("/sessions") },
  { href: "/findings", label: "Findings", match: (path: string) => path.startsWith("/findings") },
  { href: "/ledger", label: "Ledger", match: (path: string) => path.startsWith("/ledger") },
  { href: "/status", label: "Status", match: (path: string) => path.startsWith("/status") },
] as const;

/**
 * The live-ops header: where am I (environment, chain), where can I go (four screens), is the feed
 * live, and what time it is at the venue. Floating glass chrome; the content scrolls underneath.
 */
export function SiteHeader({ signedIn, chainId }: { signedIn: boolean; chainId: string | null }) {
  const pathname = usePathname();
  return (
    <header className="glass-chrome sticky top-0 z-40">
      <div className="mx-auto flex h-(--header-h) w-full max-w-[1440px] items-center gap-5 px-5 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md text-[0.9375rem] font-semibold tracking-[-0.01em] text-ink outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <FacadeMark className="size-6" />
          <span>{site.projectName}</span>
        </Link>
        <div className="hidden items-center gap-1.5 md:flex">
          <EnvironmentChip />
          {chainId ? (
            <HeaderChip title={`Canaries and the ThreatLedger live on the Avalanche Fuji testnet, chain id ${chainId}`}>
              Fuji <span className="font-mono text-faint">{chainId}</span>
            </HeaderChip>
          ) : null}
        </div>
        <nav aria-label="Main" className="flex h-full items-stretch gap-1 md:ml-2">
          {consoleNavigation.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex items-center px-2.5 text-[0.8125rem] font-medium text-muted-foreground transition-colors duration-150 ease-apple outline-none hover:text-ink focus-visible:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
                  active && "text-ink after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-brand",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-4">
          {signedIn ? <StreamState /> : null}
          <OpsClock />
        </div>
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-line" />
      {/* scroll-edge effect: the material fades into the page instead of ending on a hard edge */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-full h-5 bg-gradient-to-b from-[rgba(7,9,18,0.5)] to-transparent"
      />
    </header>
  );
}

function HeaderChip({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <span
      title={title}
      className="inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[0.75rem] font-medium whitespace-nowrap text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)]"
    >
      {children}
    </span>
  );
}

const noSubscribe = () => () => {};

/** Production on the event hosts, Local anywhere else; decided in the browser, so nothing is assumed. */
function EnvironmentChip() {
  const host = useSyncExternalStore(
    noSubscribe,
    () => window.location.hostname,
    () => null,
  );
  if (host === null) return null;
  const production = host.endsWith(".shiwa.io");
  return (
    <HeaderChip title={`Console host ${host}`}>
      <span aria-hidden className={cn("size-1.5 rounded-full", production ? "bg-ink-2" : "bg-faint")} />
      {production ? "Production" : "Local"}
    </HeaderChip>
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
    <span className="flex items-center gap-2 text-[0.8125rem] font-medium" title="The Theater event stream (WebSocket)">
      <span aria-hidden className="live-dot" data-live={live ? "true" : "false"} />
      <span className={live ? "text-ink" : "text-warn"} aria-live="polite">
        {STREAM_LABEL[state.connection]}
      </span>
    </span>
  );
}

function subscribeSecond(callback: () => void) {
  const timer = setInterval(callback, 1_000);
  return () => clearInterval(timer);
}

/** Venue time and UTC, the two clocks an incident log is read against. Rendered only in the browser. */
function OpsClock() {
  const second = useSyncExternalStore(
    subscribeSecond,
    () => Math.floor(Date.now() / 1_000),
    () => null,
  );
  return (
    <span className="flex items-baseline gap-2 font-mono text-[0.8125rem] tabular-nums" aria-label="Clock">
      {second === null ? (
        <span className="text-faint">--:--:--</span>
      ) : (
        <>
          <time dateTime={new Date(second * 1_000).toISOString()} className="text-ink">
            {formatClock(second * 1_000)}
          </time>
          <span className="font-sans text-[0.6875rem] text-faint">Vienna</span>
          <span className="hidden text-muted-foreground lg:inline">{formatUtcClock(second * 1_000)}</span>
          <span className="hidden font-sans text-[0.6875rem] text-faint lg:inline">UTC</span>
        </>
      )}
    </span>
  );
}
