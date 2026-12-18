import { CircleCheck, ShieldAlert } from "lucide-react";
import type { Counters, RunState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatCount } from "./format";
import type { ConnectionStatus } from "./model";

/**
 * The perimeter: one row of live state, built only from what the Theater already holds (the stream's
 * counters and run state, the target host binding). Nothing estimated. The dot breathes while the
 * WebSocket is live.
 */
export function PerimeterStrip({
  connection,
  counters,
  run,
  targetHost,
}: {
  connection: ConnectionStatus;
  counters: Counters | null;
  run: RunState;
  targetHost: string | null;
}) {
  const live = connection === "open";
  const realFlagTouched = counters !== null && counters.realFlags > 0;

  return (
    <section
      aria-label="Perimeter"
      className="glass flex flex-wrap overflow-hidden rounded-2xl [&>*]:shadow-[-1px_0_0_var(--line),0_-1px_0_var(--line)]"
    >
      <Segment label="Stream" className="min-w-[8.5rem] flex-none">
        <span className="flex items-center gap-2" aria-live="polite">
          <span aria-hidden className="live-dot" data-live={live ? "true" : "false"} />
          <span className={live ? "text-ink" : "text-warn"}>
            {live ? "Live" : connection === "reconnecting" ? "Reconnecting…" : connection === "closed" ? "Offline" : "Connecting…"}
          </span>
        </span>
      </Segment>
      <Segment label="Target" className="min-w-[13rem]">
        <span className="truncate font-mono text-[0.8125rem] font-medium text-ink-2">{targetHost ?? "Not configured"}</span>
      </Segment>
      <Segment label="Real flag">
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
      <Segment label="In the village">
        {counters === null ? (
          <Pending />
        ) : (
          <span className={cn("tabular-nums", counters.inVillage > 0 ? "text-decoy" : "text-ink-2")}>
            {formatCount(counters.inVillage)} {counters.inVillage === 1 ? "shadow" : "shadows"}
          </span>
        )}
      </Segment>
      <Segment label="Reported on chain today">
        {counters === null ? (
          <Pending />
        ) : (
          <span className={cn("tabular-nums", counters.attackersReported > 0 ? "text-chain" : "text-ink-2")}>
            {formatCount(counters.attackersReported)} {counters.attackersReported === 1 ? "attacker" : "attackers"}
          </span>
        )}
      </Segment>
      <Segment label="Our attacker">
        <RunValue run={run} />
      </Segment>
    </section>
  );
}

function Segment({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-[10.5rem] flex-1 flex-col gap-1 px-4 py-2.5", className)}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="flex min-h-5 items-center text-sm leading-5 font-semibold">{children}</span>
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
      <span aria-hidden className="size-1.5 rounded-full bg-brand shadow-[0_0_8px_var(--brand-glow)]" />
      {run.state === "running" ? "Running" : "Queued"}
    </span>
  );
}
