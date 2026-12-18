import {
  ArrowRightLeft,
  ArrowUpRight,
  Bot,
  Box,
  ClipboardList,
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
      tone={servedBy === "real" ? "real" : servedBy === "village" ? "village" : "hot"}
      title={servedBy === "real" ? "Served by the real app" : servedBy === "village" ? "Served by the village (Daytona sandbox)" : "Written by the village keeper (Grok)"}
    >
      {servedBy === "generated" ? "generated now" : SERVED_LABEL[servedBy]}
    </Pill>
  );
}

function StatusCode({ status }: { status: number }) {
  return (
    <span className={cn("w-7 shrink-0 text-right font-mono text-[0.75rem] tabular-nums", status >= 500 ? "text-bad" : status >= 400 ? "text-warn" : "text-muted-foreground")}>
      {status}
    </span>
  );
}

type Tone = "neutral" | "ok" | "warn" | "bad" | "decoy" | "hot" | "chain";

/** The node on the rail, coloured by meaning. Village facts get a hollow ring: there is nothing behind them. */
const NODE: Record<Tone, string> = {
  neutral: "bg-faint",
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad shadow-[0_0_0_3px_rgba(255,77,109,0.2)]",
  decoy: "bg-canvas shadow-[inset_0_0_0_1.5px_var(--decoy)]",
  hot: "bg-decoy-hot shadow-[0_0_0_3px_rgba(255,79,216,0.2)]",
  chain: "bg-chain",
};

const TITLE: Record<Tone, string> = {
  neutral: "text-ink",
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
  decoy: "text-decoy",
  hot: "text-decoy-hot",
  chain: "text-chain",
};

/** A small icon in front of a row's title; the words carry the meaning, the icon helps scanning. */
function Glyph({ children }: { children: React.ReactNode }) {
  return (
    <span aria-hidden className="inline-flex shrink-0 [&>svg]:size-3.5">
      {children}
    </span>
  );
}

/**
 * One line of the log: the venue time, the rail with its node, the fact. Village rows sit inside a
 * dashed outline (the house language: dashed is a front), real-system rows have no frame at all.
 */
function Row({ at, tone, village = false, children }: { at: number; tone: Tone; village?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("grid grid-cols-[4rem_0.75rem_minmax(0,1fr)] items-start gap-x-2.5 rounded-md px-2 py-[7px]", village && "stage-soft")}>
      <time dateTime={new Date(at).toISOString()} className="pt-px font-mono text-[0.6875rem] leading-5 text-faint tabular-nums">
        {formatClock(at)}
      </time>
      {/* the rail: solid through the real system, dashed once the fact happens inside the village */}
      <span
        aria-hidden
        className={cn(
          "relative flex justify-center self-stretch before:absolute before:-inset-y-[8px] before:left-1/2 before:-translate-x-1/2",
          village ? "before:w-0 before:border-l before:border-dashed before:border-[var(--front-line)]" : "before:w-px before:bg-line",
        )}
      >
        <span className={cn("relative z-[1] mt-1.5 size-2 rounded-full", NODE[tone])} />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">{children}</div>
    </div>
  );
}

function Title({ tone, icon, children }: { tone: Tone; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className={cn("flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.8125rem] leading-5 font-medium", TITLE[tone])}>
      <Glyph>{icon}</Glyph>
      {children}
    </p>
  );
}

function Detail({ mono = false, children }: { mono?: boolean; children: React.ReactNode }) {
  return <p className={cn("text-xs leading-[1.125rem] break-words text-muted-foreground", mono && "font-mono break-all")}>{children}</p>;
}

/** One fact on a session's timeline. Village facts use the decoy colour, chain facts the chain colour. */
export function TimelineRow({ item }: { item: TimelineItem }) {
  switch (item.kind) {
    case "request":
      return (
        <Row at={item.at} tone={item.servedBy === "generated" ? "hot" : item.servedBy === "village" ? "decoy" : "neutral"} village={item.servedBy !== "real"}>
          <p className="flex min-w-0 items-center gap-2 leading-5">
            <span className="w-8 shrink-0 font-mono text-[0.6875rem] font-semibold text-muted-foreground">{item.method}</span>
            <span className="min-w-0 flex-1 font-mono text-[0.8125rem] break-all text-ink">{item.path}</span>
            <StatusCode status={item.status} />
            <ServedPill servedBy={item.servedBy} />
          </p>
        </Row>
      );
    case "signal": {
      const confirming = item.signal === "honeytoken_used" || item.signal === "exploit_payload";
      // Agents are welcome: harness signals only feed the guess, so they stay neutral, never warn.
      const harnessOnly = HARNESS_ONLY.has(item.signal);
      const tone: Tone = confirming ? "bad" : harnessOnly ? "neutral" : "warn";
      return (
        <Row at={item.at} tone={tone}>
          <Title tone={harnessOnly ? "neutral" : tone} icon={<TriangleAlert />}>
            {signalLabel(item.signal)}
            {confirming ? <Pill tone="bad">confirms</Pill> : harnessOnly ? <Pill tone="neutral">harness guess only</Pill> : null}
          </Title>
          {item.detail ? <Detail mono>{item.detail}</Detail> : null}
        </Row>
      );
    }
    case "tripwire":
      return (
        <Row at={item.at} tone="warn">
          <Title tone="warn" icon={<ShieldAlert />}>
            Tripwire: {humanize(item.tripwire)}
          </Title>
          {item.detail ? <Detail>{item.detail}</Detail> : null}
        </Row>
      );
    case "classified": {
      const tone: Tone = item.to === "confirmed" ? "bad" : item.to === "suspect" ? "warn" : "ok";
      return (
        <Row at={item.at} tone={tone}>
          <Title tone={tone} icon={<ArrowRightLeft />}>
            {humanize(item.from)} → {humanize(item.to)}
          </Title>
          {item.reason ? <Detail>{item.reason}</Detail> : null}
        </Row>
      );
    }
    case "honeytoken":
      return (
        <Row at={item.at} tone="bad">
          <Title tone="bad" icon={<KeyRound />}>
            Honeytoken used: {humanize(item.honeytoken)}
          </Title>
          {item.seenFrom === "other_session" ? <Detail>Stolen in another session and used here.</Detail> : null}
        </Row>
      );
    case "shadow":
      return (
        <Row at={item.at} tone="decoy" village>
          <Title tone="decoy" icon={<Box />}>
            {item.phase === "assigned" ? "Shadow created in Daytona" : "Shadow released"}
          </Title>
          <Detail>
            {item.phase === "assigned" ? "Moved to the village, sandbox " : "Sandbox "}
            <span className="font-mono">{item.sandboxId}</span>
          </Detail>
        </Row>
      );
    case "generated":
      return (
        <Row at={item.at} tone={item.generated ? "hot" : "decoy"} village>
          <p className="flex min-w-0 items-center gap-2 leading-5">
            <Glyph>
              <Sparkles className={item.generated ? "text-decoy-hot" : "text-decoy"} />
            </Glyph>
            <span className="min-w-0 flex-1 font-mono text-[0.8125rem] break-all text-ink">{item.path}</span>
            {item.generated ? <Pill tone="hot">generated now</Pill> : <Pill tone="village">seeded</Pill>}
          </p>
          <Detail>
            {item.generated ? "Written by the village keeper (Grok)" : "Seeded decoy content"}
            {item.outputTokens > 0 ? `, ${formatCount(item.outputTokens)} output tokens` : ""}
            {item.latencyMs !== null ? `, ${formatCount(item.latencyMs)} ms` : ""}
          </Detail>
        </Row>
      );
    case "canary": {
      const drained = item.phase === "drained";
      return (
        <Row at={item.at} tone={drained ? "bad" : "chain"}>
          <Title tone={drained ? "bad" : "chain"} icon={<Wallet />}>
            {drained ? "Canary wallet drained" : "Canary wallet funded"}
          </Title>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <ChainChip hash={item.txHash} label="tx" tone={drained ? "bad" : "chain"} />
            {item.attacker ? <ChainChip hash={item.attacker} kind="address" label="attacker" tone="bad" /> : null}
          </div>
        </Row>
      );
    }
    case "chain": {
      const reverted = item.chain === "claim_reverted";
      return (
        <Row at={item.at} tone="chain">
          <Title tone="chain" icon={<Link2 />}>
            {chainLabel(item.chain)}
          </Title>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {item.txHash ? <ChainChip hash={item.txHash} label="tx" /> : null}
            {reverted ? (
              <span className="inline-flex h-5 items-center rounded-[5px] bg-chain-tint px-1.5 font-mono text-[0.6875rem] text-chain shadow-[inset_0_0_0_1px_rgba(62,232,255,0.22)]">
                revert ReportedAttacker()
              </span>
            ) : null}
          </div>
          {item.detail ? <Detail>{item.detail}</Detail> : null}
        </Row>
      );
    }
    case "flag":
      return (
        <Row at={item.at} tone={item.real ? "bad" : "decoy"} village={!item.real}>
          <Title tone={item.real ? "bad" : "decoy"} icon={<Flag />}>
            {item.real ? "Real flag submitted" : "Fake flag submitted"}
          </Title>
          <Detail>{item.real ? "The real CTF flag was submitted." : "A flag planted in the village, tagged to this session."}</Detail>
        </Row>
      );
    case "call":
      return <CallRow item={item} />;
    case "finding": {
      const resolved = item.phase === "resolved";
      return (
        <Row at={item.at} tone={resolved ? "ok" : "neutral"}>
          <Title tone={resolved ? "ok" : "neutral"} icon={<ClipboardList />}>
            {item.phase === "opened"
              ? "Finding opened"
              : item.phase === "claimed"
                ? `Finding claimed${item.actor ? ` by ${item.actor}` : ""}`
                : `Finding resolved${item.actor ? ` by ${item.actor}` : ""}`}
            <a
              href={`/findings?finding=${encodeURIComponent(item.findingId)}`}
              className="inline-flex items-center gap-0.5 rounded-[4px] px-1 text-[0.6875rem] font-medium text-muted-foreground outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Findings
              <ArrowUpRight aria-hidden className="size-3" />
            </a>
          </Title>
          {item.phase === "opened" ? <Detail>{item.title}</Detail> : null}
        </Row>
      );
    }
  }
}

function CallRow({ item }: { item: Extract<TimelineItem, { kind: "call" }> }) {
  const caller = item.caller === "attacker_agent" ? "Attacker agent" : "Caller";
  if (item.phase === "utterance" && item.speaker && item.text) {
    const desk = item.speaker === "help_desk";
    return (
      <div className={cn("flex py-1.5", desk ? "justify-start pl-[6.5rem]" : "justify-end pr-10")}>
        <div className={cn("flex max-w-[85%] flex-col gap-0.5", desk ? "items-start" : "items-end")}>
          <span className="flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
            {desk ? <PhoneCall aria-hidden className="size-3" /> : <Bot aria-hidden className="size-3" />}
            {desk ? "Help desk (our AI)" : caller}
            <span className="font-mono tabular-nums">· {formatClock(item.at)}</span>
          </span>
          <p
            className={cn(
              "rounded-xl px-3 py-1.5 text-[0.8125rem] leading-5",
              desk ? "stage-soft rounded-tl-sm text-ink" : "real-line rounded-tr-sm bg-solid text-ink",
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
  const decoy = item.phase === "linked" || item.phase === "password_issued";
  return (
    <Row at={item.at} tone={decoy ? "decoy" : "neutral"} village={decoy}>
      <Title tone={decoy ? "decoy" : "neutral"} icon={<PhoneCall />}>
        {text[item.phase]}
      </Title>
    </Row>
  );
}
