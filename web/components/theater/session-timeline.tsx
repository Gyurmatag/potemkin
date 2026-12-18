"use client";

import { useMemo } from "react";
import { EmptyState } from "@/components/brand-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { useConsoleJson } from "@/hooks/use-console-json";
import type { FindingsListResponse } from "@/lib/findings/types";
import type { SessionDetailResponse, TheaterEvent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { chainMatcher, findingItems, liveItems, mergeTimeline, recordItems, type SessionRow, type TimelineItem } from "./model";
import { TimelineRow } from "./timeline-row";

/**
 * A session's timeline: its D1 history (GET /api/sessions/[id], read once per selection) merged with
 * the live stream, newest first. `limit` keeps the Theater light; the session page shows everything.
 */
export function useSessionTimeline(sessionId: string | null, session: SessionRow | null, events: readonly TheaterEvent[]) {
  const detail = useConsoleJson<SessionDetailResponse>(sessionId ? `/api/sessions/${encodeURIComponent(sessionId)}` : null);
  const current = detail.data && sessionId && detail.data.session.id === sessionId ? detail.data : null;
  // Only a confirmed session has a finding; the list reloads when the stream reports a finding step.
  const findingVersion = useMemo(() => events.filter((event) => event.type === "finding").length, [events]);
  const confirmed = (session ?? current?.session)?.classification === "confirmed";
  const findings = useConsoleJson<FindingsListResponse>(sessionId && confirmed ? "/api/findings" : null, findingVersion, 2_000);

  const items = useMemo<TimelineItem[]>(() => {
    if (!sessionId) return [];
    const known = session ?? current?.session ?? null;
    const match = chainMatcher({ tag: known?.tag ?? "", canaryAddress: known?.canaryAddress ?? null }, events, sessionId);
    const record = [...(current ? recordItems(current) : []), ...findingItems(findings.data?.findings ?? [], sessionId)];
    return mergeTimeline(record, liveItems(events, sessionId, match));
  }, [sessionId, session, current, events, findings.data]);

  return { items, detail: current, error: detail.error, loading: detail.loading && !current, status: detail.status, reload: detail.reload };
}

export function TimelineList({
  items,
  loading,
  error,
  limit,
  emptyText,
}: {
  items: TimelineItem[];
  loading: boolean;
  error: string | null;
  limit?: number;
  emptyText: string;
}) {
  const newestFirst = useMemo(() => {
    const reversed = items.toReversed();
    return limit ? reversed.slice(0, limit) : reversed;
  }, [items, limit]);

  if (newestFirst.length === 0) {
    if (loading) {
      return (
        <div className="flex flex-col gap-4 px-2 py-2.5" aria-busy="true" aria-label="Loading the timeline">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center gap-3">
              <Skeleton className="size-2 rounded-full" />
              <Skeleton className="h-4 flex-1" />
            </div>
          ))}
        </div>
      );
    }
    return <EmptyState className="px-2">{error ?? emptyText}</EmptyState>;
  }

  return (
    <>
      {error ? (
        <p aria-live="polite" className="px-2 pb-2 text-xs text-muted-foreground">
          History could not be loaded ({error}); showing the live events only.
        </p>
      ) : null}
      {/* each row draws its own piece of the rail, so the rail stays continuous through dashed village rows */}
      <ol aria-label="Timeline, newest first" className="flex flex-col gap-px overflow-hidden">
        {newestFirst.map((item) => (
          <li key={item.key} className="enter-row">
            <TimelineRow item={item} />
          </li>
        ))}
      </ol>
      {limit && items.length > limit ? (
        <p className="px-2 pt-3 text-xs text-muted-foreground">
          Showing the latest {limit} of {items.length} events. Open the session for the full timeline.
        </p>
      ) : null}
    </>
  );
}

/** The key to the log, in the words of the house language: solid is real, dashed is a front. */
export function TimelineLegend({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.6875rem] text-muted-foreground", className)}>
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="real-line h-2.5 w-4 rounded-[3px]" />
        Real system
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="front h-2.5 w-4 rounded-[3px] bg-decoy-tint" />
        Village (decoy)
      </span>
      <span aria-hidden className="h-3 w-px bg-line" />
      <LegendDot className="bg-warn">Suspect</LegendDot>
      <LegendDot className="bg-bad">Confirmed or canary drained</LegendDot>
      <LegendDot className="bg-decoy-hot">Generated now</LegendDot>
      <LegendDot className="bg-chain">On chain</LegendDot>
    </div>
  );
}

function LegendDot({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={cn("size-2 rounded-full", className)} />
      {children}
    </span>
  );
}
