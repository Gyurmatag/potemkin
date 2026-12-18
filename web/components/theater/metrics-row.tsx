import { CircleCheck, CircleDashed } from "lucide-react";
import { averageVillageSeconds } from "@/components/theater/attacker-cost";
import { FacadeMark } from "@/components/brand-mark";
import { Term } from "@/components/term";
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
 * pitch's number, brief/PITCH.md "a16z keret"), then the counters split the way the product is: the
 * real app on a solid panel, the village on the stage set (dashed and hatched).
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
      <div className="grid gap-3 sm:grid-cols-2">
        <Readout title="Real app" swatch="real" className="glass">
          <Reading label="Sessions today" value={c ? formatCount(c.sessions) : null} />
          <Reading
            label="Flagged by rules"
            value={c ? formatCount(c.suspect + c.confirmed) : null}
            detail={c ? `${formatCount(c.suspect)} suspect, ${formatCount(c.confirmed)} confirmed` : undefined}
          />
          <Reading
            label={<Term term="realFlag">Real flag</Term>}
            value={c ? (c.realFlags === 0 ? "Untouched" : `Captured ${formatCount(c.realFlags)}×`) : null}
            tone={c ? (c.realFlags === 0 ? "ok" : "bad") : null}
          />
        </Readout>
        <Readout title={<Term term="village">Village</Term>} swatch="stage" className="stage">
          <Reading label="Moved in today" value={c ? formatCount(c.inVillage) : null} tone={c && c.inVillage > 0 ? "decoy" : null} />
          <Reading
            label="Average time inside"
            value={cost ? (average === null ? "None yet" : formatDuration(average)) : null}
            tone={average ? "decoy" : null}
            muted={average === null}
          />
          <Reading label={<Term term="fakeFlag">Fake flags taken</Term>} value={c ? formatCount(c.fakeFlags) : null} tone={c && c.fakeFlags > 0 ? "decoy" : null} />
          <Reading
            label={<Term term="generated">Pages Grok wrote</Term>}
            value={c ? formatCount(c.artifactsGenerated) : null}
            tone={c && c.artifactsGenerated > 0 ? "decoy" : null}
          />
          <Reading label="Calls to the decoy help desk" value={c ? formatCount(c.calls) : null} tone={c && c.calls > 0 ? "decoy" : null} />
        </Readout>
      </div>
    </section>
  );
}

/** A labelled instrument panel: the title carries a swatch of its stroke (solid real, dashed village). */
function Readout({ title, swatch, className, children }: { title: React.ReactNode; swatch: "real" | "stage"; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("flex flex-col overflow-hidden rounded-lg", className)}>
      <h3 className="flex items-center gap-2 px-3.5 pt-2.5 pb-1.5 text-[0.8125rem] font-semibold text-ink">
        <span aria-hidden className={cn("h-2.5 w-4 rounded-[3px]", swatch === "real" ? "real-line" : "front bg-decoy-tint")} />
        {title}
      </h3>
      <dl className="flex flex-1 flex-col justify-around divide-y divide-line">{children}</dl>
    </section>
  );
}

function Reading({
  label,
  value,
  detail,
  tone = null,
  muted = false,
}: {
  label: React.ReactNode;
  value: string | null;
  detail?: string;
  tone?: Tone;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-1.5">
      <dt className="flex min-w-0 flex-col text-[0.75rem] leading-4 text-muted-foreground">
        <span className="truncate">{label}</span>
        {detail ? <span className="truncate text-[0.6875rem] text-faint tabular-nums">{detail}</span> : null}
      </dt>
      <dd>
        {value === null ? (
          <Skeleton className="h-5 w-10" />
        ) : (
          <span
            className={cn(
              "text-[1.0625rem] leading-6 font-semibold tracking-[-0.01em] whitespace-nowrap tabular-nums transition-colors duration-200",
              tone ? TONE_TEXT[tone] : "text-ink",
              muted && "text-[0.8125rem] font-medium tracking-normal text-faint",
            )}
          >
            {value}
          </span>
        )}
      </dd>
    </div>
  );
}

/**
 * The hero: what the attacker paid today. The village's share sits on the stage set (dashed,
 * hatched), the real app's on a solid edge, so the story reads before the labels: time and requests
 * spent on a front, and the real app's count that should stay at 0.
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
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
            <dl className="stage grid grid-cols-2 gap-x-4 rounded-md px-3.5 py-2">
              <Figure size="hero" label={<>Time in the <Term term="village">village</Term></>} tone={cost.timeInVillageS > 0 ? "decoy" : null}>
                {formatDuration(cost.timeInVillageS)}
              </Figure>
              <Figure size="hero" label={<>Requests answered by <Term term="decoyRequests">decoys</Term></>} tone={cost.decoyRequests > 0 ? "decoy" : null}>
                {formatCount(cost.decoyRequests)}
              </Figure>
            </dl>
            <dl className="real-line rounded-md px-3.5 py-2">
              <Figure
                size="hero"
                label={
                  <>
                    <Term term="realAfterConfirm">Reached the real app</Term>, goal 0
                  </>
                }
                tone={cost.realRequestsAfterConfirm === 0 ? "ok" : "bad"}
              >
                <span className="inline-flex items-center gap-2">
                  {cost.realRequestsAfterConfirm === 0 ? <CircleCheck aria-hidden className="size-5 shrink-0" /> : null}
                  {formatCount(cost.realRequestsAfterConfirm)}
                </span>
              </Figure>
            </dl>
          </div>
          <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5 xl:grid-cols-6">
            <Figure label={<Term term="confirmed">Confirmed attackers</Term>}>{formatCount(cost.confirmedSessions)}</Figure>
            <Figure label={<Term term="honeytoken">Honeytokens used</Term>} tone={cost.honeytokensUsed > 0 ? "bad" : null}>
              {formatCount(cost.honeytokensUsed)}
            </Figure>
            <Figure label={<Term term="canary">Canaries drained</Term>} tone={cost.canariesDrained > 0 ? "bad" : null}>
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

/** Which systems of record answered for these numbers; a missing source shows as n/a, never a guess. */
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
  label: React.ReactNode;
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
