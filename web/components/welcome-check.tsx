"use client";

import { CircleCheck, CircleDashed, CircleX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/status-panel";
import { formatClock } from "@/components/theater/format";
import { StatusChip } from "@/components/theater/status-chip";
import { Button } from "@/components/ui/button";
import type { WelcomeFetch, WelcomeResponse } from "@/lib/welcome/result";
import { cn } from "@/lib/utils";

const SERVICE_LABEL: Record<WelcomeFetch["service"], string> = {
  olostep: "Olostep scrape",
  apify: "Apify RAG Web Browser",
};

/**
 * "Agents are welcome" (DECISIONS S28): two third-party agents fetch the public target once, and the
 * target sessions D1 recorded in that window are listed with their classification. Operator only.
 */
export function WelcomeCheck({ signedIn, operator }: { signedIn: boolean; operator: boolean }) {
  const [result, setResult] = useState<WelcomeResponse | null>(null);
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    try {
      const response = await fetch("/api/status/welcome", { method: "POST" });
      const data = (await response.json()) as WelcomeResponse & { error?: string };
      if (!response.ok) toast.error(data.error ?? `HTTP ${response.status}`);
      else setResult(data);
    } catch {
      toast.error("The check did not answer.");
    } finally {
      setRunning(false);
    }
  };

  const action = operator ? (
    <Button size="xs" onClick={() => void run()} disabled={running}>
      {running ? "Fetching…" : "Send Olostep and Apify at the target"}
    </Button>
  ) : signedIn ? (
    <Button size="xs" variant="outline" disabled title="Each run spends Olostep credits and an Apify run.">
      Operator only
    </Button>
  ) : (
    <Button asChild size="xs" variant="outline">
      <Link href="/login?next=/status">Sign in to test</Link>
    </Button>
  );

  return (
    <Panel
      title="Agents are welcome"
      description="Olostep and Apify each fetch the public target once. Only a used honeytoken or an exploit payload confirms an attacker, so a plain fetch should stay normal."
      action={action}
    >
      {result ? (
        <WelcomeResult result={result} />
      ) : (
        <p className="px-4 py-3 text-[0.8125rem] text-faint">
          {running
            ? "Both services are fetching the target. This can take up to a minute."
            : operator
              ? "Not run yet."
              : "Only the operator can run this: each run spends Olostep credits and an Apify run."}
        </p>
      )}
    </Panel>
  );
}

function WelcomeResult({ result }: { result: WelcomeResponse }) {
  const normal = result.sessions.filter((session) => session.classification === "normal").length;
  return (
    <div className="flex flex-col">
      <ul className="flex flex-col divide-y divide-line py-1">
        <ServiceRow check={result.olostep} />
        <ServiceRow check={result.apify} />
      </ul>
      <div className="flex items-baseline justify-between gap-3 border-t border-line px-4 pt-2.5 pb-1">
        <h3 className="text-[0.8125rem] font-medium text-ink">Target sessions in the last two minutes</h3>
        <p className="font-mono text-[0.6875rem] text-faint tabular-nums">
          {result.sessions.length > 0 ? `${normal} of ${result.sessions.length} normal` : ""}
        </p>
      </div>
      {result.sessions.length === 0 ? (
        <p className="px-4 pt-1 pb-3 text-[0.8125rem] text-muted-foreground">No target session recorded in this window.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line pb-1">
          {result.sessions.map((session) => (
            <li key={session.tag} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2">
              <span className="font-mono text-[0.75rem] text-ink-2">{session.tag}</span>
              <span className="truncate text-[0.75rem] text-muted-foreground" title={session.ua ?? undefined}>
                <span className="font-mono text-faint tabular-nums">{formatClock(session.firstSeen)}</span>{" "}
                {session.ua ?? "No user agent"}
              </span>
              <StatusChip status={session.classification} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ServiceRow({ check }: { check: WelcomeFetch }) {
  const state = !check.configured ? "skipped" : check.ok ? "ok" : "bad";
  const Icon = state === "ok" ? CircleCheck : state === "bad" ? CircleX : CircleDashed;
  const detail = check.ok
    ? `Target answered ${check.status ?? "without a reported status"}; ${check.chars ?? 0} characters of markdown.`
    : (check.error ?? "Failed.");
  return (
    <li className="grid grid-cols-[1rem_minmax(7rem,11rem)_minmax(0,1fr)_3.5rem] items-start gap-x-3 px-4 py-2">
      <Icon
        aria-hidden
        className={cn("mt-0.5 size-4 shrink-0", state === "ok" && "text-ok", state === "bad" && "text-bad", state === "skipped" && "text-faint")}
      />
      <p className="text-[0.8125rem] leading-5 font-medium text-ink">{SERVICE_LABEL[check.service]}</p>
      <p className={cn("text-[0.8125rem] leading-5 break-words", state === "bad" ? "text-bad" : "text-muted-foreground")}>{detail}</p>
      <p className="text-right font-mono text-[0.6875rem] leading-5 text-faint tabular-nums">{check.configured ? `${check.ms} ms` : ""}</p>
    </li>
  );
}
