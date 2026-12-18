"use client";

import { EmptyState } from "@/components/brand-mark";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useNow } from "@/hooks/use-theater";
import { cn } from "@/lib/utils";
import { formatAgo, formatCount } from "./format";
import type { SessionRow } from "./model";
import { Pill, StatusChip } from "./status-chip";

/**
 * The live session list: newest activity first, new sessions slide in (tw-animate-css, 200 ms;
 * prefers-reduced-motion turns it off in globals.css). Each row is a toggle button for keyboard use.
 */
export function SessionList({
  sessions,
  selectedId,
  onSelect,
  loading,
}: {
  sessions: SessionRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  loading: boolean;
}) {
  const now = useNow();

  if (sessions.length === 0) {
    return (
      <EmptyState title={loading ? "Waiting for the first session…" : "No sessions yet"}>
        Every visitor of the target app appears here the moment it sends a request: its status, a heuristic guess of the agent
        harness, its request count and its last activity.
      </EmptyState>
    );
  }

  return (
    <ul aria-label="Sessions" className="flex flex-col gap-1 p-2">
      {sessions.map((session) => {
        const selected = session.id === selectedId;
        return (
          <li key={session.id} className="enter-row">
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(session.id)}
              className={cn(
                "flex w-full flex-col gap-1.5 rounded-xl px-3 py-2.5 text-left transition-[background-color,box-shadow,transform] duration-150 ease-apple outline-none hover:bg-veil focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.985] active:duration-100",
                selected && "bg-brand-tint shadow-[inset_0_0_0_1px_rgba(110,123,255,0.35)] hover:bg-brand-tint",
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span className={cn("truncate font-mono text-[0.8125rem] font-medium", selected ? "text-brand-ink" : "text-ink")}>
                    {session.tag}
                  </span>
                  {session.demo ? (
                    <Pill tone="neutral" title="Our own attacker (X-Potemkin-Demo), counted for statistics only">
                      Our attacker
                    </Pill>
                  ) : null}
                </span>
                <StatusChip session={session} />
              </span>
              <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <HarnessGuess guess={session.harnessGuess} />
                <span className="shrink-0 tabular-nums">
                  {session.requestCount !== undefined
                    ? `${formatCount(session.requestCount)} ${session.requestCount === 1 ? "request" : "requests"}, `
                    : ""}
                  <time dateTime={new Date(session.lastSeen).toISOString()}>{formatAgo(session.lastSeen, now)}</time>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function HarnessGuess({ guess }: { guess: SessionRow["harnessGuess"] }) {
  if (!guess) return <span className="truncate">Harness unknown</span>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-ink-2">{guess.label}</span>
          <Pill tone="neutral">heuristic</Pill>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs">
        A heuristic guess, never used to classify. {guess.reason}
      </TooltipContent>
    </Tooltip>
  );
}
