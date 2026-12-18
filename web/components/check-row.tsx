import { CircleCheck, CircleDashed, CircleX } from "lucide-react";
import type { CheckResult } from "@/lib/health";
import { cn } from "@/lib/utils";

/** One check: green = answered just now, red = failed, grey = not configured. */
export function CheckRow({ check }: { check: CheckResult }) {
  const state = check.skipped ? "skipped" : check.ok ? "ok" : "bad";
  const Icon = state === "ok" ? CircleCheck : state === "bad" ? CircleX : CircleDashed;
  return (
    <li className="flex items-start gap-3 py-3.5 first:pt-0 last:pb-0">
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 size-5 shrink-0",
          state === "ok" && "text-ok drop-shadow-[0_0_6px_var(--ok-glow)]",
          state === "bad" && "text-bad drop-shadow-[0_0_6px_var(--bad-glow)]",
          state === "skipped" && "text-faint",
        )}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-4">
          <p className="font-medium text-ink">{check.label}</p>
          {check.ms !== undefined ? (
            <p className="font-mono text-xs text-faint tabular-nums">{check.ms} ms</p>
          ) : null}
        </div>
        <p className={cn("text-sm break-words", state === "bad" ? "text-bad" : "text-muted-foreground")}>
          <span className="sr-only">{state === "ok" ? "Passed. " : state === "bad" ? "Failed. " : "Not configured. "}</span>
          {check.detail}
        </p>
      </div>
    </li>
  );
}
