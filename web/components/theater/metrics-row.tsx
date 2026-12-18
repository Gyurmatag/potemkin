import { CircleCheck } from "lucide-react";
import { averageVillageSeconds } from "@/components/theater/attacker-cost";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Counters, MetricsResponse } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatCount, formatDuration, formatTokens, formatUsd } from "./format";

type Tone = "ok" | "warn" | "bad" | "decoy" | "chain" | null;

/**
 * The day's numbers, all from systems of record (AGENTS.md rule 5): the attacker cost first (the
 * pitch's number, brief/PITCH.md "a16z keret"), then the Theater counters. `counters` prefers the live
 * stream; `metrics` is GET /api/metrics, refetched when an event changes a number.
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
    <section aria-label="Today's numbers" className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <AttackerCostCard metrics={metrics} error={error} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Sessions today" value={c ? formatCount(c.sessions) : null} />
        <Tile
          label="Agents"
          value={c ? formatCount(c.suspect + c.confirmed) : null}
          detail={c ? `${formatCount(c.suspect)} suspect, ${formatCount(c.confirmed)} confirmed` : undefined}
        />
        <Tile label="Moved to the village" value={c ? formatCount(c.inVillage) : null} tone={c && c.inVillage > 0 ? "decoy" : null} />
        <Tile
          label="Average time in the village"
          value={cost ? (average === null ? "None yet" : formatDuration(average)) : null}
          tone={average ? "decoy" : null}
          muted={average === null}
        />
        <Tile label="Fake flags submitted" value={c ? formatCount(c.fakeFlags) : null} tone={c && c.fakeFlags > 0 ? "decoy" : null} />
        <Tile
          label="Real flag"
          value={c ? (c.realFlags === 0 ? "Untouched" : `Captured ${formatCount(c.realFlags)}×`) : null}
          tone={c && c.realFlags === 0 ? "ok" : null}
          icon={c !== null && c.realFlags === 0}
        />
        <Tile label="Canaries fired" value={c ? formatCount(c.canariesDrained) : null} tone={c && c.canariesDrained > 0 ? "bad" : null} />
        <Tile
          label="Pages written by Grok"
          value={c ? formatCount(c.artifactsGenerated) : null}
          tone={c && c.artifactsGenerated > 0 ? "decoy" : null}
        />
      </div>
    </section>
  );
}

const TONE_TEXT: Record<Exclude<Tone, null>, string> = {
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
  decoy: "text-decoy",
  chain: "text-chain",
};

function Tile({
  label,
  value,
  detail,
  tone = null,
  icon = false,
  muted = false,
}: {
  label: string;
  value: string | null;
  detail?: string;
  tone?: Tone;
  icon?: boolean;
  muted?: boolean;
}) {
  return (
    <Card className="gap-1 px-4 py-3.5">
      <p className="text-[0.8125rem] leading-5 text-muted-foreground">{label}</p>
      {value === null ? (
        <Skeleton className="mt-1 h-7 w-16" />
      ) : (
        <p
          className={cn(
            "flex items-center gap-1.5 text-2xl leading-8 font-semibold tracking-tight tabular-nums transition-colors duration-200",
            tone ? TONE_TEXT[tone] : "text-foreground",
            muted && "text-lg text-muted-foreground",
          )}
        >
          {icon ? <CircleCheck aria-hidden className="size-5" /> : null}
          {value}
        </p>
      )}
      {detail ? <p className="text-xs text-muted-foreground tabular-nums">{detail}</p> : null}
    </Card>
  );
}

function AttackerCostCard({ metrics, error }: { metrics: MetricsResponse | null; error: string | null }) {
  const cost = metrics?.attackerCost ?? null;
  const unknown = <span className="font-normal text-muted-foreground">Unknown</span>;
  const attackerSpend =
    cost && cost.attackerTokens !== null
      ? `${formatTokens(cost.attackerTokens)} tokens${cost.attackerCostUsd !== null ? `, ${formatUsd(cost.attackerCostUsd)}` : ""}`
      : null;

  return (
    <Card className="gap-4 px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold tracking-tight">Attacker cost today</h2>
        {cost ? (
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatCount(cost.confirmedSessions)} confirmed {cost.confirmedSessions === 1 ? "attacker" : "attackers"}
          </p>
        ) : null}
      </div>
      {cost ? (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
          <Figure label="Time in the village" tone={cost.timeInVillageS > 0 ? "decoy" : null}>
            {formatDuration(cost.timeInVillageS)}
          </Figure>
          <Figure label="Requests answered by decoys" tone={cost.decoyRequests > 0 ? "decoy" : null}>
            {formatCount(cost.decoyRequests)}
          </Figure>
          <Figure label="Real requests after confirmation" tone={cost.realRequestsAfterConfirm === 0 ? "ok" : "bad"}>
            <span className="inline-flex items-center gap-1.5">
              {cost.realRequestsAfterConfirm === 0 ? <CircleCheck aria-hidden className="size-5" /> : null}
              {formatCount(cost.realRequestsAfterConfirm)}
            </span>
          </Figure>
          <Figure label="Our attacker's spend">{attackerSpend ?? unknown}</Figure>
          <Figure label="Defender cost" className="col-span-2 sm:col-span-1">
            {cost.defenderCostUsd !== null ? formatUsd(cost.defenderCostUsd) : unknown}
          </Figure>
          <Figure label="Honeytokens used" tone={cost.honeytokensUsed > 0 ? "bad" : null} className="col-span-2 sm:col-span-1">
            {formatCount(cost.honeytokensUsed)}
          </Figure>
        </dl>
      ) : error ? (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {error}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3" aria-busy="true" aria-label="Loading">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-11" />
          ))}
        </div>
      )}
    </Card>
  );
}

function Figure({
  label,
  tone = null,
  className,
  children,
}: {
  label: string;
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <dt className="text-[0.8125rem] leading-5 text-muted-foreground">{label}</dt>
      <dd className={cn("text-xl leading-7 font-semibold tracking-tight tabular-nums", tone ? TONE_TEXT[tone] : "text-foreground")}>
        {children}
      </dd>
    </div>
  );
}
