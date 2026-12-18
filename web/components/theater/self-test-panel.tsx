"use client";

import { ArrowUpRight, CircleCheck, CircleX } from "lucide-react";
import Link from "next/link";
import { useAttackerRun } from "@/hooks/use-attacker-run";
import { useNow } from "@/hooks/use-theater";
import type { RunState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatClock, formatCount, formatDuration, formatTokens, formatUsd } from "./format";
import { LaunchButton } from "./launch-button";
import type { SessionRow } from "./model";

const STATE_LABEL = { pending: "Queued", running: "Running", done: "Finished", failed: "Failed" } as const;

/**
 * The self-test: our own attacker (a Grok tool loop in a container, cursor/08) run against our own
 * target only, to show the perimeter at work. Launch, then the run's state from GET
 * /api/attacker/launch (polled while it runs) with the stream's run state as the fallback.
 */
export function SelfTestPanel({ run, targetHost, sessions }: { run: RunState; targetHost: string | null; sessions: readonly SessionRow[] }) {
  const attacker = useAttackerRun(run);
  const launch = attacker.launch;
  // The GET route is richer; the stream's run state stands in while the route is missing.
  const state = launch?.state ?? run?.state ?? null;
  const busy = state === "pending" || state === "running";
  const session = launch?.sessionTag ? (sessions.find((row) => row.tag === launch.sessionTag) ?? null) : null;
  const now = useNow(busy ? 1_000 : 60_000);
  const startedAt = launch?.startedAt ?? null;
  const endAt = launch?.finishedAt ?? (state === "running" ? now : null);

  return (
    <section aria-labelledby="self-test-title" className="glass flex flex-col gap-2 rounded-lg px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="self-test-title" className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">
            Self-test
          </h2>
          <p className="text-[0.75rem] leading-[1.125rem] text-muted-foreground">Our own attacker, run only against our own target.</p>
          {targetHost ? <p className="truncate font-mono text-[0.6875rem] leading-4 text-ink-2">{targetHost}</p> : null}
        </div>
        <LaunchButton run={run} busy={busy} onLaunched={attacker.refresh} />
      </div>

      <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 border-t border-line pt-2 text-[0.75rem]">
        <dt className="text-muted-foreground">Model</dt>
        <dd className="min-w-0 text-ink-2">Grok 4.7 (xAI) by default; pluggable to a local, downloadable model (offline-proven).</dd>
        <dt className="text-muted-foreground">Run</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <RunStateTag state={state} />
          {launch ? <span className="truncate font-mono text-[0.6875rem] text-faint">{launch.launchId}</span> : null}
          {launch ? (
            <span className="font-mono text-[0.6875rem] text-muted-foreground tabular-nums">
              queued {formatClock(launch.requestedAt)}
              {startedAt !== null && endAt !== null ? `, ${formatDuration((endAt - startedAt) / 1000)} elapsed` : ""}
            </span>
          ) : run ? (
            <span className="font-mono text-[0.6875rem] text-muted-foreground tabular-nums">queued {formatClock(run.requestedAt)}</span>
          ) : null}
        </dd>
        <dt className="text-muted-foreground">Session</dt>
        <dd className="min-w-0">
          {launch?.sessionTag ? (
            session ? (
              <Link
                href={`/sessions/${encodeURIComponent(session.id)}`}
                className="inline-flex items-center gap-0.5 font-mono text-ink underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {launch.sessionTag}
                <ArrowUpRight aria-hidden className="size-3" />
              </Link>
            ) : (
              <span className="font-mono text-ink">{launch.sessionTag}</span>
            )
          ) : (
            <span className="text-faint">{busy ? "Appears with its first request" : "None yet"}</span>
          )}
        </dd>
        <dt className="text-muted-foreground">Usage</dt>
        <dd className="min-w-0 text-ink-2 tabular-nums">
          {launch?.usage ? (
            <>
              {formatCount(launch.usage.steps)} steps, {formatTokens(launch.usage.inputTokens)} in / {formatTokens(launch.usage.outputTokens)} out tokens,{" "}
              {launch.usage.costUsd !== null ? formatUsd(launch.usage.costUsd) : <span className="text-faint">cost n/a</span>}
            </>
          ) : (
            <span className="text-faint">
              {attacker.available ? "n/a until the run reports its xAI usage" : "n/a, the run status route is not available yet"}
            </span>
          )}
        </dd>
      </dl>
    </section>
  );
}

function RunStateTag({ state }: { state: keyof typeof STATE_LABEL | null }) {
  if (state === null) return <span className="font-medium text-ink-2">Idle</span>;
  const active = state === "pending" || state === "running";
  return (
    <span className={cn("inline-flex items-center gap-1.5 font-medium", active ? "text-brand-ink" : "text-ink")}>
      {active ? (
        <span aria-hidden className={cn("size-1.5 rounded-full bg-brand", state === "running" && "animate-pulse")} />
      ) : state === "done" ? (
        <CircleCheck aria-hidden className="size-3.5 text-ink-2" />
      ) : (
        <CircleX aria-hidden className="size-3.5 text-ink-2" />
      )}
      {STATE_LABEL[state]}
    </span>
  );
}
