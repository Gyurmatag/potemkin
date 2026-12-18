import { cn } from "@/lib/utils";
import { STATUS_LABELS, sessionStatus, type SessionStatus } from "./model";
import type { SessionSummary } from "@/lib/types";

/** One colour per meaning (design/DESIGN.md 1): ok normal, warn suspect, bad confirmed, decoy in the village. */
const STATUS_CLASSES: Record<SessionStatus, string> = {
  normal: "bg-ok-50 text-ok",
  suspect: "bg-warn-50 text-warn",
  confirmed: "bg-bad-50 text-bad",
  village: "bg-decoy-50 text-decoy",
};

const DOT_CLASSES: Record<SessionStatus, string> = {
  normal: "bg-ok",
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

/** A small tinted pill for any of the status meanings. */
export function Pill({
  tone,
  children,
  className,
  title,
}: {
  tone: "ok" | "warn" | "bad" | "decoy" | "chain" | "info" | "neutral";
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[0.6875rem] font-medium whitespace-nowrap",
        tone === "ok" && "bg-ok-50 text-ok",
        tone === "warn" && "bg-warn-50 text-warn",
        tone === "bad" && "bg-bad-50 text-bad",
        tone === "decoy" && "bg-decoy-50 text-decoy",
        tone === "chain" && "bg-chain-50 text-chain",
        tone === "info" && "bg-info-50 text-info",
        tone === "neutral" && "bg-surface text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}
