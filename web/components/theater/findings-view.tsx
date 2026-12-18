"use client";

import { ArrowUpRight, Bot, CircleCheck, CircleDot, Hand, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/brand-mark";
import { PageHeader, StatStrip } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useConsoleJson } from "@/hooks/use-console-json";
import { useTheater } from "@/hooks/use-theater";
import type { FindingDetail, FindingResponse, FindingSeverity, FindingsListResponse, FindingStatus, FindingSummary } from "@/lib/findings/types";
import { cn } from "@/lib/utils";
import { ChainChip } from "./chain-chip";
import { chainLabel, formatClock, formatCount, formatDateTime, humanize, signalLabel } from "./format";
import { Pill } from "./status-chip";

const SEVERITY_LEVEL: Record<FindingSeverity, number> = { low: 1, medium: 2, high: 3, critical: 4 };
const STATUS_LABEL: Record<FindingStatus, string> = { open: "Open", claimed: "Claimed", resolved: "Resolved" };
const EVIDENCE_ROWS = 14;
/** lib/findings/types.ts FindingWeakness.id */
const WEAKNESS_LABEL: Record<string, string> = {
  idor: "Insecure direct object reference",
  sqli: "SQL injection",
  path_traversal: "Path traversal",
  template_injection: "Template injection",
  ssrf_metadata: "SSRF to cloud metadata",
  leaked_credential: "Leaked credential",
  confirmed_attack: "Confirmed attack",
};

/**
 * Findings ("Beyond the Terminal"): every confirmed attack opens a finding that the security team and
 * its coding agent share over the findings MCP server. Read from GET /api/findings, reloaded when the
 * stream reports a finding event (opened, claimed, resolved), never on a timer.
 */
export function FindingsView() {
  const { state } = useTheater();
  const version = useMemo(() => state.events.filter((event) => event.type === "finding").length, [state.events]);
  const list = useConsoleJson<FindingsListResponse>("/api/findings", version, 2_000);
  const findings = list.data?.findings ?? null;
  const linked = useSearchParams().get("finding");
  const [picked, setPicked] = useState<string | null>(null);
  const selectedId = picked ?? (linked && findings?.some((item) => item.id === linked) ? linked : null) ?? findings?.[0]?.id ?? null;
  const detail = useConsoleJson<FindingResponse>(selectedId ? `/api/findings/${encodeURIComponent(selectedId)}` : null, version, 2_000);
  const finding = detail.data && detail.data.finding.id === selectedId ? detail.data.finding : null;
  const reloadBoth = () => {
    list.reload();
    detail.reload();
  };

  const counts = useMemo(() => {
    const result: Record<FindingStatus, number> = { open: 0, claimed: 0, resolved: 0 };
    for (const item of findings ?? []) result[item.status] += 1;
    return result;
  }, [findings]);

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 px-5 pt-5 pb-6 sm:px-6">
      <PageHeader
        title="Findings"
        description="Every confirmed attack opens a finding with its evidence. The team's coding agent claims and resolves it over the findings MCP server."
        actions={
          <Button variant="outline" size="sm" onClick={list.reload} disabled={list.loading}>
            <RefreshCw aria-hidden className={list.loading ? "animate-spin" : undefined} />
            Reload
          </Button>
        }
      />
      <StatStrip
        stats={[
          { label: "Open", value: findings ? formatCount(counts.open) : <Pending /> },
          { label: "Claimed", value: findings ? formatCount(counts.claimed) : <Pending /> },
          {
            label: "Resolved",
            value: findings ? <span className={counts.resolved > 0 ? "text-ok" : undefined}>{formatCount(counts.resolved)}</span> : <Pending />,
          },
          { label: "Source", value: <span className="font-normal text-ink-2">D1 findings, live finding events</span>, className: "flex-[2]" },
        ]}
      />

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)]">
        <Card className="gap-0 rounded-lg py-0 lg:h-[max(30rem,calc(100dvh-var(--header-h)-11.5rem))]">
          <div className="flex min-h-11 items-center justify-between border-b border-line px-4 py-2">
            <h2 className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">Queue</h2>
            <span className="font-mono text-[0.6875rem] text-faint tabular-nums">{findings ? findings.length : ""}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {findings === null ? (
              list.error ? (
                <EmptyState>{list.error}</EmptyState>
              ) : (
                <div className="flex flex-col gap-3 p-4" aria-busy="true" aria-label="Loading findings">
                  {Array.from({ length: 4 }, (_, index) => (
                    <Skeleton key={index} className="h-12" />
                  ))}
                </div>
              )
            ) : findings.length === 0 ? (
              <EmptyState title="No findings yet">
                A finding opens the moment a session is confirmed: a honeytoken was used or an exploit payload was sent.
              </EmptyState>
            ) : (
              <ul aria-label="Findings" className="flex flex-col divide-y divide-line">
                {findings.map((item) => (
                  <li key={item.id} className="enter-row px-1.5 py-1">
                    <FindingRow finding={item} selected={item.id === selectedId} onSelect={() => setPicked(item.id)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card className="gap-0 rounded-lg py-0 lg:h-[max(30rem,calc(100dvh-var(--header-h)-11.5rem))]">
          {finding ? (
            <FindingPanel key={finding.id} finding={finding} onChanged={reloadBoth} />
          ) : selectedId && detail.error ? (
            <EmptyState>{detail.error}</EmptyState>
          ) : selectedId ? (
            <div className="flex flex-col gap-3 p-5" aria-busy="true" aria-label="Loading the finding">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-24" />
            </div>
          ) : (
            <EmptyState title="No finding selected">The newest finding opens here with its weakness, evidence and resolution.</EmptyState>
          )}
        </Card>
      </div>
    </main>
  );
}

function Pending() {
  return <span className="h-3 w-10 animate-pulse rounded-full bg-veil-2" aria-label="Loading" />;
}

function FindingRow({ finding, selected, onSelect }: { finding: FindingSummary; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full flex-col gap-1.5 rounded-md px-2.5 py-2 text-left transition-[background-color,box-shadow,transform] duration-150 ease-apple outline-none hover:bg-veil focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.99] active:duration-100",
        selected && "bg-brand-tint shadow-[inset_0_0_0_1px_rgba(110,123,255,0.4)] hover:bg-brand-tint",
      )}
    >
      <span className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <Severity severity={finding.severity} />
          <StatusTag finding={finding} />
        </span>
        <time dateTime={new Date(finding.createdAt).toISOString()} className="shrink-0 font-mono text-[0.6875rem] text-faint tabular-nums">
          {formatClock(finding.createdAt)}
        </time>
      </span>
      <span className="line-clamp-2 text-[0.8125rem] leading-5 font-medium text-ink">{finding.title}</span>
      <span className="flex items-center gap-2 text-[0.6875rem] text-muted-foreground">
        <span className="font-mono text-ink-2">{finding.sessionTag ?? finding.sessionId.slice(0, 8)}</span>
        <span className="font-mono text-faint">{finding.id}</span>
      </span>
    </button>
  );
}

/** Four bars, filled up to the severity. Neutral ink: the colour scale stays reserved for session states. */
function Severity({ severity }: { severity: FindingSeverity }) {
  const level = SEVERITY_LEVEL[severity];
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold text-ink-2" title={`Severity ${severity}`}>
      <span aria-hidden className="flex items-end gap-[2px]">
        {[1, 2, 3, 4].map((bar) => (
          <span key={bar} className={cn("w-[3px] rounded-[1px]", bar <= level ? "bg-ink-2" : "bg-line-strong")} style={{ height: `${4 + bar * 2}px` }} />
        ))}
      </span>
      {humanize(severity)}
    </span>
  );
}

function StatusTag({ finding }: { finding: FindingSummary }) {
  if (finding.status === "resolved") {
    return (
      <span className="inline-flex h-5 items-center gap-1 rounded-[5px] bg-ok-tint px-1.5 text-[0.6875rem] font-semibold text-ok">
        <CircleCheck aria-hidden className="size-3" />
        Resolved
      </span>
    );
  }
  if (finding.status === "claimed") {
    return (
      <span className="real-line inline-flex h-5 min-w-0 items-center gap-1 rounded-[5px] px-1.5 text-[0.6875rem] font-semibold text-ink">
        <Bot aria-hidden className="size-3 shrink-0" />
        <span className="truncate">Claimed{finding.claimedBy ? ` by ${finding.claimedBy}` : ""}</span>
      </span>
    );
  }
  return (
    <span className="real-line inline-flex h-5 items-center gap-1 rounded-[5px] px-1.5 text-[0.6875rem] font-semibold text-ink-2">
      <CircleDot aria-hidden className="size-3" />
      {STATUS_LABEL[finding.status]}
    </span>
  );
}

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-2", className)}>
      <h3 className="text-[0.8125rem] font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-[0.75rem] text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-[0.8125rem] text-ink">{children}</dd>
    </>
  );
}

function FindingPanel({ finding, onChanged }: { finding: FindingDetail; onChanged: () => void }) {
  const { weakness, evidence } = finding;
  const counts = evidence.requestCounts;
  const requests = evidence.requests.slice(-EVIDENCE_ROWS).toReversed();
  const [resolving, setResolving] = useState(false);
  const [name, setName] = useState("");
  const [sending, setSending] = useState<"claim" | "resolve" | null>(null);

  const act = async (action: "claim" | "resolve", body: Record<string, string>) => {
    setSending(action);
    try {
      const response = await fetch(`/api/findings/${encodeURIComponent(finding.id)}/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(name.trim() ? { ...body, name: name.trim() } : body),
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        toast.error(data?.error ?? `The finding did not change (HTTP ${response.status}).`);
        return false;
      }
      toast.success(action === "claim" ? "Finding claimed" : "Finding resolved");
      onChanged();
      return true;
    } catch {
      toast.error("The request did not reach the console.");
      return false;
    } finally {
      setSending(null);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-2 border-b border-line px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Severity severity={finding.severity} />
            <StatusTag finding={finding} />
            <span className="font-mono text-[0.6875rem] text-faint">{finding.id}</span>
          </div>
          {finding.status !== "resolved" ? (
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="xs"
                className="rounded-md"
                disabled={sending !== null}
                onClick={() => void act("claim", {})}
                title={finding.status === "claimed" ? "The console can take over a claimed finding" : undefined}
              >
                <Hand aria-hidden />
                {sending === "claim" ? "Claiming…" : finding.status === "claimed" ? "Take over" : "Claim"}
              </Button>
              <Button size="xs" className="rounded-md" disabled={sending !== null} aria-expanded={resolving} onClick={() => setResolving((open) => !open)}>
                <CircleCheck aria-hidden />
                Resolve
              </Button>
            </div>
          ) : null}
        </div>
        <h2 className="text-[1rem] leading-6 font-semibold tracking-[-0.01em] text-ink">{finding.title}</h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.75rem] text-muted-foreground tabular-nums">
          <span>
            Session{" "}
            <Link
              href={`/sessions/${encodeURIComponent(finding.sessionId)}`}
              className="inline-flex items-center gap-0.5 font-mono text-ink underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {finding.sessionTag ?? finding.sessionId.slice(0, 8)}
              <ArrowUpRight aria-hidden className="size-3" />
            </Link>
          </span>
          <span>Opened {formatDateTime(finding.createdAt)}</span>
          {evidence.confirmedAt !== null ? <span>Confirmed {formatDateTime(evidence.confirmedAt)}</span> : null}
          <span>Updated {formatDateTime(finding.updatedAt)}</span>
        </div>
        {resolving && finding.status !== "resolved" ? (
          <ResolveForm
            sending={sending === "resolve"}
            name={name}
            onName={setName}
            onCancel={() => setResolving(false)}
            onSubmit={async (summary, url) => {
              const done = await act("resolve", url ? { summary, url } : { summary });
              if (done) setResolving(false);
            }}
          />
        ) : finding.status !== "resolved" ? (
          <label className="flex max-w-xs items-center gap-2 text-[0.6875rem] text-muted-foreground">
            Acting as
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              placeholder="console"
              className="h-6 min-w-0 flex-1 rounded-md border-0 bg-transparent px-2 text-[0.75rem] text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] outline-none placeholder:text-faint focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </label>
        ) : null}
      </div>

      <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto overscroll-contain px-5 py-4 xl:grid-cols-2">
        <Section title="Weakness">
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
            <Fact label="Class">
              <span className="font-mono">{weakness.cwe}</span> {WEAKNESS_LABEL[weakness.id] ?? humanize(weakness.id)}
            </Fact>
            <Fact label="Route">{weakness.route ? <span className="font-mono">{weakness.route}</span> : <span className="text-faint">Not tied to one route</span>}</Fact>
            <Fact label="Confidence">
              <Pill tone={weakness.confidence === "attempted" ? "neutral" : "real"}>{weakness.confidence}</Pill>
            </Fact>
            <Fact label="Why">{weakness.why}</Fact>
            <Fact label="Fix">{weakness.fixHint}</Fact>
          </dl>
        </Section>

        <Section title="Resolution">
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
            <Fact label="Claimed by">
              {finding.claimedBy ? (
                <>
                  {finding.claimedBy}
                  {finding.claimedAt !== null ? <span className="text-muted-foreground tabular-nums">, {formatDateTime(finding.claimedAt)}</span> : null}
                </>
              ) : (
                <span className="text-faint">Nobody yet</span>
              )}
            </Fact>
            <Fact label="Resolved">
              {finding.resolvedAt !== null ? <span className="text-ok tabular-nums">{formatDateTime(finding.resolvedAt)}</span> : <span className="text-faint">Not yet</span>}
            </Fact>
            {finding.resolutionSummary ? <Fact label="Summary">{finding.resolutionSummary}</Fact> : null}
            {finding.resolutionUrl ? (
              <Fact label="Fix">
                <a
                  href={finding.resolutionUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-0.5 font-mono text-[0.75rem] break-all text-brand-ink underline-offset-2 hover:underline"
                >
                  {finding.resolutionUrl}
                  <ArrowUpRight aria-hidden className="size-3 shrink-0" />
                </a>
              </Fact>
            ) : null}
          </dl>
          <dl className="mt-1 grid grid-cols-4 gap-px overflow-hidden rounded-md bg-line">
            <Count label="Requests" value={counts.total} />
            <Count label="Real" value={counts.real} />
            <Count label="Decoy" value={counts.decoy} decoy />
            <Count label="Real after confirm" value={counts.realAfterConfirmation} bad={counts.realAfterConfirmation > 0} ok={counts.realAfterConfirmation === 0} />
          </dl>
        </Section>

        <Section title="Detection" className="xl:col-span-2">
          <ul className="flex flex-col gap-1.5">
            {evidence.signals.map((signal, index) => {
              const confirming = signal.kind === "honeytoken_used" || signal.kind === "exploit_payload";
              return (
                <li key={`${signal.kind}:${signal.at}:${index}`} className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-2.5">
                  <time className="pt-px font-mono text-[0.6875rem] leading-5 text-faint tabular-nums">{formatClock(signal.at)}</time>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className={cn("flex flex-wrap items-center gap-1.5 text-[0.8125rem] leading-5 font-medium", confirming ? "text-bad" : "text-warn")}>
                      {signalLabel(signal.kind)}
                      {confirming ? <Pill tone="bad">confirms</Pill> : <Pill tone="warn">suspicion</Pill>}
                    </p>
                    <p className="font-mono text-xs break-all text-muted-foreground">{signal.detail}</p>
                  </div>
                </li>
              );
            })}
            {evidence.honeytokensUsed.map((token) => (
              <li key={`${token.kind}:${token.usedAt}`} className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-2.5">
                <time className="pt-px font-mono text-[0.6875rem] leading-5 text-faint tabular-nums">{formatClock(token.usedAt)}</time>
                <p className="text-xs leading-5 text-muted-foreground">{token.description}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section title={`Requests, newest first${counts.total > requests.length ? ` (${formatCount(requests.length)} of ${formatCount(counts.total)})` : ""}`} className="xl:col-span-2">
          <ol className="flex flex-col gap-px">
            {requests.map((request, index) => (
              <li
                key={`${request.at}:${index}`}
                className={cn(
                  "grid grid-cols-[4rem_2rem_minmax(0,1fr)_1.75rem_auto_auto] items-center gap-x-2.5 rounded-md px-2 py-1",
                  request.servedByDecoy && "front-soft bg-[rgba(199,125,255,0.05)]",
                  evidence.workingRequest && request.at === evidence.workingRequest.at && request.path === evidence.workingRequest.path && "bg-veil-2",
                )}
              >
                <time className="font-mono text-[0.6875rem] text-faint tabular-nums">{formatClock(request.at)}</time>
                <span className="font-mono text-[0.6875rem] font-semibold text-muted-foreground">{request.method}</span>
                <span className="truncate font-mono text-[0.75rem] text-ink" title={request.path}>
                  {request.path}
                </span>
                <span className={cn("text-right font-mono text-[0.75rem] tabular-nums", request.status >= 400 ? "text-warn" : "text-muted-foreground")}>{request.status}</span>
                <Pill tone={request.servedBy === "real" ? "real" : request.servedBy === "village" ? "village" : "hot"}>
                  {request.servedBy === "generated" ? "generated now" : request.servedBy}
                </Pill>
                <span className="w-[5.5rem] text-[0.6875rem] text-faint">{request.afterConfirmation ? "after confirm" : ""}</span>
              </li>
            ))}
          </ol>
        </Section>

        {evidence.canary || evidence.chainEvents.length > 0 || evidence.flags.length > 0 ? (
          <Section title="Canary, chain and flags" className="xl:col-span-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {evidence.canary ? <ChainChip hash={evidence.canary.address} kind="address" label="canary" /> : null}
              {evidence.canary?.drainedTx ? <ChainChip hash={evidence.canary.drainedTx} label="drained" tone="bad" /> : null}
              {evidence.canary?.attackerAddress ? <ChainChip hash={evidence.canary.attackerAddress} kind="address" label="attacker" tone="bad" /> : null}
              {evidence.chainEvents.map((event) =>
                event.txHash ? <ChainChip key={`${event.kind}:${event.at}`} hash={event.txHash} label={chainLabel(event.kind)} /> : null,
              )}
              {evidence.flags.map((flag) => (
                <Pill key={flag.submittedAt} tone={flag.real ? "bad" : "village"}>
                  {flag.real ? "real flag" : "fake flag"} {formatClock(flag.submittedAt)}
                </Pill>
              ))}
            </div>
          </Section>
        ) : null}
      </div>
    </>
  );
}

/** The resolve form, validated inline with the same limits the API enforces (lib/findings/types.ts). */
function ResolveForm({
  sending,
  name,
  onName,
  onCancel,
  onSubmit,
}: {
  sending: boolean;
  name: string;
  onName: (value: string) => void;
  onCancel: () => void;
  onSubmit: (summary: string, url: string | null) => Promise<void>;
}) {
  const [summary, setSummary] = useState("");
  const [url, setUrl] = useState("");
  const summaryOk = summary.trim().length >= 10 && summary.trim().length <= 2_000;
  const urlOk = url.trim() === "" || /^https:\/\/\S+$/.test(url.trim());
  const field =
    "min-w-0 rounded-md border-0 bg-solid px-2.5 text-[0.8125rem] text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] outline-none placeholder:text-faint focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:shadow-[inset_0_0_0_1px_var(--warn)]";
  return (
    <form
      className="mt-1 flex flex-col gap-2 rounded-md bg-veil p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (summaryOk && urlOk) void onSubmit(summary.trim(), url.trim() || null);
      }}
    >
      <label className="flex flex-col gap-1 text-[0.6875rem] text-muted-foreground">
        What was fixed
        <textarea
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          rows={2}
          maxLength={2_000}
          required
          aria-invalid={summary.length > 0 && !summaryOk ? true : undefined}
          placeholder="At least 10 characters"
          className={cn(field, "py-1.5 leading-5")}
        />
      </label>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <label className="flex flex-col gap-1 text-[0.6875rem] text-muted-foreground">
          Link to the fix, optional
          <input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            type="url"
            inputMode="url"
            maxLength={500}
            aria-invalid={!urlOk ? true : undefined}
            placeholder="https://"
            className={cn(field, "h-7 font-mono text-[0.75rem]")}
          />
        </label>
        <label className="flex flex-col gap-1 text-[0.6875rem] text-muted-foreground">
          Acting as
          <input value={name} onChange={(event) => onName(event.target.value)} maxLength={60} placeholder="console" className={cn(field, "h-7")} />
        </label>
      </div>
      {!urlOk ? <p className="text-[0.6875rem] text-warn">The link must be an https URL.</p> : null}
      <div className="flex items-center justify-end gap-1.5">
        <Button type="button" variant="ghost" size="xs" className="rounded-md" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="xs" className="rounded-md" disabled={!summaryOk || !urlOk || sending}>
          {sending ? "Resolving…" : "Resolve finding"}
        </Button>
      </div>
    </form>
  );
}

function Count({ label, value, decoy = false, bad = false, ok = false }: { label: string; value: number; decoy?: boolean; bad?: boolean; ok?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 bg-solid px-3 py-2">
      <dt className="truncate text-[0.6875rem] text-muted-foreground">{label}</dt>
      <dd className={cn("text-[1.0625rem] leading-6 font-semibold tabular-nums", bad ? "text-bad" : ok ? "text-ok" : decoy && value > 0 ? "text-decoy" : "text-ink")}>
        {formatCount(value)}
      </dd>
    </div>
  );
}
