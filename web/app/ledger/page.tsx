import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { consoleSignedIn } from "@/app/_server/console-page";
import { LedgerView } from "@/components/theater/ledger-view";

export const metadata: Metadata = { title: "Ledger" };
export const dynamic = "force-dynamic";

/** The ThreatLedger's reports, read from Avalanche Fuji. */
export default async function LedgerPage() {
  if (!(await consoleSignedIn())) redirect("/login?next=/ledger");
  return <LedgerView />;
}
