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
import { EmptyState } from "@/components/brand-mark";
import { Term } from "@/components/term";
import { CallConversation, CallList } from "./call-panel";
import { ChainChip } from "./chain-chip";
import { containmentIndex, containmentOf, type ContainmentIndex } from "./containment";
import { ContainmentKey, ContainmentTrack } from "./containment-track";
import { chainLabel, humanize } from "./format";
import { MetricsRow } from "./metrics-row";
import { callThreads, followTarget, type SessionRow } from "./model";
import { PerimeterStrip } from "./perimeter-strip";
import { SelfTestPanel } from "./self-test-panel";
import {
  DEMO_FILTER_LABELS,
  DEMO_FILTERS,
  filterDemo,
  filterSessions,
  SESSION_FILTER_LABELS,
  SESSION_FILTERS,
  SessionList,
  type DemoFilter,
  type SessionFilter,
} from "./session-list";
import { TimelineLegend, TimelineList, useSessionTimeline } from "./session-timeline";
import { Pill, StatusChip } from "./status-chip";

/** Parameters. */
const THEATER_TIMELINE_LIMIT = 300;
const METRICS_MIN_INTERVAL_MS = 4_000;

type Selection = { kind: "session" | "call"; id: string } | null;

/**
 * The Theater (`/`): the perimeter's posture and the day's numbers on top, the live session list on
 * the left, the selected session's log on the right. Live from the Theater WebSocket; the reader APIs
 * fill in history. It follows the newest agent (followTarget) until the viewer picks a session.
 */
export function TheaterConsole({ targetHost = null }: { targetHost?: string | null }) {
  const { state } = useTheater();
  const [picked, setPicked] = useState<Selection>(null);
  const [filter, setFilter] = useState<SessionFilter>("all");
  const [demoFilter, setDemoFilter] = useState<DemoFilter>("all");
  const metrics = useConsoleJson<MetricsResponse>("/api/metrics", state.metricsVersion, METRICS_MIN_INTERVAL_MS);
  const threads = useMemo(() => callThreads(state.events), [state.events]);
  const index = useMemo(() => containmentIndex(state.events), [state.events]);
  const demoScoped = useMemo(() => filterDemo(state.sessions, demoFilter), [state.sessions, demoFilter]);
  const shown = useMemo(() => filterSessions(demoScoped, filter), [demoScoped, filter]);
  const counts = useMemo(
    () => Object.fromEntries(SESSION_FILTERS.map((key) => [key, filterSessions(demoScoped, key).length])) as Record<SessionFilter, number>,
    [demoScoped],
  );

  const following = picked === null;
  const followed = useMemo(() => followTarget(state.sessions), [state.sessions]);
  const selection: Selection = picked ?? (followed ? { kind: "session", id: followed.id } : null);
  const selectedSession = selection?.kind === "session" ? (state.sessions.find((row) => row.id === selection.id) ?? null) : null;
  const selectedThread = selection?.kind === "call" ? (threads.find((thread) => thread.callId === selection.id) ?? null) : null;

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 px-5 pt-4 pb-6 sm:px-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-ink">Theater</h1>
        <p className="text-[0.8125rem] leading-5 text-muted-foreground">
          Everyone, people and AI agents alike, gets the real app. A session that uses a <Term term="honeytoken">honeytoken</Term> or sends an exploit
          payload is moved into its own <Term term="village">village</Term>, a decoy copy, and everything it does there shows up here.
        </p>
      </div>
      <PerimeterStrip counters={state.counters ?? metrics.data?.counters ?? null} run={state.run} targetHost={targetHost} />

      <Announcer events={state.events} sessions={state.sessions} since={state.snapshotAt} />

      <MetricsRow counters={state.counters} metrics={metrics.data} error={metrics.data ? null : metrics.error} />

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 lg:h-[max(30rem,calc(100dvh-var(--header-h)-23.5rem))]">
        <SelfTestPanel run={state.run} targetHost={targetHost} sessions={state.sessions} />
        <Card className="min-h-0 flex-1 gap-0 rounded-lg py-0">
          <PanelHeader>
            <div className="flex items-center gap-2">
              <h2 className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">Sessions</h2>
              <span className="font-mono text-[0.6875rem] text-faint tabular-nums">{state.sessions.length}</span>
            </div>
            {following ? (
              <span className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
                <Radio aria-hidden className="size-3.5 text-brand" />
                Following the newest agent
              </span>
            ) : (
              <Button variant="ghost" size="xs" onClick={() => setPicked(null)}>
                <Radio aria-hidden />
                Follow the newest agent
              </Button>
            )}
          </PanelHeader>
          <fieldset className="m-0 flex min-w-0 gap-1 border-0 border-b border-solid border-line px-3 py-2">
            <legend className="sr-only">Filter sessions</legend>
            {SESSION_FILTERS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[0.75rem] font-medium text-muted-foreground transition-colors duration-150 ease-apple outline-none hover:bg-veil hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50",
                  filter === key && "bg-veil-2 text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-veil-2",
                )}
              >
                {SESSION_FILTER_LABELS[key]}
                <span className="font-mono text-[0.6875rem] text-faint tabular-nums">{counts[key]}</span>
              </button>
            ))}
            <label className="ml-auto flex items-center">
              <span className="sr-only">Our attacker's sessions (X-Potemkin-Demo)</span>
              <select
                value={demoFilter}
                onChange={(event) => setDemoFilter(event.target.value as DemoFilter)}
                className="h-6 rounded-md border-0 bg-transparent px-1.5 text-[0.75rem] font-medium text-muted-foreground shadow-[inset_0_0_0_1px_var(--line-strong)] outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 [&>option]:bg-solid [&>option]:text-ink"
              >
                {DEMO_FILTERS.map((key) => (
                  <option key={key} value={key}>
                    {DEMO_FILTER_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <SessionList
              sessions={shown}
              selectedId={selection?.kind === "session" ? selection.id : null}
              onSelect={(id) => setPicked({ kind: "session", id })}
              loading={state.connection !== "open"}
              index={index}
              filtered={(filter !== "all" || demoFilter !== "all") && state.sessions.length > 0}
            />
            {threads.length > 0 ? (
              <div className="border-t border-line">
                <h2 className="px-4 pt-3 text-[0.8125rem] font-semibold tracking-[-0.01em] text-ink">Help desk calls</h2>
                <CallList
                  threads={threads}
                  selectedId={selection?.kind === "call" ? selection.id : null}
                  onSelect={(id) => setPicked({ kind: "call", id })}
                />
              </div>
            ) : null}
          </div>
          <ContainmentKey className="border-t border-line px-4 py-2" />
        </Card>
        </div>

        <Card className="gap-0 rounded-lg py-0 lg:h-[max(30rem,calc(100dvh-var(--header-h)-23.5rem))]">
          {selectedThread ? (
            <>
              <PanelHeader>
                <h2 className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">
                  Help desk call, {selectedThread.caller === "attacker_agent" ? "attacker agent" : "unknown caller"}
                </h2>
              </PanelHeader>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
                <CallConversation thread={selectedThread} />
              </div>
            </>
          ) : selection?.kind === "session" ? (
            <SessionPanel sessionId={selection.id} session={selectedSession} events={state.events} index={index} />
          ) : (
            <EmptyState title="No session selected" className="py-10">
              The newest session opens here with its timeline: requests with their paths, tripwires and why they fired, the move
              into a Daytona sandbox, pages Grok writes on the spot, and every on-chain event with its Snowtrace link.
            </EmptyState>
          )}
        </Card>
      </div>
    </main>
  );
}

function PanelHeader({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-2", className)}>{children}</div>;
}

function SessionPanel({
  sessionId,
  session,
  events,
  index,
}: {
  sessionId: string;
  session: SessionRow | null;
  events: readonly TheaterEvent[];
  index: ContainmentIndex;
}) {
  const timeline = useSessionTimeline(sessionId, session, events);
  const shown = session ?? timeline.detail?.session ?? null;
  const containment = shown
    ? containmentOf(shown, index, { drained: Boolean(timeline.detail?.canary?.drainedTx) })
    : null;

  return (
    <>
      <div className="flex flex-col gap-2.5 border-b border-line px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="truncate font-mono text-[0.9375rem] font-semibold text-ink">{shown?.tag ?? sessionId}</h2>
            {shown ? <StatusChip session={shown} /> : null}
            {shown?.demo ? <Pill tone="neutral">Our attacker</Pill> : null}
            {shown?.harnessGuess ? (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground" title={shown.harnessGuess.reason}>
                {shown.harnessGuess.label}
                <Pill tone="neutral">heuristic</Pill>
              </span>
            ) : null}
            {shown?.shadowId ? (
              <Pill tone="village" title={`Daytona sandbox ${shown.shadowId}`} className="font-mono">
                {shown.shadowId.length > 14 ? `${shown.shadowId.slice(0, 12)}…` : shown.shadowId}
              </Pill>
            ) : null}
            {shown?.canaryAddress ? <ChainChip hash={shown.canaryAddress} kind="address" label="canary" /> : null}
          </div>
          <Button asChild variant="outline" size="xs">
            <Link href={`/sessions/${encodeURIComponent(sessionId)}`}>
              Open session
              <ArrowUpRight aria-hidden />
            </Link>
          </Button>
        </div>
        {containment ? <ContainmentTrack containment={containment} className="max-w-2xl" /> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
        <TimelineList
          items={timeline.items}
          loading={timeline.loading}
          error={timeline.error}
          limit={THEATER_TIMELINE_LIMIT}
          emptyText="Nothing recorded for this session yet. Its requests, signals and village events appear here as they happen."
        />
      </div>
      <TimelineLegend className="border-t border-line px-4 py-2" />
    </>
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
