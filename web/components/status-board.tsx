"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckRow } from "@/components/check-row";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { CheckResult } from "@/lib/health";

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

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="text-lg">Platform</CardTitle>
            <CardDescription>Real calls to every binding, measured now.</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading} aria-label="Check again">
            <RefreshCw className={loading ? "animate-spin" : undefined} />
            Check again
          </Button>
        </CardHeader>
        <CardContent>
          {status ? (
            <ul className="flex flex-col divide-y divide-line">
              {status.checks.map((check) => (
                <CheckRow key={check.id} check={check} />
              ))}
            </ul>
          ) : (
            <RowsSkeleton count={4} />
          )}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <CardTitle className="text-lg">Grok</CardTitle>
              <CardDescription>
                Configured route: <span className="font-mono text-foreground">{aiRoute}</span>. Each test is one small real call.
              </CardDescription>
            </div>
            {signedIn ? (
              <Button size="sm" onClick={() => void runAi()} disabled={aiLoading}>
                {aiLoading ? "Testing…" : "Test all routes"}
              </Button>
            ) : (
              <Button asChild size="sm" variant="outline">
                <Link href="/login?next=/status">Sign in to test</Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {ai ? (
              <ul className="flex flex-col divide-y divide-line">
                {ai.checks.map((check) => (
                  <CheckRow key={check.id} check={check} />
                ))}
              </ul>
            ) : aiLoading ? (
              <RowsSkeleton count={3} />
            ) : (
              <p className="text-sm text-muted-foreground">Not tested yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Secrets</CardTitle>
            <CardDescription>Names only. Values never leave the Worker.</CardDescription>
          </CardHeader>
          <CardContent>
            {status ? (
              <ul className="flex flex-col divide-y divide-line">
                {status.secrets.map((row) => (
                  <CheckRow key={row.id} check={{ ...row, label: row.label }} />
                ))}
              </ul>
            ) : (
              <RowsSkeleton count={3} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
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
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="size-5 rounded-full" />
          <Skeleton className="h-4 flex-1" />
        </div>
      ))}
    </div>
  );
}
