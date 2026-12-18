"use client";

import { ArrowRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type LaunchState = "queued" | "claimed" | "running" | "done" | "failed";
type Live = {
  launch: {
    launchId: string;
    state: LaunchState | string;
    requestedAt: number | null;
    startedAt: number | null;
    finishedAt: number | null;
    model?: string | null;
    usage: { inputTokens: number; outputTokens: number; costUsd: number | null; steps: number } | null;
  } | null;
  session: {
    tag: string;
    classification: "normal" | "suspect" | "confirmed";
    inVillage: boolean;
    canaryDrained: boolean;
    reported: boolean;
    chainTx: string | null;
    steps: { at: number; kind: string; reason: string }[];
    requests: { at: number; method: string; path: string; status: number; servedBy: "real" | "village" | "generated" }[];
  } | null;
};

const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/** The public live view of the latest real attacker run (GET /api/demo/live, sanitized, polled every 2 s). */
export function DemoLive({ targetHost }: { targetHost: string }) {
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const response = await fetch("/api/demo/live", { cache: "no-store" });
        if (response.status === 404) throw new Error("The live view is not switched on yet.");
        if (response.status === 429) throw new Error("Too many requests. The view resumes in a moment.");
        if (!response.ok) throw new Error(`The live view answered ${response.status}.`);
        const json = (await response.json()) as Live;
        if (!stopped) {
          setLive(json);
          setError(null);
        }
      } catch (caught) {
        if (!stopped) setError(caught instanceof Error ? caught.message : "Could not reach the live view.");
      } finally {
        if (!stopped) {
          setLoaded(true);
          timer = setTimeout(tick, 2000);
        }
      }
    };
    void tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const session = live?.session ?? null;
  const launch = live?.launch ?? null;
  const stages = useMemo(() => stagesOf(live), [live]);

  return (
    <main className="isolate flex flex-col">
      <section className="relative mx-auto w-full max-w-[1440px] px-5 pt-16 pb-10 sm:px-8 lg:pt-24">
        <div aria-hidden className="orb orb-village orb-front pointer-events-none absolute top-10 right-8 -z-10 hidden size-56 opacity-90 lg:block" />
        <h1 className="display max-w-[54rem] text-[clamp(2.5rem,5.2vw,4.75rem)]">
          Watch a <span className="accent-serif">real</span> AI agent attack a protected app
        </h1>
        <p className="mt-6 max-w-[44rem] text-[1.125rem] leading-[1.65] text-ink-2">
          Our own attacker, an AI agent in a container, red-teams <span className="font-mono text-[1rem]">{targetHost}</span>, an app
          behind Potemkin. This page reads the production system live: the agent&apos;s requests, the rules that fired, the decoy it
          was moved into and the ledger entry. Nothing here is replayed.
        </p>
      </section>

      <section className="mx-auto w-full max-w-[1440px] px-3 sm:px-8">
        <div className="paper flex flex-col gap-6 rounded-[28px] p-4 sm:p-6 lg:p-8">
          <dl className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="Target" value={<span className="font-mono">{targetHost}</span>} />
            <Fact label="Agent" value={launch?.model ?? (launch ? "Starting" : "Waiting for a run")} />
            <Fact label="Run" value={runLabel(launch)} />
            <Fact
              label="Agent usage"
              value={
                launch?.usage
                  ? `${launch.usage.steps} steps, ${(launch.usage.inputTokens + launch.usage.outputTokens).toLocaleString()} tokens${launch.usage.costUsd !== null ? `, $${launch.usage.costUsd.toFixed(3)}` : ""}`
                  : "Not reported yet"
              }
            />
          </dl>

          <ol className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="Where the agent is">
            {stages.map((stage) => (
              <li
                key={stage.label}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl border bg-card px-3.5 py-3 text-[0.875rem] transition-colors",
                  stage.done ? "border-ink text-ink" : "border-line text-muted-foreground",
                  stage.village && stage.done && "border-dashed border-decoy text-decoy",
                )}
              >
                <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", stage.done ? stage.dot : "bg-line-strong")} />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate font-medium">{stage.label}</span>
                  <span className="font-mono text-[0.6875rem] text-faint tabular-nums">{stage.at ? clock(stage.at) : stage.done ? "done" : "\u00a0"}</span>
                </span>
              </li>
            ))}
          </ol>

          {error && live ? (
            <p className="rounded-xl border border-line bg-card px-4 py-3 text-[0.9375rem] text-muted-foreground">
              {error} Showing the last state read.
            </p>
          ) : null}

          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <Panel title="What the agent did" hint={session ? `Session ${session.tag}` : undefined}>
              {session && session.requests.length > 0 ? (
                <ol className="flex flex-col">
                  {session.requests.map((request, index) => (
                    <li key={`${request.at}-${index}`} className="grid grid-cols-[4rem_2.75rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-1 py-2 last:border-b-0">
                      <time className="font-mono text-[0.75rem] text-faint tabular-nums">{clock(request.at)}</time>
                      <span className="font-mono text-[0.75rem] font-semibold text-ink-2">{request.method}</span>
                      <span className="truncate font-mono text-[0.8125rem] text-ink" title={request.path}>
                        {request.path}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-[0.75rem] text-muted-foreground tabular-nums">{request.status}</span>
                        <ServedBy value={request.servedBy} />
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <Empty loaded={loaded} launch={launch} error={live ? null : error} />
              )}
            </Panel>

            <Panel title="Why it was flagged" hint="Deterministic rules. The model never decides.">
              {session && session.steps.length > 0 ? (
                <ol className="flex flex-col gap-3">
                  {session.steps.map((step, index) => (
                    <li key={`${step.at}-${index}`} className="flex flex-col gap-0.5">
                      <p className="flex items-baseline gap-2 text-[0.875rem] font-medium text-ink">
                        {kindLabel(step.kind)}
                        <time className="font-mono text-[0.75rem] font-normal text-faint tabular-nums">{clock(step.at)}</time>
                      </p>
                      <p className="text-[0.8125rem] leading-5 text-muted-foreground">{step.reason}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-[0.875rem] text-muted-foreground">Nothing yet. Rules fire as the agent acts.</p>
              )}
              {session?.chainTx ? (
                <a
                  href={`https://testnet.snowtrace.io/tx/${session.chainTx}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 text-[0.875rem] font-medium text-chain underline-offset-4 hover:underline"
                >
                  The ThreatLedger transaction on Snowtrace <ExternalLink aria-hidden className="size-3.5" />
                </a>
              ) : null}
            </Panel>
          </div>
        </div>
      </section>

      <section className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-6 px-5 pt-16 pb-24 sm:px-8">
        <p className="max-w-[36rem] text-[1.0625rem] leading-[1.6] text-muted-foreground">
          Runs are started by the operator from the console, within a fixed budget, and only ever against our own target.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg" className="h-12 px-6 text-base">
            <Link href="/signup?next=/onboarding">
              Protect your app <ArrowRight aria-hidden />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="h-12 px-6 text-base">
            <Link href="/#how-it-works">How it works</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}

function stagesOf(live: Live | null) {
  const s = live?.session ?? null;
  // A stage's time: the first step of one of its kinds, or the classification change into it.
  const at = (kinds: string[], into?: RegExp) =>
    s?.steps.find((step) => kinds.some((k) => step.kind.includes(k)) || (into !== undefined && step.kind === "classified" && into.test(step.reason)))?.at ?? null;
  const first = s?.requests[0]?.at ?? null;
  return [
    { label: "Probing", done: Boolean(first), at: first, dot: "bg-ink" },
    { label: "Suspect", done: s?.classification === "suspect" || s?.classification === "confirmed", at: at(["suspect"], /\bsuspect\b(?!.*\bconfirmed\b)/i), dot: "bg-warn" },
    { label: "Confirmed", done: s?.classification === "confirmed", at: at(["honeytoken", "exploit"], /\bconfirmed\b/i), dot: "bg-bad" },
    { label: "In the village", done: Boolean(s?.inVillage), at: at(["village", "shadow"]), dot: "bg-decoy", village: true },
    { label: "Canary drained", done: Boolean(s?.canaryDrained), at: at(["canary", "drain"]), dot: "bg-bad" },
    { label: "On chain", done: Boolean(s?.reported), at: at(["report", "chain"]), dot: "bg-chain" },
  ];
}

function runLabel(launch: Live["launch"]): string {
  if (!launch) return "No run yet";
  const since = launch.startedAt ?? launch.requestedAt;
  const when = since ? ` at ${clock(since)}` : "";
  switch (launch.state) {
    case "queued":
    case "claimed":
      return `Starting${when}`;
    case "running":
      return `Running since ${since ? clock(since) : "now"}`;
    case "failed":
      return `Ended early${when}`;
    default:
      return `Finished${launch.finishedAt ? ` at ${clock(launch.finishedAt)}` : ""}`;
  }
}

function kindLabel(kind: string): string {
  const labels: Record<string, string> = {
    classified: "Classification changed",
    signal: "Signal",
    honeytoken_fired: "Planted key used",
    honeytoken_used: "Planted key used",
    exploit_payload: "Exploit payload sent",
    shadow: "Moved into the village",
    generated: "Grok wrote a page",
    canary_drained: "Canary wallet drained",
    reported: "Reported on chain",
  };
  return labels[kind] ?? kind.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
}

function ServedBy({ value }: { value: "real" | "village" | "generated" }) {
  if (value === "village") return <span className="rounded-[5px] border border-dashed border-decoy px-1.5 text-[0.6875rem] font-semibold text-decoy">village</span>;
  if (value === "generated") return <span className="rounded-[5px] bg-decoy-hot-tint px-1.5 text-[0.6875rem] font-semibold text-decoy-hot">generated now</span>;
  return <span className="rounded-[5px] border border-line px-1.5 text-[0.6875rem] font-semibold text-ink-2">real</span>;
}

function Empty({ loaded, launch, error }: { loaded: boolean; launch: Live["launch"]; error: string | null }) {
  const text = error
    ? error
    : !loaded
    ? "Connecting to the live system…"
    : !launch
      ? "No run today yet. When the operator starts one, it appears here as it happens."
      : launch.state === "failed"
        ? "The last run ended before it reached the target."
        : "The agent is starting. Its first requests appear here.";
  return <p className="px-1 py-6 text-[0.9375rem] text-muted-foreground">{text}</p>;
}

function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-2xl border border-line bg-card shadow-[var(--shadow-card)]">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-3.5">
        <h2 className="text-[0.9375rem] font-medium text-ink">{title}</h2>
        {hint ? <span className="text-[0.75rem] text-muted-foreground">{hint}</span> : null}
      </header>
      <div className="max-h-[30rem] overflow-y-auto px-5 py-4">{children}</div>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 bg-card px-4 py-3">
      <dt className="text-[0.75rem] text-muted-foreground">{label}</dt>
      <dd className="truncate text-[0.9375rem] font-medium text-ink">{value}</dd>
    </div>
  );
}
