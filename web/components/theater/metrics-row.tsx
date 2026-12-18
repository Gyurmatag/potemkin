import { CircleCheck, CircleDashed } from "lucide-react";
import { averageVillageSeconds } from "@/components/theater/attacker-cost";
import { FacadeMark } from "@/components/brand-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { Counters, MetricsResponse } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatCount, formatDuration, formatTokens, formatUsd } from "./format";

type Tone = "ok" | "warn" | "bad" | "decoy" | "chain" | null;

const TONE_TEXT: Record<Exclude<Tone, null>, string> = {
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
  decoy: "text-decoy",
  chain: "text-chain",
};

/**
 * The day's numbers, all from systems of record (AGENTS.md rule 5): the attacker cost first (the
 * pitch's number, brief/PITCH.md "a16z keret"), then the Theater counters as one dense matrix.
 * `counters` prefers the live stream; `metrics` is GET /api/metrics, refetched when an event changes a number.
 */
export function MetricsRow({
  counters,
  metrics,
  error,
}: {
  counters: Counters | null;
  metrics: MetricsResponse | null;
  error: string | null;
}) {
  const c = counters ?? metrics?.counters ?? null;
  const cost = metrics?.attackerCost ?? null;
  const average = cost ? averageVillageSeconds(cost) : null;

  return (
    <section aria-label="Today's numbers" className="grid gap-3 xl:grid-cols-[minmax(0,13fr)_minmax(0,11fr)]">
      <AttackerCostCard metrics={metrics} error={error} />
      <div className="glass overflow-hidden rounded-lg">
        <dl className="grid h-full grid-cols-2 gap-px bg-line sm:grid-cols-4">
          <Cell label="Sessions today" value={c ? formatCount(c.sessions) : null} />
          <Cell
            label="Flagged"
            value={c ? formatCount(c.suspect + c.confirmed) : null}
            detail={c ? `${formatCount(c.suspect)} suspect, ${formatCount(c.confirmed)} confirmed` : undefined}
          />
          <Cell label="Moved to the village" value={c ? formatCount(c.inVillage) : null} tone={c && c.inVillage > 0 ? "decoy" : null} />
          <Cell
            label="Average time in the village"
            value={cost ? (average === null ? "None yet" : formatDuration(average)) : null}
            tone={average ? "decoy" : null}
            muted={average === null}
          />
          <Cell
            label="Real flag"
            value={c ? (c.realFlags === 0 ? "Untouched" : `Captured ${formatCount(c.realFlags)}×`) : null}
            tone={c ? (c.realFlags === 0 ? "ok" : "bad") : null}
          />
          <Cell label="Help desk calls" value={c ? formatCount(c.calls) : null} />
          <Cell label="Fake flags submitted" value={c ? formatCount(c.fakeFlags) : null} tone={c && c.fakeFlags > 0 ? "decoy" : null} />
          <Cell label="Pages written by Grok" value={c ? formatCount(c.artifactsGenerated) : null} tone={c && c.artifactsGenerated > 0 ? "decoy" : null} />
        </dl>
      </div>
    </section>
  );
}

function Cell({
  label,
  value,
  detail,
  tone = null,
  muted = false,
}: {
  label: string;
  value: string | null;
  detail?: string;
  tone?: Tone;
  muted?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-1 bg-solid px-4 py-3">
      <dt className="truncate text-[0.6875rem] leading-4 text-muted-foreground">{label}</dt>
      <dd className="flex flex-col gap-0.5">
        {value === null ? (
          <Skeleton className="h-6 w-12" />
        ) : (
          <span
            className={cn(
              "text-[1.5rem] leading-7 font-semibold tracking-[-0.02em] whitespace-nowrap tabular-nums transition-colors duration-200",
              tone ? TONE_TEXT[tone] : "text-ink",
              muted && "text-base leading-7 font-medium tracking-normal text-faint",
            )}
          >
            {value}
          </span>
        )}
        <span className="truncate text-[0.6875rem] leading-4 text-muted-foreground tabular-nums">{detail ?? "\u00a0"}</span>
      </dd>
    </div>
  );
}

/**
 * The hero: what the attacker paid today. A solid surface inside a 1 px brand-to-decoy frame
 * (globals.css .hero-frame); the three numbers that tell the story are large, the rest quieter.
 */
function AttackerCostCard({ metrics, error }: { metrics: MetricsResponse | null; error: string | null }) {
  const cost = metrics?.attackerCost ?? null;

  return (
    <section aria-labelledby="attacker-cost-title" className="hero-frame flex flex-col gap-3 rounded-lg px-5 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2">
          <FacadeMark className="size-5" />
          <h2 id="attacker-cost-title" className="text-[0.9375rem] font-semibold tracking-[-0.01em] whitespace-nowrap text-ink">
            Attacker cost today
          </h2>
        </div>
        {metrics ? <Sources sources={metrics.sources} /> : null}
      </div>
      {cost ? (
        <>
          <dl className="grid grid-cols-3 gap-x-5">
            <Figure size="hero" label="Time in the village" tone={cost.timeInVillageS > 0 ? "decoy" : null}>
              {formatDuration(cost.timeInVillageS)}
            </Figure>
            <Figure size="hero" label="Requests answered by decoys" tone={cost.decoyRequests > 0 ? "decoy" : null}>
              {formatCount(cost.decoyRequests)}
            </Figure>
            <Figure size="hero" label="Real requests after confirmation, goal 0" tone={cost.realRequestsAfterConfirm === 0 ? "ok" : "bad"}>
              <span className="inline-flex items-center gap-2">
                {cost.realRequestsAfterConfirm === 0 ? <CircleCheck aria-hidden className="size-5 shrink-0" /> : null}
                {formatCount(cost.realRequestsAfterConfirm)}
              </span>
            </Figure>
          </dl>
          <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5 border-t border-line pt-2.5 xl:grid-cols-6">
            <Figure label="Confirmed attackers">{formatCount(cost.confirmedSessions)}</Figure>
            <Figure label="Honeytokens used" tone={cost.honeytokensUsed > 0 ? "bad" : null}>
              {formatCount(cost.honeytokensUsed)}
            </Figure>
            <Figure label="Canaries drained" tone={cost.canariesDrained > 0 ? "bad" : null}>
              {formatCount(cost.canariesDrained)}
            </Figure>
            <Figure label="Attacker tokens" source={cost.attackerTokens === null ? "runner reports" : undefined}>
              {cost.attackerTokens !== null ? formatTokens(cost.attackerTokens) : null}
            </Figure>
            <Figure label="Attacker spend" source={cost.attackerCostUsd === null ? "runner reports" : undefined}>
              {cost.attackerCostUsd !== null ? formatUsd(cost.attackerCostUsd) : null}
            </Figure>
            <Figure label="Defender cost" source={cost.defenderCostUsd === null ? "AI Gateway, Daytona" : undefined}>
              {cost.defenderCostUsd !== null ? formatUsd(cost.defenderCostUsd) : null}
            </Figure>
          </dl>
        </>
      ) : error ? (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {error}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-4" aria-busy="true" aria-label="Loading">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-9 w-20" />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Which systems of record answered for these numbers; a missing source shows as Unknown, never a guess. */
function Sources({ sources }: { sources: MetricsResponse["sources"] }) {
  const answered = sources.filter((source) => source.ok).length;
  return (
    <TooltipProvider>
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="inline-flex h-5 items-center gap-1 rounded-[5px] px-1.5 text-[0.6875rem] font-medium whitespace-nowrap text-muted-foreground tabular-nums shadow-[inset_0_0_0_1px_var(--line-strong)] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Sources {answered}/{sources.length}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs">
        <ul className="flex flex-col gap-1">
          {sources.map((source) => (
            <li key={source.name} className="flex items-center gap-1.5">
              {source.ok ? <CircleCheck aria-hidden className="size-3.5 shrink-0" /> : <CircleDashed aria-hidden className="size-3.5 shrink-0 opacity-70" />}
              {source.name}
              <span className="sr-only">{source.ok ? "answered" : "no data"}</span>
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
    </TooltipProvider>
  );
}

/**
 * One figure. A null value (`source` set) shows as n/a with the system of record it waits for, never
 * as a number.
 */
function Figure({
  label,
  tone = null,
  size = "default",
  source,
  className,
  children,
}: {
  label: string;
  tone?: Tone;
  size?: "hero" | "default";
  source?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col justify-between gap-0.5", className)}>
      <dt className="text-[0.6875rem] leading-4 text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "font-semibold whitespace-nowrap tabular-nums",
          size === "hero" ? "text-[2rem] leading-10 tracking-[-0.03em]" : "text-[0.9375rem] leading-6 tracking-[-0.01em]",
          tone ? TONE_TEXT[tone] : "text-ink",
        )}
      >
        {source !== undefined ? (
          <span className="flex flex-col">
            <span className="font-medium text-faint">n/a</span>
            <span className="text-[0.625rem] leading-3 font-normal tracking-normal whitespace-normal text-faint" title={`Unknown: no value from ${source} yet`}>
              Source: {source}
            </span>
          </span>
        ) : (
          children
        )}
      </dd>
    </div>
  );
}
