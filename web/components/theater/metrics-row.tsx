import { CircleCheck } from "lucide-react";
import { averageVillageSeconds } from "@/components/theater/attacker-cost";
import { FacadeMark } from "@/components/brand-mark";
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
    <section aria-label="Today's numbers" className="grid gap-4 xl:grid-cols-[minmax(0,6fr)_minmax(0,7fr)]">
      <AttackerCostCard metrics={metrics} error={error} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-4">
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

/** Soft light behind a number that carries a status: only for the meanings, never decoration. */
const TONE_GLOW: Record<Exclude<Tone, null>, string> = {
  ok: "[text-shadow:0_0_18px_var(--ok-glow)]",
  warn: "[text-shadow:0_0_18px_var(--warn-glow)]",
  bad: "[text-shadow:0_0_18px_var(--bad-glow)]",
  decoy: "[text-shadow:0_0_18px_var(--decoy-glow)]",
  chain: "[text-shadow:0_0_18px_var(--chain-glow)]",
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
    <Card className="justify-between gap-2 px-4 py-3.5">
      <p className="text-[0.8125rem] leading-[1.15rem] text-muted-foreground">{label}</p>
      <div className="flex flex-col gap-0.5">
        {value === null ? (
          <Skeleton className="mt-1 h-7 w-16" />
        ) : (
          <p
            className={cn(
              "flex items-center gap-1.5 leading-8 font-semibold tracking-[-0.02em] whitespace-nowrap tabular-nums transition-colors duration-200",
              value.length > 7 ? "text-2xl" : "text-[1.75rem]",
              tone ? [TONE_TEXT[tone], TONE_GLOW[tone]] : "text-ink",
              muted && "text-lg font-medium tracking-[-0.01em] text-faint [text-shadow:none]",
            )}
          >
            {icon ? <CircleCheck aria-hidden className="size-5 shrink-0" /> : null}
            {value}
          </p>
        )}
        {detail ? <p className="text-xs text-muted-foreground tabular-nums">{detail}</p> : null}
      </div>
    </Card>
  );
}

/**
 * The hero: what the attacker paid today. A solid surface inside a 1 px brand-to-decoy frame
 * (globals.css .hero-frame); the three numbers that tell the story are large, the rest quieter.
 */
function AttackerCostCard({ metrics, error }: { metrics: MetricsResponse | null; error: string | null }) {
  const cost = metrics?.attackerCost ?? null;
  const unknown = <span className="font-normal tracking-normal text-faint">Unknown</span>;
  const attackerSpend =
    cost && cost.attackerTokens !== null
      ? `${formatTokens(cost.attackerTokens)} tokens${cost.attackerCostUsd !== null ? `, ${formatUsd(cost.attackerCostUsd)}` : ""}`
      : null;

  return (
    <section aria-labelledby="attacker-cost-title" className="hero-frame flex flex-col gap-5 rounded-[1.25rem] px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2.5">
          <FacadeMark className="size-6" />
          <h2 id="attacker-cost-title" className="text-[1.0625rem] font-semibold tracking-[-0.015em] whitespace-nowrap text-ink">
            Attacker cost today
          </h2>
        </div>
        {cost ? (
          <p className="rounded-full bg-veil-2 px-2.5 py-1 text-xs whitespace-nowrap text-ink-2 tabular-nums">
            {formatCount(cost.confirmedSessions)} confirmed {cost.confirmedSessions === 1 ? "attacker" : "attackers"}
          </p>
        ) : null}
      </div>
      {cost ? (
        <>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            <Figure size="hero" label="Time in the village" tone={cost.timeInVillageS > 0 ? "decoy" : null} className="col-span-2 sm:col-span-1">
              {formatDuration(cost.timeInVillageS)}
            </Figure>
            <Figure size="hero" label="Requests answered by decoys" tone={cost.decoyRequests > 0 ? "decoy" : null}>
              {formatCount(cost.decoyRequests)}
            </Figure>
            <Figure size="hero" label="Real requests after confirmation" tone={cost.realRequestsAfterConfirm === 0 ? "ok" : "bad"}>
              <span className="inline-flex items-center gap-2">
                {cost.realRequestsAfterConfirm === 0 ? <CircleCheck aria-hidden className="size-6 shrink-0" /> : null}
                {formatCount(cost.realRequestsAfterConfirm)}
              </span>
            </Figure>
          </dl>
          <div aria-hidden className="h-px bg-[linear-gradient(90deg,var(--line-strong),transparent)]" />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            <Figure label="Our attacker's spend">{attackerSpend ?? unknown}</Figure>
            <Figure label="Defender cost">{cost.defenderCostUsd !== null ? formatUsd(cost.defenderCostUsd) : unknown}</Figure>
            <Figure label="Honeytokens used" tone={cost.honeytokensUsed > 0 ? "bad" : null}>
              {formatCount(cost.honeytokensUsed)}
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

function Figure({
  label,
  tone = null,
  size = "default",
  className,
  children,
}: {
  label: string;
  tone?: Tone;
  size?: "hero" | "default";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col justify-between gap-1", className)}>
      <dt className="text-[0.8125rem] leading-[1.15rem] text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "font-semibold tabular-nums",
          size === "hero" ? "text-[2rem] leading-10 tracking-[-0.025em] sm:text-[2.25rem]" : "text-lg leading-7 tracking-[-0.01em]",
          tone ? [TONE_TEXT[tone], size === "hero" && TONE_GLOW[tone]] : "text-ink",
        )}
      >
        {children}
      </dd>
    </div>
  );
}
