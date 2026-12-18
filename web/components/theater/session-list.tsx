"use client";

import { EmptyState } from "@/components/brand-mark";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useNow } from "@/hooks/use-theater";
import { cn } from "@/lib/utils";
import { containmentIndex, containmentOf, type ContainmentIndex } from "./containment";
import { ContainmentPips } from "./containment-track";
import { formatAgo, formatCount } from "./format";
import type { SessionRow } from "./model";
import { Pill, StatusChip } from "./status-chip";

export const SESSION_FILTERS = ["all", "flagged", "confirmed"] as const;
export type SessionFilter = (typeof SESSION_FILTERS)[number];

const EMPTY_INDEX = containmentIndex([]);

export const SESSION_FILTER_LABELS: Record<SessionFilter, string> = { all: "All", flagged: "Flagged", confirmed: "Confirmed" };

export function filterSessions(sessions: readonly SessionRow[], filter: SessionFilter): SessionRow[] {
  if (filter === "flagged") return sessions.filter((session) => session.classification !== "normal");
  if (filter === "confirmed") return sessions.filter((session) => session.classification === "confirmed");
  return sessions.slice();
}

/** Our own attacker's sessions (X-Potemkin-Demo: 1, the sessions API's `demo` flag). */
export const DEMO_FILTERS = ["all", "hide", "only"] as const;
export type DemoFilter = (typeof DEMO_FILTERS)[number];
export const DEMO_FILTER_LABELS: Record<DemoFilter, string> = { all: "Show our attacker", hide: "Hide our attacker", only: "Only our attacker" };

export function filterDemo(sessions: readonly SessionRow[], filter: DemoFilter): SessionRow[] {
  // A row without the flag (an older stream event) counts as not ours, so "hide" never drops a visitor.
  if (filter === "hide") return sessions.filter((session) => session.demo !== true);
  if (filter === "only") return sessions.filter((session) => session.demo === true);
  return sessions.slice();
}

/**
 * The live session list: newest activity first, one divided row per session, new rows cross in
 * (globals.css .enter-row; reduced motion keeps only the fade). Each row is a toggle button.
 */
export function SessionList({
  sessions,
  selectedId,
  onSelect,
  loading,
  index = EMPTY_INDEX,
  filtered = false,
}: {
  sessions: SessionRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  loading: boolean;
  /** The stream's canary and chain facts; without it only the session row's own stages show. */
  index?: ContainmentIndex;
  /** True when a filter hides sessions, for the empty state's wording. */
  filtered?: boolean;
}) {
  const now = useNow();

  if (sessions.length === 0) {
    if (filtered) return <EmptyState>No session matches this filter yet.</EmptyState>;
    return (
      <EmptyState title={loading ? "Waiting for the first session…" : "No sessions yet"}>
        Every visitor of the target app appears here the moment it sends a request: its status, a heuristic guess of the agent
        harness, its request count and its last activity.
      </EmptyState>
    );
  }

  return (
    <ul aria-label="Sessions" className="flex flex-col divide-y divide-line">
      {sessions.map((session) => {
        const selected = session.id === selectedId;
        return (
          <li key={session.id} className="enter-row px-1.5 py-1">
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(session.id)}
              className={cn(
                "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-md px-2.5 py-2 text-left transition-[background-color,box-shadow,transform] duration-150 ease-apple outline-none hover:bg-veil focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.99] active:duration-100",
                selected && "bg-brand-tint shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-brand-tint",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <StatusChip session={session} />
                <span className={cn("truncate font-mono text-[0.8125rem] font-medium", selected ? "text-brand-ink" : "text-ink")}>{session.tag}</span>
                {session.demo ? (
                  <Pill tone="neutral" title="Our own attacker (X-Potemkin-Demo), counted for statistics only">
                    Our attacker
                  </Pill>
                ) : null}
                {session.site ? (
                  <Pill tone="neutral" title={`Caught by a pasteable tag on site "${session.site}" (DECISIONS S23)`}>
                    {session.site}
                  </Pill>
                ) : null}
              </span>
              <span className="flex items-center justify-end gap-2 font-mono text-[0.6875rem] text-muted-foreground tabular-nums">
                {session.requestCount !== undefined ? (
                  <span>
                    <span aria-hidden>{formatCount(session.requestCount)} req</span>
                    <span className="sr-only">{`${formatCount(session.requestCount)} ${session.requestCount === 1 ? "request" : "requests"}`}</span>
                  </span>
                ) : null}
                <time dateTime={new Date(session.lastSeen).toISOString()} className="font-sans text-faint">
                  {formatAgo(session.lastSeen, now)}
                </time>
              </span>
              <HarnessGuess guess={session.harnessGuess} />
              <ContainmentPips containment={containmentOf(session, index)} className="justify-self-end" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function HarnessGuess({ guess }: { guess: SessionRow["harnessGuess"] }) {
  if (!guess) return <span className="truncate text-xs text-faint">Harness unknown</span>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex min-w-0 items-center gap-1.5 text-xs">
          <span className="truncate text-muted-foreground">{guess.label}</span>
          <Pill tone="neutral">heuristic</Pill>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs">
        A heuristic guess, never used to classify. {guess.reason}
      </TooltipContent>
    </Tooltip>
  );
}
