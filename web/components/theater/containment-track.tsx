import { cn } from "@/lib/utils";
import { CONTAINMENT_LABELS, CONTAINMENT_STAGES, type Containment, type ContainmentStage } from "./containment";

/**
 * Reached stages in their own colour (suspect warn, confirmed and canary bad, reported chain); the
 * village stage is a dashed decoy outline, because what happens there is a front. Stages not reached
 * are hollow solid outlines.
 */
const REACHED: Record<ContainmentStage, string> = {
  suspect: "bg-warn",
  confirmed: "bg-bad",
  village: "front bg-decoy-tint",
  canary: "bg-bad",
  reported: "bg-chain",
};
const PENDING = "shadow-[inset_0_0_0_1px_var(--line-strong)]";

function describe(containment: Containment): string {
  const reached = CONTAINMENT_STAGES.filter((stage) => containment[stage]).map((stage) => CONTAINMENT_LABELS[stage]);
  return reached.length > 0 ? `Containment: ${reached.join(", ")}` : "Containment: no rule has flagged this session";
}

/** Five small segments for a list row; the full wording is in the accessible name and the tooltip. */
export function ContainmentPips({ containment, className }: { containment: Containment; className?: string }) {
  const label = describe(containment);
  return (
    <span title={label} className={cn("flex shrink-0 items-center gap-[3px]", className)}>
      <span className="sr-only">{label}</span>
      {CONTAINMENT_STAGES.map((stage) => (
        <span key={stage} aria-hidden className={cn("h-2 w-4 rounded-[2px]", containment[stage] ? REACHED[stage] : PENDING)} />
      ))}
    </span>
  );
}

/** The labelled track for a session's header: each stage, reached or not, in order. */
export function ContainmentTrack({ containment, className }: { containment: Containment; className?: string }) {
  return (
    <ol aria-label="Containment" className={cn("grid grid-cols-5 gap-1.5", className)}>
      {CONTAINMENT_STAGES.map((stage) => {
        const reached = containment[stage];
        return (
          <li key={stage} className="flex min-w-0 flex-col gap-1.5">
            <span aria-hidden className={cn("h-1.5 rounded-[2px]", reached ? REACHED[stage] : PENDING)} />
            <span className={cn("truncate text-[0.6875rem] leading-4 font-medium", reached ? "text-ink-2" : "text-faint")}>
              {CONTAINMENT_LABELS[stage]}
              <span className="sr-only">{reached ? ", reached" : ", not reached"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
