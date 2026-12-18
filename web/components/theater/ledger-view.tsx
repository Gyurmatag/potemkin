"use client";

import { RefreshCw } from "lucide-react";
import { useMemo } from "react";
import { EmptyState } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-5 pt-8 pb-10 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[2rem] leading-10 font-semibold tracking-[-0.025em] text-ink">Ledger</h1>
          <p className="max-w-2xl text-[0.9375rem] leading-6 text-muted-foreground">
            Attacker wallets reported to the ThreatLedger contract on the Avalanche Fuji testnet. Any company or contract can
            check this list; the BountyVault refuses to pay a reported address.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data?.contract ? <ChainChip hash={data.contract} kind="address" label="contract" /> : null}
          <Button variant="outline" size="sm" onClick={ledger.reload} disabled={ledger.loading}>
            <RefreshCw aria-hidden className={ledger.loading ? "animate-spin" : undefined} />
            Read the chain again
          </Button>
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Reports</CardTitle>
            <CardDescription>
              {data && data.reports.length > 0
                ? `${formatCount(data.reports.length)} on chain, newest first.`
                : "Each report links an attacker wallet to the hash of its evidence."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data ? (
              ledger.error ? (
                <p aria-live="polite" className="text-sm text-muted-foreground">
                  {ledger.error}
                </p>
              ) : (
                <div className="flex flex-col gap-3" aria-busy="true" aria-label="Reading the chain">
                  {Array.from({ length: 3 }, (_, index) => (
                    <Skeleton key={index} className="h-8" />
                  ))}
                </div>
              )
            ) : data.contract === null ? (
              <EmptyState className="px-0 py-4">
                The ThreatLedger address is not configured yet. Reports appear here once the contract is deployed on Fuji.
              </EmptyState>
            ) : data.reports.length === 0 ? (
              <EmptyState className="px-0 py-4">
                No reports yet. When an attacker drains a canary wallet, its address is reported here with the hash of the
                evidence, and the transaction links to Snowtrace.
              </EmptyState>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reported</TableHead>
                    <TableHead>Attacker</TableHead>
                    <TableHead>Reporter</TableHead>
                    <TableHead>Label</TableHead>
                    <TableHead>Evidence hash</TableHead>
                    <TableHead>Transaction</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.reports.map((report) => (
                    <TableRow key={`${report.txHash}:${report.attacker}:${report.evidenceHash}`}>
                      <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">{formatDateTime(report.at)}</TableCell>
                      <TableCell>
                        <ChainChip hash={report.attacker} kind="address" tone="bad" />
                      </TableCell>
                      <TableCell className="text-sm">{report.reporterLabel || <span className="font-mono text-xs">{shortHash(report.reporter)}</span>}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{report.label ?? ""}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground" title={report.evidenceHash}>
                        {shortHash(report.evidenceHash, 10, 6)}
                      </TableCell>
                      <TableCell>
                        <ChainChip hash={report.txHash} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Reporters</CardTitle>
            <CardDescription>Companies registered on the contract. Each report helps every company that checks the list.</CardDescription>
          </CardHeader>
          <CardContent>
            {reporters.length > 0 ? (
              <ul className="flex flex-col divide-y divide-line">
                {reporters.map((reporter) => (
                  <li key={reporter.address} className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0">
                    <span className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium text-ink">{reporter.label || "Unnamed reporter"}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatCount(reporter.reports)} {reporter.reports === 1 ? "report" : "reports"}
                      </span>
                    </span>
                    <ChainChip hash={reporter.address} kind="address" className="w-fit" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                {data?.contract ? "No reporter registered yet." : "Reporters appear once the contract is deployed."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
