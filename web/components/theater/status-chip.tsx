import { cn } from "@/lib/utils";
import { STATUS_LABELS, sessionStatus, type SessionStatus } from "./model";
import type { SessionSummary } from "@/lib/types";

/**
 * One colour per meaning (app/tokens.css): normal is quiet steel, warn suspect, bad confirmed, decoy
 * in the village. The village chip has a dashed edge, like the facade mark's missing depth: what is
 * inside it is a front, not the real thing. Every other chip has a solid edge.
 */
const STATUS_CLASSES: Record<SessionStatus, string> = {
  normal: "bg-veil-2 text-ink-2 shadow-[inset_0_0_0_1px_var(--line)]",
  suspect: "bg-warn-tint text-warn shadow-[inset_0_0_0_1px_rgba(255,181,71,0.32)]",
  confirmed: "bg-bad-tint text-bad shadow-[inset_0_0_0_1px_rgba(255,77,109,0.45)]",
  village: "front bg-decoy-tint text-decoy",
};

const DOT_CLASSES: Record<SessionStatus, string> = {
  normal: "bg-faint",
  suspect: "bg-warn",
  confirmed: "bg-bad",
  village: "bg-decoy",
};

export function StatusChip({
  session,
  status,
  className,
}: {
  session?: Pick<SessionSummary, "classification" | "shadowId">;
  status?: SessionStatus;
  className?: string;
}) {
  const value = status ?? (session ? sessionStatus(session) : "normal");
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1.5 rounded-[5px] px-1.5 text-[0.6875rem] font-semibold whitespace-nowrap transition-colors duration-200",
        STATUS_CLASSES[value],
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", DOT_CLASSES[value])} />
      {STATUS_LABELS[value]}
    </span>
  );
}

/**
 * A small tinted tag for any of the status meanings. `hot` is reserved for "generated now"; `real` is
 * the solid outline of the real system, `village` the dashed outline of the front.
 */
export function Pill({
  tone,
  children,
  className,
  title,
}: {
  tone: "ok" | "warn" | "bad" | "decoy" | "hot" | "chain" | "info" | "neutral" | "real" | "village";
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-[1.125rem] shrink-0 items-center gap-1 rounded-[4px] px-1.5 text-[0.6875rem] leading-none font-medium whitespace-nowrap",
        tone === "ok" && "bg-ok-tint text-ok",
        tone === "warn" && "bg-warn-tint text-warn",
        tone === "bad" && "bg-bad-tint text-bad",
        tone === "decoy" && "bg-decoy-tint text-decoy",
        tone === "hot" && "bg-decoy-hot-tint text-decoy-hot shadow-[inset_0_0_0_1px_rgba(255,79,216,0.45)]",
        tone === "chain" && "bg-chain-tint text-chain",
        tone === "info" && "bg-brand-tint text-brand-ink",
        tone === "neutral" && "bg-veil-2 text-muted-foreground",
        tone === "real" && "real-line text-ink-2",
        tone === "village" && "front bg-decoy-tint text-decoy",
        className,
      )}
    >
      {children}
    </span>
  );
}
