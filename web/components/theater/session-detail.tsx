"use client";

import { ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { EmptyState } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useTheater } from "@/hooks/use-theater";
import type { SessionDetailResponse, SignalKind } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ChainChip } from "./chain-chip";
import { formatClock, formatCount, formatDateTime, formatDuration, humanize, signalLabel } from "./format";
import type { TimelineItem } from "./model";
import { TimelineList, useSessionTimeline } from "./session-timeline";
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

export function SessionDetail({ sessionId, langfuseUrl }: { sessionId: string; langfuseUrl: string | null }) {
  const { state } = useTheater();
  const live = state.sessions.find((row) => row.id === sessionId) ?? null;
  const timeline = useSessionTimeline(sessionId, live, state.events);
  const detail = timeline.detail;
  const session = live ?? detail?.session ?? null;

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
        <Card className="py-0">
          <EmptyState title="No session with this id">It may belong to another day's database, or the link is incomplete.</EmptyState>
        </Card>
      </Shell>
    );
  }

  const requestCount = detail?.requests.length ?? null;

  return (
    <Shell>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h1 className="truncate font-mono text-[1.75rem] leading-9 font-semibold tracking-[-0.02em] text-ink">{session?.tag ?? sessionId}</h1>
            {session ? <StatusChip session={session} /> : <Skeleton className="h-6 w-24 rounded-full" />}
            {session?.demo ? <Pill tone="neutral">Our attacker</Pill> : null}
          </div>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
            {session ? (
              <>
                <span>First seen {formatDateTime(session.firstSeen)}</span>
                <span>Last activity {formatDateTime(session.lastSeen)}</span>
              </>
            ) : null}
            {requestCount !== null ? <span>{formatCount(requestCount)} requests on record</span> : null}
            {session?.harnessGuess ? (
              <span className="flex items-center gap-1.5">
                {session.harnessGuess.label}
                <Pill tone="neutral">heuristic</Pill>
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex items-center gap-2">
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
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Why it was flagged</CardTitle>
            <CardDescription>Deterministic rules only. The model never decides who is an attacker.</CardDescription>
          </CardHeader>
          <CardContent>
            <SignalsList detail={detail} classifications={classifications} loading={timeline.loading} />
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4">
          <Card className={cn(session?.shadowId && "border-dashed border-[rgba(199,125,255,0.6)]")}>
            <CardHeader>
              <CardTitle className="text-base">Village</CardTitle>
              <CardDescription>The session's own Daytona sandbox, running a decoy copy of the app.</CardDescription>
            </CardHeader>
            <CardContent>
              {session?.shadowId ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                  <dt className="text-muted-foreground">Sandbox</dt>
                  <dd className="font-mono text-xs break-all text-decoy">{session.shadowId}</dd>
                  <dt className="text-muted-foreground">Moved in</dt>
                  <dd className="tabular-nums">{shadowAssigned ? formatDateTime(shadowAssigned.at) : "Time not on record"}</dd>
                  {shadowAssigned ? (
                    <>
                      <dt className="text-muted-foreground">Active there for</dt>
                      <dd className="tabular-nums text-decoy">
                        {formatDuration((session.lastSeen - shadowAssigned.at) / 1000)}
                      </dd>
                    </>
                  ) : null}
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Not in the village. A session moves there only after it uses a honeytoken or sends an exploit payload.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Canary wallet</CardTitle>
              <CardDescription>A small testnet wallet whose key sits in the village. Draining it reveals the attacker's address.</CardDescription>
            </CardHeader>
            <CardContent>
              {detail?.canary ? (
                <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
                  <dt className="text-muted-foreground">Wallet</dt>
                  <dd className="flex flex-wrap items-center gap-1.5">
                    <ChainChip hash={detail.canary.address} kind="address" />
                    {detail.canary.isStatic ? <Pill tone="neutral">shared fallback</Pill> : null}
                  </dd>
                  <dt className="text-muted-foreground">Funded</dt>
                  <dd>{detail.canary.fundedTx ? <ChainChip hash={detail.canary.fundedTx} /> : <span className="text-muted-foreground">Not on record</span>}</dd>
                  <dt className="text-muted-foreground">Drained</dt>
                  <dd>
                    {detail.canary.drainedTx ? <ChainChip hash={detail.canary.drainedTx} tone="bad" /> : <span className="text-muted-foreground">Untouched</span>}
                  </dd>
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
                <p className="text-sm text-muted-foreground">
                  {timeline.loading ? "Loading…" : "No canary for this session. One is planted when the session reaches the village."}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Generated in the village</CardTitle>
            <CardDescription>Pages the village keeper (Grok) wrote for this session, and the seeded decoys it was served.</CardDescription>
          </CardHeader>
          <CardContent>
            {detail && detail.artifacts.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Path</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Output tokens</TableHead>
                    <TableHead className="text-right">Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detail.artifacts.map((artifact) => (
                    <TableRow key={artifact.path}>
                      <TableCell className="max-w-[22rem]">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs break-all">{artifact.path}</span>
                          {artifact.generated ? <Pill tone="hot">generated now</Pill> : <Pill tone="neutral">seeded</Pill>}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{artifact.contentType}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCount(artifact.outputTokens)}</TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">{formatClock(artifact.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">
                {timeline.loading ? "Loading…" : "Nothing generated yet. Pages appear here as Grok writes them for this session's requests."}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Honeytokens</CardTitle>
            <CardDescription>Credentials issued to this session only. Using one confirms it.</CardDescription>
          </CardHeader>
          <CardContent>
            {detail && detail.honeytokens.length > 0 ? (
              <ul className="flex flex-col divide-y divide-line text-sm">
                {detail.honeytokens.map((token) => (
                  <li key={`${token.kind}:${token.issuedAt}`} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span>{humanize(token.kind)}</span>
                    {token.firedAt !== null ? (
                      <Pill tone="bad">used {formatClock(token.firedAt)}</Pill>
                    ) : (
                      <span className="text-xs text-muted-foreground tabular-nums">issued {formatClock(token.issuedAt)}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{timeline.loading ? "Loading…" : "None issued yet."}</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Timeline</CardTitle>
          <CardDescription>Everything on record for this session, newest first. New events arrive live.</CardDescription>
        </CardHeader>
        <CardContent>
          <TimelineList
            items={timeline.items}
            loading={timeline.loading}
            error={timeline.error}
            emptyText="Nothing recorded for this session yet."
          />
        </CardContent>
      </Card>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-5 pt-6 pb-10 sm:px-8">
      <Link
        href="/"
        className="-ml-2 flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-sm text-muted-foreground transition-[color,background-color,transform] duration-150 ease-apple outline-none hover:bg-veil hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] active:duration-100"
      >
        <ArrowLeft aria-hidden className="size-4" />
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
      <p className="text-sm text-muted-foreground">The signals could not be loaded.</p>
    );
  }
  if (detail.signals.length === 0 && classifications.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No signals. This session behaved like a normal visitor; reading llms.txt or asking for markdown would not change that.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {classifications.map((item) => (
        <li key={item.key} className="flex flex-col gap-0.5">
          <p className={cn("text-sm font-medium", item.to === "confirmed" ? "text-bad" : item.to === "suspect" ? "text-warn" : "text-ok")}>
            {humanize(item.from)} → {humanize(item.to)} <span className="font-mono text-xs font-normal text-muted-foreground">{formatClock(item.at)}</span>
          </p>
          {item.reason ? <p className="text-sm text-muted-foreground">{item.reason}</p> : null}
        </li>
      ))}
      {detail.signals.map((signal, index) => {
        const confirming = signal.kind === "honeytoken_used" || signal.kind === "exploit_payload";
        const harnessOnly = ["llms_txt_read", "markdown_accept", "agent_ua", "request_cadence"].includes(signal.kind);
        return (
          <li key={`${signal.kind}:${signal.at}:${index}`} className="flex flex-col gap-0.5">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <span className={confirming ? "text-bad" : harnessOnly ? "text-ink" : "text-warn"}>{signalLabel(signal.kind)}</span>
              {confirming ? <Pill tone="bad">confirms</Pill> : harnessOnly ? <Pill tone="neutral">harness guess only</Pill> : <Pill tone="warn">suspicion</Pill>}
              <span className="font-mono text-xs font-normal text-muted-foreground">{formatClock(signal.at)}</span>
            </p>
            <p className="text-sm text-muted-foreground">{SIGNAL_EXPLANATIONS[signal.kind] ?? ""}</p>
            {signal.detail ? <p className="font-mono text-xs break-all text-muted-foreground">{signal.detail}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
