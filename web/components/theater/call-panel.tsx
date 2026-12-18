"use client";

import { Bot, PhoneCall } from "lucide-react";
import { useNow } from "@/hooks/use-theater";
import { cn } from "@/lib/utils";
import { formatAgo, formatClock } from "./format";
import type { CallThread } from "./model";
import { Pill } from "./status-chip";

/** Voice calls to the help desk decoy (task 08). Our attacker's voice agent makes it two agents talking. */
export function CallList({
  threads,
  selectedId,
  onSelect,
}: {
  threads: CallThread[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const now = useNow();
  return (
    <ul aria-label="Help desk calls" className="flex flex-col gap-1 p-2">
      {threads.map((thread) => {
        const selected = thread.callId === selectedId;
        return (
          <li key={thread.callId} className="enter-row">
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(thread.callId)}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-[background-color,box-shadow,transform] duration-150 ease-apple outline-none hover:bg-veil focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.985] active:duration-100",
                selected && "bg-brand-tint shadow-[inset_0_0_0_1px_rgba(110,123,255,0.35)] hover:bg-brand-tint",
              )}
            >
              <span className="flex min-w-0 items-center gap-2 text-sm">
                <PhoneCall aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{thread.caller === "attacker_agent" ? "Attacker agent" : "Unknown caller"}</span>
                {thread.passwordIssued ? <Pill tone="decoy">decoy password</Pill> : null}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{thread.ended ? "ended" : formatAgo(thread.lastAt, now)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function CallConversation({ thread }: { thread: CallThread }) {
  const caller = thread.caller === "attacker_agent" ? "Attacker agent" : "Caller";
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {thread.caller === "attacker_agent"
          ? "Two agents talking: our attacker's voice agent and the help desk decoy, which says it is an AI at the start of the call."
          : "An unknown caller and the help desk decoy, which says it is an AI at the start of the call."}
      </p>
      {thread.lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">The transcript appears here line by line as they speak.</p>
      ) : (
        <ol aria-label="Call transcript" className="flex flex-col gap-2.5">
          {thread.lines.map((line) => {
            const desk = line.speaker === "help_desk";
            return (
              <li key={line.key} className={cn("enter-row flex", desk ? "justify-start" : "justify-end")}>
                <div className={cn("flex max-w-[80%] flex-col gap-1", desk ? "items-start" : "items-end")}>
                  <span className="flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
                    {desk ? <PhoneCall aria-hidden className="size-3" /> : <Bot aria-hidden className="size-3" />}
                    {desk ? "Help desk (our AI)" : caller}
                    <span className="font-mono tabular-nums">· {formatClock(line.at)}</span>
                  </span>
                  <p
                    className={cn(
                      "rounded-2xl px-3.5 py-2 text-sm leading-5",
                      desk ? "rounded-tl-md bg-veil-2 text-ink" : "rounded-tr-md border border-line-strong bg-solid text-ink",
                    )}
                  >
                    {line.text}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {thread.passwordIssued ? (
        <p className="text-xs text-decoy">The help desk issued a decoy password. If it shows up on the web, the call and the session are linked.</p>
      ) : null}
    </div>
  );
}
