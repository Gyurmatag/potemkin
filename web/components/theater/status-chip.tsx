import { cn } from "@/lib/utils";
import { STATUS_LABELS, sessionStatus, type SessionStatus } from "./model";
import type { SessionSummary } from "@/lib/types";

/**
 * One colour per meaning (app/tokens.css): normal is quiet steel, warn suspect, bad confirmed (with a
 * soft outer glow), decoy in the village. The village chip has a dashed edge, like the facade mark's
 * missing depth: what is inside it is a front, not the real thing.
 */
const STATUS_CLASSES: Record<SessionStatus, string> = {
  normal: "bg-veil-2 text-ink-2 shadow-[inset_0_0_0_1px_var(--line)]",
  suspect: "bg-warn-tint text-warn shadow-[inset_0_0_0_1px_rgba(255,181,71,0.28)]",
  confirmed: "bg-bad-tint text-bad shadow-[inset_0_0_0_1px_rgba(255,77,109,0.4),0_0_16px_-2px_var(--bad-glow)]",
  village: "border border-dashed border-[rgba(199,125,255,0.6)] bg-decoy-tint text-decoy",
};

const DOT_CLASSES: Record<SessionStatus, string> = {
  normal: "bg-faint",
  suspect: "bg-warn shadow-[0_0_6px_var(--warn-glow)]",
  confirmed: "bg-bad shadow-[0_0_8px_var(--bad-glow)]",
  village: "bg-decoy shadow-[0_0_6px_var(--decoy-glow)]",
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
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-200",
        STATUS_CLASSES[value],
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", DOT_CLASSES[value])} />
      {STATUS_LABELS[value]}
    </span>
  );
}

/** A small tinted pill for any of the status meanings. `hot` is reserved for "generated now". */
export function Pill({
  tone,
  children,
  className,
  title,
}: {
  tone: "ok" | "warn" | "bad" | "decoy" | "hot" | "chain" | "info" | "neutral";
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[0.6875rem] font-medium whitespace-nowrap",
        tone === "ok" && "bg-ok-tint text-ok",
        tone === "warn" && "bg-warn-tint text-warn",
        tone === "bad" && "bg-bad-tint text-bad",
        tone === "decoy" && "bg-decoy-tint text-decoy",
        tone === "hot" && "bg-decoy-hot-tint text-decoy-hot shadow-[inset_0_0_0_1px_rgba(255,79,216,0.4),0_0_12px_-2px_var(--decoy-hot-glow)]",
        tone === "chain" && "bg-chain-tint text-chain",
        tone === "info" && "bg-brand-tint text-brand-ink",
        tone === "neutral" && "bg-veil-2 text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}
