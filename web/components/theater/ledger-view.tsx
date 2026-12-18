"use client";

import { RefreshCw } from "lucide-react";
import { useMemo } from "react";
import { EmptyState } from "@/components/brand-mark";
import { PageHeader, StatStrip } from "@/components/page-header";
import { Term } from "@/components/term";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useConsoleJson } from "@/hooks/use-console-json";
import { useTheater } from "@/hooks/use-theater";
import type { LedgerResponse } from "@/lib/types";
import { ChainChip } from "./chain-chip";
import { formatCount, formatDateTime, shortHash } from "./format";

/** GET /api/ledger plus the extras it sends beyond LedgerResponse (requested as contract fields). */
type LedgerReport = LedgerResponse["reports"][number] & { label?: string };
type LedgerBody = {
  contract: LedgerResponse["contract"];
  reports: LedgerReport[];
  reporters?: { address: string; label: string }[];
};

/**
 * The ThreatLedger on Avalanche Fuji: every reported attacker wallet with its evidence hash, read
 * from the chain. Reloads when the stream reports a chain event, never on a timer.
 */
export function LedgerView() {
  const { state } = useTheater();
  const chainVersion = useMemo(() => state.events.filter((event) => event.type === "chain").length, [state.events]);
  const ledger = useConsoleJson<LedgerBody>("/api/ledger", chainVersion, 5_000);
  const data = ledger.data;

  const reporters = useMemo(() => {
    const byAddress = new Map<string, { address: string; label: string; reports: number }>();
    for (const reporter of data?.reporters ?? []) byAddress.set(reporter.address.toLowerCase(), { ...reporter, reports: 0 });
    for (const report of data?.reports ?? []) {
      const key = report.reporter.toLowerCase();
      const entry = byAddress.get(key) ?? { address: report.reporter, label: report.reporterLabel, reports: 0 };
      entry.reports += 1;
      if (!entry.label) entry.label = report.reporterLabel;
      byAddress.set(key, entry);
    }
    return [...byAddress.values()];
  }, [data]);

  const pending = ledger.error ? (
    <span className="font-normal text-faint" title={ledger.error}>
      n/a
    </span>
  ) : (
    <span className="h-3 w-10 animate-pulse rounded-full bg-veil-2" aria-label="Loading" />
  );

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-5 pt-8 pb-12 sm:px-8">
      <PageHeader
        title="Ledger"
        description={
          <>
            Attacker wallets reported to the <Term term="threatLedger">ThreatLedger</Term> contract on the Avalanche Fuji testnet, each one found by a
            drained <Term term="canary">canary</Term>. Any company or contract can check this list.
          </>
        }
        actions={
          <Button variant="outline" size="sm" onClick={ledger.reload} disabled={ledger.loading}>
            <RefreshCw aria-hidden className={ledger.loading ? "animate-spin" : undefined} />
            Read the chain again
          </Button>
        }
      />

      <StatStrip
        stats={[
          { label: "Reports on chain", value: data ? <span className={data.reports.length > 0 ? "text-chain" : undefined}>{formatCount(data.reports.length)}</span> : pending },
          { label: "Reporters", value: data ? formatCount(reporters.length) : pending },
          {
            label: "ThreatLedger contract",
            className: "flex-[1.6]",
            value: data ? data.contract ? <ChainChip hash={data.contract} kind="address" /> : <span className="font-normal text-faint">Not configured</span> : pending,
          },
          { label: "Read from", value: <span className="font-normal text-ink-2">Fuji event logs (Reported, ReporterRegistered)</span>, className: "flex-[1.6]" },
        ]}
      />

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
        <section aria-labelledby="reports-title" className="glass overflow-hidden rounded-lg">
          <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
            <h2 id="reports-title" className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">
              Reports
            </h2>
            <span className="text-[0.6875rem] text-muted-foreground">Newest first</span>
          </div>
          {!data ? (
            ledger.error ? (
              <p aria-live="polite" className="px-4 py-4 text-[0.8125rem] text-muted-foreground">
                {ledger.error}
              </p>
            ) : (
              <div className="flex flex-col gap-3 p-4" aria-busy="true" aria-label="Reading the chain">
                <p className="text-[0.8125rem] text-muted-foreground">
                  Reading the ThreatLedger&apos;s events from Avalanche Fuji. Each row will be an attacker wallet, the hash of the evidence
                  against it and the transaction that reported it.
                </p>
                {Array.from({ length: 3 }, (_, index) => (
                  <Skeleton key={index} className="h-8" />
                ))}
              </div>
            )
          ) : data.contract === null ? (
            <EmptyState>The ThreatLedger address is not configured yet. Reports appear here once the contract is deployed on Fuji.</EmptyState>
          ) : data.reports.length === 0 ? (
            <EmptyState>
              No reports yet. When an attacker drains a canary wallet, its address is reported here with the hash of the evidence, and the
              transaction links to Snowtrace.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[0.8125rem]">
                <thead>
                  <tr className="border-b border-line text-[0.6875rem] text-muted-foreground">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Reported
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Attacker
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Reporter
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Label
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Evidence hash
                    </th>
                    <th scope="col" className="px-4 py-2 font-medium">
                      Transaction
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.reports.map((report) => (
                    <tr key={`${report.txHash}:${report.attacker}:${report.evidenceHash}`} className="transition-colors duration-150 hover:bg-veil">
                      <td className="px-4 py-2 font-mono text-xs whitespace-nowrap text-ink-2 tabular-nums">{formatDateTime(report.at)}</td>
                      <td className="px-3 py-2">
                        <ChainChip hash={report.attacker} kind="address" tone="bad" />
                      </td>
                      <td className="px-3 py-2">{report.reporterLabel || <span className="font-mono text-xs">{shortHash(report.reporter)}</span>}</td>
                      <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{report.label ?? ""}</td>
                      <td className="px-3 py-2 font-mono text-xs text-muted-foreground" title={report.evidenceHash}>
                        {shortHash(report.evidenceHash, 10, 6)}
                      </td>
                      <td className="px-4 py-2">
                        <ChainChip hash={report.txHash} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="reporters-title" className="glass overflow-hidden rounded-lg">
          <div className="flex flex-col gap-0.5 border-b border-line px-4 py-2.5">
            <h2 id="reporters-title" className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">
              Reporters
            </h2>
            <p className="text-[0.75rem] leading-[1.125rem] text-muted-foreground">
              Companies registered on the contract. Each report helps every company that checks the list.
            </p>
          </div>
          <div className="px-4 py-3">
            {reporters.length > 0 ? (
              <ul className="flex flex-col divide-y divide-line">
                {reporters.map((reporter) => (
                  <li key={reporter.address} className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0">
                    <span className="flex items-center justify-between gap-2 text-[0.8125rem]">
                      <span className="font-medium text-ink">{reporter.label || "Unnamed reporter"}</span>
                      <span className="font-mono text-[0.6875rem] text-muted-foreground tabular-nums">
                        {formatCount(reporter.reports)} {reporter.reports === 1 ? "report" : "reports"}
                      </span>
                    </span>
                    <ChainChip hash={reporter.address} kind="address" className="w-fit" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.8125rem] text-muted-foreground">
                {data?.contract ? "No reporter registered yet." : "Reporters appear once the contract is deployed."}
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
