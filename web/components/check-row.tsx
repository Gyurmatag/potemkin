import { CircleCheck, CircleDashed, CircleX } from "lucide-react";
import type { CheckResult } from "@/lib/health";
import { cn } from "@/lib/utils";

/** One check as a table row: green = answered just now, red = failed, grey = not configured. */
export function CheckRow({ check }: { check: CheckResult }) {
  const state = check.skipped ? "skipped" : check.ok ? "ok" : "bad";
  const Icon = state === "ok" ? CircleCheck : state === "bad" ? CircleX : CircleDashed;
  return (
    <li className="grid grid-cols-[1rem_minmax(7rem,11rem)_minmax(0,1fr)_3.5rem] items-start gap-x-3 px-4 py-2 transition-colors duration-150 hover:bg-veil">
      <Icon
        aria-hidden
        className={cn("mt-0.5 size-4 shrink-0", state === "ok" && "text-ok", state === "bad" && "text-bad", state === "skipped" && "text-faint")}
      />
      <p className="text-[0.8125rem] leading-5 font-medium text-ink">{check.label}</p>
      <p className={cn("text-[0.8125rem] leading-5 break-words", state === "bad" ? "text-bad" : "text-muted-foreground")}>
        <span className="sr-only">{state === "ok" ? "Passed. " : state === "bad" ? "Failed. " : "Not configured. "}</span>
        {check.detail}
      </p>
      <p className="text-right font-mono text-[0.6875rem] leading-5 text-faint tabular-nums">{check.ms !== undefined ? `${check.ms} ms` : ""}</p>
    </li>
  );
}
