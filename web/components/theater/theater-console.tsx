"use client";

import { ArrowUpRight, Radio } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useConsoleJson } from "@/hooks/use-console-json";
import { useTheater } from "@/hooks/use-theater";
import type { MetricsResponse, TheaterEvent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CallConversation, CallList } from "./call-panel";
import { ChainChip } from "./chain-chip";
import { chainLabel, humanize } from "./format";
import { LaunchButton } from "./launch-button";
import { MetricsRow } from "./metrics-row";
import { callThreads, followTarget, type ConnectionStatus, type SessionRow } from "./model";
import { SessionList } from "./session-list";
import { TimelineList, useSessionTimeline } from "./session-timeline";
import { Pill, StatusChip } from "./status-chip";

/** Parameters. */
const THEATER_TIMELINE_LIMIT = 300;
const METRICS_MIN_INTERVAL_MS = 4_000;

type Selection = { kind: "session" | "call"; id: string } | null;

/**
 * The Theater (`/`): the day's numbers on top, the live session list on the left, the selected
 * session's timeline on the right. Live from the Theater WebSocket; the reader APIs fill in history.
 * It follows the newest agent (followTarget) until the viewer picks a session.
 */
export function TheaterConsole() {
  const { state } = useTheater();
  const [picked, setPicked] = useState<Selection>(null);
  const metrics = useConsoleJson<MetricsResponse>("/api/metrics", state.metricsVersion, METRICS_MIN_INTERVAL_MS);
  const threads = useMemo(() => callThreads(state.events), [state.events]);

  const following = picked === null;
  const followed = useMemo(() => followTarget(state.sessions), [state.sessions]);
  const selection: Selection = picked ?? (followed ? { kind: "session", id: followed.id } : null);
  const selectedSession = selection?.kind === "session" ? (state.sessions.find((row) => row.id === selection.id) ?? null) : null;
  const selectedThread = selection?.kind === "call" ? (threads.find((thread) => thread.callId === selection.id) ?? null) : null;

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-5 py-8 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">Theater</h1>
            <ConnectionIndicator status={state.connection} />
          </div>
          <p className="text-sm text-muted-foreground">
            Sessions move to the village only after using a honeytoken or sending an exploit payload.
          </p>
        </div>
        <LaunchButton run={state.run} />
      </header>

      <Announcer events={state.events} sessions={state.sessions} since={state.snapshotAt} />

      <MetricsRow counters={state.counters} metrics={metrics.data} error={metrics.data ? null : metrics.error} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
        <Card className="gap-0 py-0 lg:h-[max(30rem,calc(100dvh-25rem))]">
          <div className="flex items-center justify-between gap-3 border-b border-line/70 px-5 py-3.5">
            <h2 className="text-base font-semibold tracking-tight">Sessions</h2>
            {following ? (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Radio aria-hidden className="size-3.5" />
                Following the newest agent
              </span>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>
                <Radio aria-hidden />
                Follow the newest agent
              </Button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <SessionList
              sessions={state.sessions}
              selectedId={selection?.kind === "session" ? selection.id : null}
              onSelect={(id) => setPicked({ kind: "session", id })}
              loading={state.connection !== "open"}
            />
            {threads.length > 0 ? (
              <div className="border-t border-line/70">
                <h2 className="px-5 pt-3.5 text-sm font-semibold tracking-tight">Help desk calls</h2>
                <CallList
                  threads={threads}
                  selectedId={selection?.kind === "call" ? selection.id : null}
                  onSelect={(id) => setPicked({ kind: "call", id })}
                />
              </div>
            ) : null}
          </div>
        </Card>

        <Card className="gap-0 py-0 lg:h-[max(30rem,calc(100dvh-25rem))]">
          {selectedThread ? (
            <>
              <div className="border-b border-line/70 px-5 py-3.5">
                <h2 className="text-base font-semibold tracking-tight">
                  Help desk call, {selectedThread.caller === "attacker_agent" ? "attacker agent" : "unknown caller"}
                </h2>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
                <CallConversation thread={selectedThread} />
              </div>
            </>
          ) : selection?.kind === "session" ? (
            <SessionPanel sessionId={selection.id} session={selectedSession} events={state.events} />
          ) : (
            <div className="flex flex-col gap-1.5 px-5 py-8 text-sm">
              <p className="font-medium">No session selected</p>
              <p className="text-muted-foreground">
                The newest session opens here with its timeline: requests with their paths, tripwires and why they fired, the
                move into a Daytona sandbox, pages Grok writes on the spot, and every on-chain event with its Snowtrace link.
              </p>
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}

function SessionPanel({ sessionId, session, events }: { sessionId: string; session: SessionRow | null; events: readonly TheaterEvent[] }) {
  const timeline = useSessionTimeline(sessionId, session, events);
  const shown = session ?? timeline.detail?.session ?? null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 px-5 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="truncate font-mono text-[0.9375rem] font-medium">{shown?.tag ?? sessionId}</h2>
          {shown ? <StatusChip session={shown} /> : null}
          {shown?.demo ? <Pill tone="neutral">Our attacker</Pill> : null}
          {shown?.harnessGuess ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground" title={shown.harnessGuess.reason}>
              {shown.harnessGuess.label}
              <Pill tone="neutral">heuristic</Pill>
            </span>
          ) : null}
          {shown?.shadowId ? (
            <Pill tone="decoy" title={`Daytona sandbox ${shown.shadowId}`} className="font-mono">
              {shown.shadowId.length > 14 ? `${shown.shadowId.slice(0, 12)}…` : shown.shadowId}
            </Pill>
          ) : null}
          {shown?.canaryAddress ? <ChainChip hash={shown.canaryAddress} kind="address" label="canary" /> : null}
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`/sessions/${encodeURIComponent(sessionId)}`}>
            Open session
            <ArrowUpRight aria-hidden />
          </Link>
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-2">
        <TimelineList
          items={timeline.items}
          loading={timeline.loading}
          error={timeline.error}
          limit={THEATER_TIMELINE_LIMIT}
          emptyText="Nothing recorded for this session yet. Its requests, signals and village events appear here as they happen."
        />
      </div>
    </>
  );
}

function ConnectionIndicator({ status }: { status: ConnectionStatus }) {
  const live = status === "open";
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs text-muted-foreground" aria-live="polite">
      <span aria-hidden className={cn("size-2 rounded-full transition-colors duration-200", live ? "bg-ok" : "bg-warn")} />
      {live ? "Live" : status === "reconnecting" ? "Reconnecting…" : status === "closed" ? "Offline" : "Connecting…"}
    </span>
  );
}

/**
 * Screen readers hear the turning points of the stream (classification, the move to the village,
 * canary and chain events, flags), not every request.
 */
function Announcer({ events, sessions, since }: { events: readonly TheaterEvent[]; sessions: SessionRow[]; since: number | null }) {
  const message = useMemo(() => {
    if (since === null) return null;
    const tagOf = (id: string) => sessions.find((row) => row.id === id)?.tag ?? "A session";
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index]!;
      // Only what happens while the page is open; the snapshot's history is not news.
      if (event.at <= since) break;
      switch (event.type) {
        case "classified":
          return `${tagOf(event.sessionId)} is now ${humanize(event.to).toLowerCase()}. ${event.reason}`;
        case "shadow":
          return event.phase === "assigned" ? `${tagOf(event.sessionId)} moved to the village, sandbox ${event.sandboxId}.` : null;
        case "canary":
          return event.phase === "drained" ? `${tagOf(event.sessionId)} drained its canary wallet.` : null;
        case "chain":
          return `${chainLabel(event.kind)}.`;
        case "flag":
          return `${tagOf(event.sessionId)} submitted a ${event.real ? "real" : "fake"} flag.`;
        default:
          break;
      }
    }
    return null;
  }, [events, sessions, since]);
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {message ?? ""}
    </p>
  );
}

