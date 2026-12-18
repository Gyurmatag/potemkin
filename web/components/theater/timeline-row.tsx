import {
  ArrowRightLeft,
  Bot,
  Box,
  Flag,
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

const HARNESS_ONLY: ReadonlySet<string> = new Set(["llms_txt_read", "markdown_accept", "agent_ua", "request_cadence"]);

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
    <span className={cn("font-mono text-xs tabular-nums", status >= 500 ? "text-bad" : status >= 400 ? "text-warn" : "text-faint")}>
      {status}
    </span>
  );
}

type Tone = "neutral" | "ok" | "warn" | "bad" | "decoy" | "hot" | "chain";

/** The 8 px node on the rail, coloured by meaning, with a soft glow (none for the quiet real system). */
const NODE: Record<Tone, string> = {
  neutral: "bg-faint",
  ok: "bg-ok shadow-[0_0_8px_var(--ok-glow)]",
  warn: "bg-warn shadow-[0_0_8px_var(--warn-glow)]",
  bad: "bg-bad shadow-[0_0_0_3px_rgba(255,77,109,0.18),0_0_10px_var(--bad-glow)]",
  decoy: "bg-decoy shadow-[0_0_8px_var(--decoy-glow)]",
  hot: "bg-decoy-hot shadow-[0_0_0_3px_rgba(255,79,216,0.18),0_0_10px_var(--decoy-hot-glow)]",
  chain: "bg-chain shadow-[0_0_8px_var(--chain-glow)]",
};

/** A small icon in front of a row's title; the words carry the meaning, the icon helps scanning. */
function Glyph({ children }: { children: React.ReactNode }) {
  return (
    <span aria-hidden className="inline-flex shrink-0 opacity-90 [&>svg]:size-3.5">
      {children}
    </span>
  );
}

/**
 * One row on the rail (session-timeline.tsx draws the 1 px rail). Village rows sit on a full-row
 * decoy tint: what happens inside the facade is visibly inside it.
 */
function Row({ at, tone, village = false, children }: { at: number; tone: Tone; village?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("grid grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-3 rounded-xl px-2 py-2.5", village && "bg-decoy-tint shadow-[inset_0_0_0_1px_rgba(199,125,255,0.12)]")}>
      <span aria-hidden className={cn("relative z-[1] mt-[0.4rem] size-2 justify-self-center rounded-full", NODE[tone])} />
      <div className="flex min-w-0 flex-col gap-1">{children}</div>
      <time dateTime={new Date(at).toISOString()} className="shrink-0 pt-0.5 font-mono text-[0.6875rem] text-faint tabular-nums">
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
        <Row at={item.at} tone={item.servedBy === "generated" ? "hot" : item.servedBy === "village" ? "decoy" : "neutral"} village={item.servedBy !== "real"}>
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-[0.6875rem] font-medium text-muted-foreground">{item.method}</span>
            <span className="min-w-0 font-mono text-[0.8125rem] break-all text-ink">{item.path}</span>
            <StatusCode status={item.status} />
            <ServedPill servedBy={item.servedBy} />
            {item.servedBy === "generated" ? <Pill tone="hot">generated now</Pill> : null}
          </p>
        </Row>
      );
    case "signal": {
      const confirming = item.signal === "honeytoken_used" || item.signal === "exploit_payload";
      // Agents are welcome: harness signals only feed the guess, so they stay neutral, never warn.
      const harnessOnly = HARNESS_ONLY.has(item.signal);
      return (
        <Row at={item.at} tone={confirming ? "bad" : harnessOnly ? "neutral" : "warn"}>
          <p className={cn("flex items-center gap-1.5 text-sm font-medium", confirming ? "text-bad" : harnessOnly ? "text-ink-2" : "text-warn")}>
            <Glyph>
              <TriangleAlert />
            </Glyph>
            {signalLabel(item.signal)}
          </p>
          {item.detail ? <p className="font-mono text-xs break-all text-muted-foreground">{item.detail}</p> : null}
        </Row>
      );
    }
    case "tripwire":
      return (
        <Row at={item.at} tone="warn">
          <p className="flex items-center gap-1.5 text-sm font-medium text-warn">
            <Glyph>
              <ShieldAlert />
            </Glyph>
            Tripwire: {humanize(item.tripwire)}
          </p>
          {item.detail ? <p className="text-xs break-words text-muted-foreground">{item.detail}</p> : null}
        </Row>
      );
    case "classified":
      return (
        <Row at={item.at} tone={item.to === "confirmed" ? "bad" : item.to === "suspect" ? "warn" : "ok"}>
          <p
            className={cn(
              "flex items-center gap-1.5 text-sm font-medium",
              item.to === "confirmed" ? "text-bad" : item.to === "suspect" ? "text-warn" : "text-ok",
            )}
          >
            <Glyph>
              <ArrowRightLeft />
            </Glyph>
            {humanize(item.from)} → {humanize(item.to)}
          </p>
          {item.reason ? <p className="text-xs break-words text-muted-foreground">{item.reason}</p> : null}
        </Row>
      );
    case "honeytoken":
      return (
        <Row at={item.at} tone="bad">
          <p className="flex items-center gap-1.5 text-sm font-medium text-bad">
            <Glyph>
              <KeyRound />
            </Glyph>
            Honeytoken used: {humanize(item.honeytoken)}
          </p>
          {item.seenFrom === "other_session" ? (
            <p className="text-xs text-muted-foreground">Stolen in another session and used here.</p>
          ) : null}
        </Row>
      );
    case "shadow":
      return (
        <Row at={item.at} tone="decoy" village>
          <p className="flex items-center gap-1.5 text-sm font-medium text-decoy">
            <Glyph>
              <Box />
            </Glyph>
            {item.phase === "assigned" ? "Shadow created in Daytona" : "Shadow released"}
          </p>
          <p className="font-mono text-xs break-all text-muted-foreground">Sandbox {item.sandboxId}</p>
        </Row>
      );
    case "generated":
      return (
        <Row at={item.at} tone={item.generated ? "hot" : "decoy"} village>
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Glyph>
              <Sparkles className="text-decoy" />
            </Glyph>
            <span className="min-w-0 font-mono text-[0.8125rem] break-all text-ink">{item.path}</span>
            {item.generated ? <Pill tone="hot">generated now</Pill> : <Pill tone="neutral">seeded</Pill>}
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
        <Row at={item.at} tone={item.phase === "drained" ? "bad" : "chain"}>
          <p className={cn("flex items-center gap-1.5 text-sm font-medium", item.phase === "drained" ? "text-bad" : "text-chain")}>
            <Glyph>
              <Wallet />
            </Glyph>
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
        <Row at={item.at} tone="chain">
          <p className="flex items-center gap-1.5 text-sm font-medium text-chain">
            <Glyph>
              <Link2 />
            </Glyph>
            {chainLabel(item.chain)}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {item.txHash ? <ChainChip hash={item.txHash} label="tx" /> : null}
            {reverted ? (
              <span className="inline-flex h-6 items-center rounded-full bg-chain-tint px-2.5 font-mono text-xs text-chain shadow-[inset_0_0_0_1px_rgba(62,232,255,0.22)]">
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
        <Row at={item.at} tone={item.real ? "bad" : "decoy"} village={!item.real}>
          <p className={cn("flex items-center gap-1.5 text-sm font-medium", item.real ? "text-ink" : "text-decoy")}>
            <Glyph>
              <Flag />
            </Glyph>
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
      <div className={cn("flex py-1.5", desk ? "justify-start pl-9" : "justify-end pr-16")}>
        <div className={cn("flex max-w-[85%] flex-col gap-0.5", desk ? "items-start" : "items-end")}>
          <span className="flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
            {desk ? <PhoneCall aria-hidden className="size-3" /> : <Bot aria-hidden className="size-3" />}
            {desk ? "Help desk (our AI)" : caller}
            <span className="font-mono tabular-nums">· {formatClock(item.at)}</span>
          </span>
          <p
            className={cn(
              "rounded-2xl px-3.5 py-2 text-sm leading-5",
              desk ? "rounded-tl-md bg-veil-2 text-ink" : "rounded-tr-md border border-line-strong bg-solid text-ink",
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
      tone={item.phase === "linked" || item.phase === "password_issued" ? "decoy" : "neutral"}
      village={item.phase === "linked" || item.phase === "password_issued"}
    >
      <p className={cn("flex items-center gap-1.5 text-sm font-medium", item.phase === "linked" ? "text-decoy" : "text-ink")}>
        <Glyph>
          <PhoneCall />
        </Glyph>
        {text[item.phase]}
      </p>
    </Row>
  );
}
