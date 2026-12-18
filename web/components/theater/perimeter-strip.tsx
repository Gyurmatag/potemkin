import { CircleCheck, ShieldAlert } from "lucide-react";
import { Term } from "@/components/term";
import type { Counters, RunState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatCount } from "./format";

/**
 * The perimeter's posture in one row, built only from what the Theater already holds (the stream's
 * counters and run state, the target host binding). Nothing estimated. The stream's own state is in
 * the ops header. `children` is the row's action (the launch button).
 */
export function PerimeterStrip({
  counters,
  run,
  targetHost,
  children,
}: {
  counters: Counters | null;
  run: RunState;
  targetHost: string | null;
  children?: React.ReactNode;
}) {
  const realFlagTouched = counters !== null && counters.realFlags > 0;

  return (
    <section aria-label="Perimeter posture" className="glass flex flex-wrap items-stretch overflow-hidden rounded-lg">
      <div className="flex min-w-0 flex-1 flex-wrap divide-x divide-line">
        <Segment label="Protected target" className="min-w-[13rem]">
          <span className="truncate font-mono text-[0.8125rem] font-medium text-ink">{targetHost ?? "Not configured"}</span>
        </Segment>
        <Segment label={<Term term="realFlag">Real flag</Term>}>
          {counters === null ? (
            <Pending />
          ) : realFlagTouched ? (
            <span className="flex items-center gap-1.5 text-bad">
              <ShieldAlert aria-hidden className="size-4" />
              Captured {formatCount(counters.realFlags)}×
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-ok">
              <CircleCheck aria-hidden className="size-4" />
              Untouched
            </span>
          )}
        </Segment>
        <Segment
          label={
            <>
              In the <Term term="village">village</Term> today
            </>
          }
        >
          {counters === null ? (
            <Pending />
          ) : (
            <span className={cn("tabular-nums", counters.inVillage > 0 ? "text-decoy" : "text-ink-2")}>
              {formatCount(counters.inVillage)} {counters.inVillage === 1 ? "session" : "sessions"}
            </span>
          )}
        </Segment>
        <Segment label={<Term term="threatLedger">Reported to the ThreatLedger</Term>}>
          {counters === null ? (
            <Pending />
          ) : (
            <span className={cn("tabular-nums", counters.attackersReported > 0 ? "text-chain" : "text-ink-2")}>
              {formatCount(counters.attackersReported)} {counters.attackersReported === 1 ? "attacker" : "attackers"}
            </span>
          )}
        </Segment>
        <Segment label={<Term term="selfTest">Self-test</Term>}>
          <RunValue run={run} />
        </Segment>
      </div>
      {children ? <div className="flex items-center border-l border-line px-3 py-2">{children}</div> : null}
    </section>
  );
}

function Segment({ label, className, children }: { label: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-[9.5rem] flex-1 flex-col justify-center gap-0.5 px-4 py-2", className)}>
      <span className="text-[0.6875rem] leading-4 text-muted-foreground">{label}</span>
      <span className="flex min-h-5 items-center text-[0.8125rem] leading-5 font-semibold">{children}</span>
    </div>
  );
}

function Pending() {
  return <span className="h-3 w-14 animate-pulse rounded-full bg-veil-2" aria-label="Loading" />;
}

function RunValue({ run }: { run: RunState }) {
  if (!run || run.state === "done") {
    return <span className="text-ink-2">{run ? "Finished" : "Idle"}</span>;
  }
  return (
    <span className="flex items-center gap-2 text-brand-ink">
      <span aria-hidden className="size-1.5 rounded-full bg-brand" />
      {run.state === "running" ? "Running" : "Queued"}
    </span>
  );
}
