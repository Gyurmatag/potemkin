"use client";

import { useMemo } from "react";
import { EmptyState } from "@/components/brand-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { useConsoleJson } from "@/hooks/use-console-json";
import type { SessionDetailResponse, TheaterEvent } from "@/lib/types";
import { chainMatcher, liveItems, mergeTimeline, recordItems, type SessionRow, type TimelineItem } from "./model";
import { TimelineRow } from "./timeline-row";

/**
 * A session's timeline: its D1 history (GET /api/sessions/[id], read once per selection) merged with
 * the live stream, newest first. `limit` keeps the Theater light; the session page shows everything.
 */
export function useSessionTimeline(sessionId: string | null, session: SessionRow | null, events: readonly TheaterEvent[]) {
  const detail = useConsoleJson<SessionDetailResponse>(sessionId ? `/api/sessions/${encodeURIComponent(sessionId)}` : null);
  const current = detail.data && sessionId && detail.data.session.id === sessionId ? detail.data : null;

  const items = useMemo<TimelineItem[]>(() => {
    if (!sessionId) return [];
    const known = session ?? current?.session ?? null;
    const match = chainMatcher({ tag: known?.tag ?? "", canaryAddress: known?.canaryAddress ?? null }, events, sessionId);
    return mergeTimeline(current ? recordItems(current) : [], liveItems(events, sessionId, match));
  }, [sessionId, session, current, events]);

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
      {/* the rail: 1 px, through the centre of every row's node (Row: px-2 + a 1rem node column) */}
      <ol
        aria-label="Timeline, newest first"
        className="relative flex flex-col gap-0.5 before:absolute before:inset-y-3 before:left-[15.5px] before:w-px before:bg-[linear-gradient(to_bottom,var(--line-strong),var(--line)_70%,transparent)]"
      >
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
