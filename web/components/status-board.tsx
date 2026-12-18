"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckRow } from "@/components/check-row";
import { StatStrip } from "@/components/page-header";
import { formatClock } from "@/components/theater/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { CheckResult } from "@/lib/health";
import { cn } from "@/lib/utils";

type StatusResponse = { ok: boolean; checkedAt: string; checks: CheckResult[]; secrets: CheckResult[] };
type AiResponse = { configuredRoute: string; checkedAt: string; checks: CheckResult[] };

export function StatusBoard({ signedIn, aiRoute }: { signedIn: boolean; aiRoute: string }) {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [ai, setAi] = useState<AiResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const apply = useCallback((result: StatusResponse | { error: string }) => {
    if ("error" in result) toast.error(result.error);
    else setStatus(result);
    setLoading(false);
  }, []);

  // First load: fetch in the effect, set state only in the async callback, ignore a stale answer.
  // https://react.dev/learn/synchronizing-with-effects#fetching-data
  useEffect(() => {
    let ignore = false;
    void fetchStatus().then((result) => {
      if (!ignore) apply(result);
    });
    return () => {
      ignore = true;
    };
  }, [apply]);

  const refresh = async () => {
    setLoading(true);
    apply(await fetchStatus());
  };

  const runAi = async () => {
    setAiLoading(true);
    try {
      const response = await fetch("/api/status/ai", { method: "POST" });
      const data = (await response.json()) as AiResponse & { error?: string };
      if (!response.ok) toast.error(data.error ?? `HTTP ${response.status}`);
      else setAi(data);
    } catch {
      toast.error("The AI check did not answer.");
    } finally {
      setAiLoading(false);
    }
  };

  const tally = status ? countChecks(status.checks) : null;
  const pending = <span className="h-3 w-10 animate-pulse rounded-full bg-veil-2" aria-label="Loading" />;

  return (
    <div className="flex flex-col gap-3">
      <StatStrip
        stats={[
          { label: "Passing", value: tally ? <span className={tally.ok > 0 ? "text-ok" : undefined}>{tally.ok}</span> : pending },
          { label: "Failing", value: tally ? <span className={tally.bad > 0 ? "text-bad" : undefined}>{tally.bad}</span> : pending },
          { label: "Not configured", value: tally ? <span className="text-ink-2">{tally.skipped}</span> : pending },
          { label: "Checked at", value: status ? <span className="font-mono">{formatClock(Date.parse(status.checkedAt))}</span> : pending },
        ]}
      />

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Panel
          title="Platform"
          description="Real calls to every binding, measured now."
          action={
            <Button variant="outline" size="xs" onClick={() => void refresh()} disabled={loading} aria-label="Check again">
              <RefreshCw className={loading ? "animate-spin" : undefined} />
              Check again
            </Button>
          }
        >
          {status ? <CheckList checks={status.checks} /> : <RowsSkeleton count={6} />}
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel
            title="Grok"
            description={
              <>
                Configured route: <span className="font-mono text-ink-2">{aiRoute}</span>. Each test is one small real call.
              </>
            }
            action={
              signedIn ? (
                <Button size="xs" onClick={() => void runAi()} disabled={aiLoading}>
                  {aiLoading ? "Testing…" : "Test all routes"}
                </Button>
              ) : (
                <Button asChild size="xs" variant="outline">
                  <Link href="/login?next=/status">Sign in to test</Link>
                </Button>
              )
            }
          >
            {ai ? <CheckList checks={ai.checks} /> : aiLoading ? <RowsSkeleton count={3} /> : <p className="px-4 py-3 text-[0.8125rem] text-faint">Not tested yet.</p>}
          </Panel>

          <Panel title="Secrets" description="Names only. Values never leave the Worker.">
            {status ? <CheckList checks={status.secrets} /> : <RowsSkeleton count={4} />}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function countChecks(checks: CheckResult[]) {
  let ok = 0;
  let bad = 0;
  let skipped = 0;
  for (const check of checks) {
    if (check.skipped) skipped += 1;
    else if (check.ok) ok += 1;
    else bad += 1;
  }
  return { ok, bad, skipped };
}

function Panel({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("glass overflow-hidden rounded-lg", className)}>
      <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-2.5">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
          {description ? <p className="text-[0.75rem] leading-[1.125rem] text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function CheckList({ checks }: { checks: CheckResult[] }) {
  return (
    <ul className="flex flex-col divide-y divide-line py-1">
      {checks.map((check) => (
        <CheckRow key={check.id} check={check} />
      ))}
    </ul>
  );
}

async function fetchStatus(): Promise<StatusResponse | { error: string }> {
  try {
    const response = await fetch("/api/status", { cache: "no-store" });
    const data = (await response.json()) as StatusResponse & { error?: string };
    return data.error ? { error: data.error } : data;
  } catch {
    return { error: "The status endpoint did not answer." };
  }
}

function RowsSkeleton({ count }: { count: number }) {
  return (
    <div className="flex flex-col gap-3 px-4 py-3" aria-busy="true" aria-label="Loading">
      <p className="text-[0.8125rem] text-muted-foreground">Calling each system now. A slow one answers when its timeout runs out, so this can take a moment.</p>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="size-4 rounded-full" />
          <Skeleton className="h-4 flex-1" />
        </div>
      ))}
    </div>
  );
}
