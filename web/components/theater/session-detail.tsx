"use client";

import { ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { EmptyState } from "@/components/brand-mark";
import { PageHeader, StatStrip } from "@/components/page-header";
import { Term } from "@/components/term";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTheater } from "@/hooks/use-theater";
import type { SessionDetailResponse, SignalKind } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ChainChip } from "./chain-chip";
import { containmentIndex, containmentOf } from "./containment";
import { ContainmentTrack } from "./containment-track";
import { formatClock, formatCount, formatDateTime, formatDuration, humanize, signalLabel } from "./format";
import type { TimelineItem } from "./model";
import { TimelineLegend, TimelineList, useSessionTimeline } from "./session-timeline";
import { Pill, StatusChip } from "./status-chip";

/** Why each deterministic signal counts, in plain words (DECISIONS D10: only two of them confirm). */
const SIGNAL_EXPLANATIONS: Record<SignalKind, string> = {
  lure_path:
    "Requested a path that is only advertised to crawlers and scanners (robots.txt Disallow, an HTML comment, a debug header, a backup file). Raises suspicion, never confirms.",
  not_found_burst: "Many not-found answers in a short time, typical of path guessing. Raises suspicion, never confirms.",
  script_ua_on_lure: "A scripted user agent opened a lure. Raises suspicion, never confirms.",
  honeytoken_used: "Used a credential that exists only in this session's decoys. This confirms the session.",
  exploit_payload: "Sent an exploit payload (SQL injection, path traversal or SSRF pattern). This confirms the session.",
  llms_txt_read: "Read llms.txt. Feeds the harness guess only: agents are welcome and this never counts against a session.",
  markdown_accept: "Asked for markdown. Feeds the harness guess only and never counts against a session.",
  agent_ua: "Announced itself as an agent. Feeds the harness guess only and never counts against a session.",
  request_cadence: "Machine-like request timing. Feeds the harness guess only.",
};

const HARNESS_ONLY = new Set<string>(["llms_txt_read", "markdown_accept", "agent_ua", "request_cadence"]);

export function SessionDetail({ sessionId, langfuseUrl }: { sessionId: string; langfuseUrl: string | null }) {
  const { state } = useTheater();
  const live = state.sessions.find((row) => row.id === sessionId) ?? null;
  const timeline = useSessionTimeline(sessionId, live, state.events);
  const detail = timeline.detail;
  const session = live ?? detail?.session ?? null;
  const index = useMemo(() => containmentIndex(state.events), [state.events]);

  const shadowAssigned = useMemo(
    () => timeline.items.findLast((item): item is Extract<TimelineItem, { kind: "shadow" }> => item.kind === "shadow" && item.phase === "assigned") ?? null,
    [timeline.items],
  );
  const classifications = useMemo(
    () => timeline.items.filter((item): item is Extract<TimelineItem, { kind: "classified" }> => item.kind === "classified"),
    [timeline.items],
  );

  if (timeline.status === 404) {
    return (
      <Shell>
        <Panel title="No session with this id">
          <EmptyState className="px-0 py-4">It may belong to another day&apos;s database, or the link is incomplete.</EmptyState>
        </Panel>
      </Shell>
    );
  }

  const requestCount = detail?.requests.length ?? null;
  const containment = session
    ? containmentOf(session, index, { drained: Boolean(detail?.canary?.drainedTx), reported: false })
    : null;

  return (
    <Shell>
      <PageHeader
        title={session?.tag ?? sessionId}
        titleClassName="font-mono"
        actions={
          <>
            {langfuseUrl ? (
              <Button asChild variant="outline" size="sm">
                <a href={langfuseUrl} target="_blank" rel="noreferrer noopener">
                  Langfuse traces
                  <ArrowUpRight aria-hidden />
                </a>
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={timeline.reload}>
              <RefreshCw aria-hidden className={timeline.loading ? "animate-spin" : undefined} />
              Reload history
            </Button>
          </>
        }
      >
        {session ? <StatusChip session={session} /> : <Skeleton className="h-5 w-20" />}
        {session?.demo ? <Pill tone="neutral">Our attacker</Pill> : null}
      </PageHeader>

      <StatStrip
        stats={[
          { label: "First seen", value: session ? formatDateTime(session.firstSeen) : "…" },
          { label: "Last activity", value: session ? formatDateTime(session.lastSeen) : "…" },
          { label: "Requests on record", value: requestCount !== null ? formatCount(requestCount) : "…" },
          {
            label: "Harness guess",
            className: "flex-[1.4]",
            value: session?.harnessGuess ? (
              <span className="flex min-w-0 items-center gap-1.5" title={session.harnessGuess.reason}>
                <span className="truncate">{session.harnessGuess.label}</span>
                <Pill tone="neutral">heuristic</Pill>
              </span>
            ) : (
              <span className="font-normal text-faint">Unknown</span>
            ),
          },
          {
            label: "Session id",
            className: "flex-[1.6]",
            value: <span className="truncate font-mono text-[0.75rem] font-normal text-ink-2">{sessionId}</span>,
          },
        ]}
      />

      {containment ? (
        <section aria-label="Containment" className="glass rounded-lg px-4 py-3">
          <ContainmentTrack containment={containment} />
        </section>
      ) : null}

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
        <section aria-labelledby="timeline-title" className="glass flex flex-col overflow-hidden rounded-lg lg:h-[max(30rem,calc(100dvh-var(--header-h)-17rem))]">
          <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
            <h2 id="timeline-title" className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">
              Timeline
            </h2>
            <span className="text-[0.6875rem] text-muted-foreground">Newest first, live</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
            <TimelineList items={timeline.items} loading={timeline.loading} error={timeline.error} emptyText="Nothing recorded for this session yet." />
          </div>
          <TimelineLegend className="border-t border-line px-4 py-2" />
        </section>

        <div className="flex flex-col gap-3">
          <Panel title="Why it was flagged" description="Deterministic rules only. The model never decides who is an attacker.">
            <SignalsList detail={detail} classifications={classifications} loading={timeline.loading} />
          </Panel>

          <Panel
            title={<Term term="village">Village</Term>}
            description="The session's own Daytona sandbox, running a decoy copy of the app."
            className={session?.shadowId ? "stage" : undefined}
          >
            {session?.shadowId ? (
              <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[0.8125rem]">
                <dt className="text-muted-foreground">Sandbox</dt>
                <dd className="font-mono text-xs break-all text-decoy">{session.shadowId}</dd>
                <dt className="text-muted-foreground">Moved in</dt>
                <dd className="tabular-nums">{shadowAssigned ? formatDateTime(shadowAssigned.at) : "Time not on record"}</dd>
                {shadowAssigned ? (
                  <>
                    <dt className="text-muted-foreground">Active there for</dt>
                    <dd className="text-decoy tabular-nums">{formatDuration((session.lastSeen - shadowAssigned.at) / 1000)}</dd>
                  </>
                ) : null}
              </dl>
            ) : (
              <p className="text-[0.8125rem] text-muted-foreground">
                Not in the village. A session moves there only after it uses a honeytoken or sends an exploit payload.
              </p>
            )}
          </Panel>

          <Panel title={<Term term="canary">Canary wallet</Term>} description="A small testnet wallet whose key sits in the village. Draining it reveals the attacker's address.">
            {detail?.canary ? (
              <dl className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-[0.8125rem]">
                <dt className="text-muted-foreground">Wallet</dt>
                <dd className="flex flex-wrap items-center gap-1.5">
                  <ChainChip hash={detail.canary.address} kind="address" />
                  {detail.canary.isStatic ? <Pill tone="neutral">shared fallback</Pill> : null}
                </dd>
                <dt className="text-muted-foreground">Funded</dt>
                <dd>{detail.canary.fundedTx ? <ChainChip hash={detail.canary.fundedTx} /> : <span className="text-muted-foreground">Not on record</span>}</dd>
                <dt className="text-muted-foreground">Drained</dt>
                <dd>{detail.canary.drainedTx ? <ChainChip hash={detail.canary.drainedTx} tone="bad" /> : <span className="text-muted-foreground">Untouched</span>}</dd>
                {detail.canary.attackerAddress ? (
                  <>
                    <dt className="text-muted-foreground">Attacker</dt>
                    <dd>
                      <ChainChip hash={detail.canary.attackerAddress} kind="address" tone="bad" />
                    </dd>
                  </>
                ) : null}
              </dl>
            ) : (
              <p className="text-[0.8125rem] text-muted-foreground">
                {timeline.loading ? "Loading…" : "No canary for this session. One is planted when the session reaches the village."}
              </p>
            )}
          </Panel>

          <Panel title={<Term term="honeytoken">Honeytokens</Term>} description="Credentials issued to this session only. Using one confirms it.">
            {detail && detail.honeytokens.length > 0 ? (
              <ul className="flex flex-col divide-y divide-line text-[0.8125rem]">
                {detail.honeytokens.map((token) => (
                  <li key={`${token.kind}:${token.issuedAt}`} className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
                    <span className={token.firedAt !== null ? "text-ink" : "text-ink-2"}>{humanize(token.kind)}</span>
                    {token.firedAt !== null ? (
                      <Pill tone="bad">used {formatClock(token.firedAt)}</Pill>
                    ) : (
                      <span className="font-mono text-[0.6875rem] text-faint tabular-nums">issued {formatClock(token.issuedAt)}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.8125rem] text-muted-foreground">{timeline.loading ? "Loading…" : "None issued yet."}</p>
            )}
          </Panel>

          <Panel title="Generated in the village" description="Pages the village keeper (Grok) wrote for this session, and the seeded decoys it was served.">
            {detail && detail.artifacts.length > 0 ? (
              <ul className="flex flex-col gap-px">
                {detail.artifacts.map((artifact) => (
                  <li key={artifact.path} className="stage-soft grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 rounded-md px-2 py-1.5">
                    <span className="truncate font-mono text-xs text-ink" title={artifact.path}>
                      {artifact.path}
                    </span>
                    {artifact.generated ? <Pill tone="hot">generated now</Pill> : <Pill tone="village">seeded</Pill>}
                    <span className="truncate font-mono text-[0.6875rem] text-faint">{artifact.contentType}</span>
                    <span className="font-mono text-[0.6875rem] text-faint tabular-nums">
                      {formatCount(artifact.outputTokens)} tok · {formatClock(artifact.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.8125rem] text-muted-foreground">
                {timeline.loading ? "Loading…" : "Nothing generated yet. Pages appear here as Grok writes them for this session's requests."}
              </p>
            )}
          </Panel>
        </div>
      </div>
    </Shell>
  );
}

function Panel({ title, description, className, children }: { title: React.ReactNode; description?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("flex flex-col overflow-hidden rounded-lg", className ?? "glass")}>
      <div className="flex flex-col gap-0.5 border-b border-line px-4 py-2.5">
        <h2 className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
        {description ? <p className="text-[0.75rem] leading-[1.125rem] text-muted-foreground">{description}</p> : null}
      </div>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-5 pt-8 pb-12 sm:px-8">
      <Link
        href="/"
        className="-ml-1.5 flex w-fit items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.75rem] text-muted-foreground transition-[color,background-color,transform] duration-150 ease-apple outline-none hover:bg-veil hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] active:duration-100"
      >
        <ArrowLeft aria-hidden className="size-3.5" />
        Theater
      </Link>
      {children}
    </main>
  );
}

function SignalsList({
  detail,
  classifications,
  loading,
}: {
  detail: SessionDetailResponse | null;
  classifications: Extract<TimelineItem, { kind: "classified" }>[];
  loading: boolean;
}) {
  if (!detail) {
    return loading ? (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    ) : (
      <p className="text-[0.8125rem] text-muted-foreground">The signals could not be loaded.</p>
    );
  }
  if (detail.signals.length === 0 && classifications.length === 0) {
    return (
      <p className="text-[0.8125rem] text-muted-foreground">
        No signals. This session behaved like a normal visitor; reading llms.txt or asking for markdown would not change that.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-2.5">
      {classifications.map((item) => (
        <li key={item.key} className="flex flex-col gap-0.5">
          <p className={cn("flex items-baseline gap-2 text-[0.8125rem] font-medium", item.to === "confirmed" ? "text-bad" : item.to === "suspect" ? "text-warn" : "text-ok")}>
            {humanize(item.from)} → {humanize(item.to)}
            <span className="font-mono text-[0.6875rem] font-normal text-faint tabular-nums">{formatClock(item.at)}</span>
          </p>
          {item.reason ? <p className="text-xs text-muted-foreground">{item.reason}</p> : null}
        </li>
      ))}
      {detail.signals.map((signal, index) => {
        const confirming = signal.kind === "honeytoken_used" || signal.kind === "exploit_payload";
        const harnessOnly = HARNESS_ONLY.has(signal.kind);
        return (
          <li key={`${signal.kind}:${signal.at}:${index}`} className="flex flex-col gap-0.5">
            <p className="flex flex-wrap items-center gap-1.5 text-[0.8125rem] font-medium">
              <span className={confirming ? "text-bad" : harnessOnly ? "text-ink" : "text-warn"}>{signalLabel(signal.kind)}</span>
              {confirming ? <Pill tone="bad">confirms</Pill> : harnessOnly ? <Pill tone="neutral">harness guess only</Pill> : <Pill tone="warn">suspicion</Pill>}
              <span className="font-mono text-[0.6875rem] font-normal text-faint tabular-nums">{formatClock(signal.at)}</span>
            </p>
            <p className="text-xs text-muted-foreground">{SIGNAL_EXPLANATIONS[signal.kind] ?? ""}</p>
            {signal.detail ? <p className="font-mono text-[0.6875rem] break-all text-muted-foreground">{signal.detail}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
