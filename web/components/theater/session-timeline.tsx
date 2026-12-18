"use client";

import { useMemo } from "react";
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
        <div className="flex flex-col gap-3 py-2" aria-busy="true" aria-label="Loading the timeline">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center gap-3">
              <Skeleton className="size-7 rounded-full" />
              <Skeleton className="h-4 flex-1" />
            </div>
          ))}
        </div>
      );
    }
    return <p className="py-6 text-sm text-muted-foreground">{error ?? emptyText}</p>;
  }

  return (
    <>
      {error ? (
        <p aria-live="polite" className="pb-2 text-xs text-muted-foreground">
          History could not be loaded ({error}); showing the live events only.
        </p>
      ) : null}
      <ol aria-label="Timeline, newest first" className="flex flex-col divide-y divide-line/60">
        {newestFirst.map((item) => (
          <li key={item.key} className="animate-in fade-in-0 slide-in-from-top-1 duration-200 ease-out">
            <TimelineRow item={item} />
          </li>
        ))}
      </ol>
      {limit && items.length > limit ? (
        <p className="pt-3 text-xs text-muted-foreground">
          Showing the latest {limit} of {items.length} events. Open the session for the full timeline.
        </p>
      ) : null}
    </>
  );
}
