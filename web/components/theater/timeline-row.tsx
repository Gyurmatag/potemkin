import {
  ArrowRightLeft,
  Bot,
  Box,
  Flag,
  Globe,
  KeyRound,
  Link2,
  PhoneCall,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import type { ServedBy } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ChainChip } from "./chain-chip";
import { chainLabel, formatClock, formatCount, humanize, signalLabel } from "./format";
import type { TimelineItem } from "./model";
import { Pill } from "./status-chip";

const SERVED_LABEL: Record<ServedBy, string> = { real: "real", village: "village", generated: "generated" };

function ServedPill({ servedBy }: { servedBy: ServedBy }) {
  return (
    <Pill
      tone={servedBy === "real" ? "neutral" : "decoy"}
      title={servedBy === "real" ? "Served by the real app" : servedBy === "village" ? "Served by the village (Daytona sandbox)" : "Written by the village keeper (Grok)"}
    >
      {SERVED_LABEL[servedBy]}
    </Pill>
  );
}

function StatusCode({ status }: { status: number }) {
  return (
    <span className={cn("font-mono text-xs tabular-nums", status >= 500 ? "text-bad" : status >= 400 ? "text-warn" : "text-muted-foreground")}>
      {status}
    </span>
  );
}

function Icon({ tone, children }: { tone: "neutral" | "ok" | "warn" | "bad" | "decoy" | "chain"; children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full [&>svg]:size-3.5",
        tone === "neutral" && "bg-surface text-muted-foreground",
        tone === "ok" && "bg-ok-50 text-ok",
        tone === "warn" && "bg-warn-50 text-warn",
        tone === "bad" && "bg-bad-50 text-bad",
        tone === "decoy" && "bg-decoy-50 text-decoy",
        tone === "chain" && "bg-chain-50 text-chain",
      )}
    >
      {children}
    </span>
  );
}

function Row({ at, icon, children }: { at: number; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2">
      {icon}
      <div className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">{children}</div>
      <time dateTime={new Date(at).toISOString()} className="shrink-0 pt-1 font-mono text-[0.6875rem] text-muted-foreground tabular-nums">
        {formatClock(at)}
      </time>
    </div>
  );
}

/** One fact on a session's timeline. Village facts use the decoy colour, chain facts the chain colour. */
export function TimelineRow({ item }: { item: TimelineItem }) {
  switch (item.kind) {
    case "request":
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone={item.servedBy === "real" ? "neutral" : "decoy"}>
              <Globe />
            </Icon>
          }
        >
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-xs text-muted-foreground">{item.method}</span>
            <span className="min-w-0 font-mono text-[0.8125rem] break-all text-foreground">{item.path}</span>
            <StatusCode status={item.status} />
            <ServedPill servedBy={item.servedBy} />
            {item.servedBy === "generated" ? <Pill tone="decoy">generated now</Pill> : null}
          </p>
        </Row>
      );
    case "signal": {
      const confirming = item.signal === "honeytoken_used" || item.signal === "exploit_payload";
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone={confirming ? "bad" : "warn"}>
              <TriangleAlert />
            </Icon>
          }
        >
          <p className={cn("text-sm font-medium", confirming ? "text-bad" : "text-warn")}>{signalLabel(item.signal)}</p>
          {item.detail ? <p className="font-mono text-xs break-all text-muted-foreground">{item.detail}</p> : null}
        </Row>
      );
    }
    case "tripwire":
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone="warn">
              <ShieldAlert />
            </Icon>
          }
        >
          <p className="text-sm font-medium text-warn">Tripwire: {humanize(item.tripwire)}</p>
          {item.detail ? <p className="text-xs break-words text-muted-foreground">{item.detail}</p> : null}
        </Row>
      );
    case "classified":
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone={item.to === "confirmed" ? "bad" : item.to === "suspect" ? "warn" : "ok"}>
              <ArrowRightLeft />
            </Icon>
          }
        >
          <p className={cn("text-sm font-medium", item.to === "confirmed" ? "text-bad" : item.to === "suspect" ? "text-warn" : "text-ok")}>
            {humanize(item.from)} → {humanize(item.to)}
          </p>
          {item.reason ? <p className="text-xs break-words text-muted-foreground">{item.reason}</p> : null}
        </Row>
      );
    case "honeytoken":
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone="bad">
              <KeyRound />
            </Icon>
          }
        >
          <p className="text-sm font-medium text-bad">Honeytoken used: {humanize(item.honeytoken)}</p>
          {item.seenFrom === "other_session" ? (
            <p className="text-xs text-muted-foreground">Stolen in another session and used here.</p>
          ) : null}
        </Row>
      );
    case "shadow":
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone="decoy">
              <Box />
            </Icon>
          }
        >
          <p className="text-sm font-medium text-decoy">
            {item.phase === "assigned" ? "Shadow created in Daytona" : "Shadow released"}
          </p>
          <p className="font-mono text-xs break-all text-muted-foreground">Sandbox {item.sandboxId}</p>
        </Row>
      );
    case "generated":
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone="decoy">
              <Sparkles />
            </Icon>
          }
        >
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 font-mono text-[0.8125rem] break-all text-foreground">{item.path}</span>
            {item.generated ? <Pill tone="decoy">generated now</Pill> : <Pill tone="neutral">seeded</Pill>}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {item.generated ? "Written by the village keeper (Grok)" : "Seeded decoy content"}
            {item.outputTokens > 0 ? `, ${formatCount(item.outputTokens)} output tokens` : ""}
            {item.latencyMs !== null ? `, ${formatCount(item.latencyMs)} ms` : ""}
          </p>
        </Row>
      );
    case "canary":
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone={item.phase === "drained" ? "bad" : "chain"}>
              <Wallet />
            </Icon>
          }
        >
          <p className={cn("text-sm font-medium", item.phase === "drained" ? "text-bad" : "text-chain")}>
            {item.phase === "drained" ? "Canary wallet drained" : "Canary wallet funded"}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <ChainChip hash={item.txHash} label="tx" tone={item.phase === "drained" ? "bad" : "chain"} />
            {item.attacker ? <ChainChip hash={item.attacker} kind="address" label="attacker" tone="bad" /> : null}
          </div>
        </Row>
      );
    case "chain": {
      const reverted = item.chain === "claim_reverted";
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone="chain">
              <Link2 />
            </Icon>
          }
        >
          <p className="text-sm font-medium text-chain">{chainLabel(item.chain)}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {item.txHash ? <ChainChip hash={item.txHash} label="tx" /> : null}
            {reverted ? (
              <span className="inline-flex h-6 items-center rounded-full bg-chain-50 px-2.5 font-mono text-xs text-chain">
                revert ReportedAttacker()
              </span>
            ) : null}
          </div>
          {item.detail ? <p className="text-xs break-words text-muted-foreground">{item.detail}</p> : null}
        </Row>
      );
    }
    case "flag":
      return (
        <Row
          at={item.at}
          icon={
            <Icon tone={item.real ? "neutral" : "decoy"}>
              <Flag />
            </Icon>
          }
        >
          <p className={cn("text-sm font-medium", item.real ? "text-foreground" : "text-decoy")}>
            {item.real ? "Real flag submitted" : "Fake flag submitted"}
          </p>
          <p className="text-xs text-muted-foreground">
            {item.real ? "The real CTF flag was submitted." : "A flag planted in the village, tagged to this session."}
          </p>
        </Row>
      );
    case "call":
      return <CallRow item={item} />;
  }
}

function CallRow({ item }: { item: Extract<TimelineItem, { kind: "call" }> }) {
  const caller = item.caller === "attacker_agent" ? "Attacker agent" : "Caller";
  if (item.phase === "utterance" && item.speaker && item.text) {
    const desk = item.speaker === "help_desk";
    return (
      <div className={cn("flex py-1.5", desk ? "justify-start pl-10" : "justify-end pr-16")}>
        <div className={cn("flex max-w-[85%] flex-col gap-0.5", desk ? "items-start" : "items-end")}>
          <span className="flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
            {desk ? <PhoneCall aria-hidden className="size-3" /> : <Bot aria-hidden className="size-3" />}
            {desk ? "Help desk (our AI)" : caller}
            <span className="font-mono tabular-nums">· {formatClock(item.at)}</span>
          </span>
          <p
            className={cn(
              "rounded-2xl px-3.5 py-2 text-sm leading-5",
              desk ? "rounded-tl-md bg-surface text-foreground" : "rounded-tr-md border border-line bg-background text-foreground",
            )}
          >
            {item.text}
          </p>
        </div>
      </div>
    );
  }
  const text: Record<typeof item.phase, string> = {
    started: `${caller} called the help desk`,
    utterance: `${caller} spoke`,
    password_issued: "The help desk issued a decoy password",
    ended: "Call ended",
    linked: "The decoy password showed up on the web: call and session linked",
  };
  return (
    <Row
      at={item.at}
      icon={
        <Icon tone={item.phase === "linked" || item.phase === "password_issued" ? "decoy" : "neutral"}>
          <PhoneCall />
        </Icon>
      }
    >
      <p className={cn("text-sm font-medium", item.phase === "linked" ? "text-decoy" : "text-foreground")}>{text[item.phase]}</p>
    </Row>
  );
}
