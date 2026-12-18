import { readLedger } from "@/app/_server/ledger";
import { requireConsole } from "@/lib/console-session";
import type { LedgerResponse } from "@/lib/types";

/**
 * GET /api/ledger -> LedgerResponse (lib/types.ts): ThreatLedger reports read from the chain (viem
 * getLogs on Fuji), plus `reporters` from the contract's ReporterRegistered events. `contract` is null
 * while THREAT_LEDGER_ADDRESS is empty. Owner: task 07.
 */
export async function GET(request: Request) {
  const auth = await requireConsole(request, "ledger");
  if (auth instanceof Response) return auth;
  try {
    const body: LedgerResponse = await readLedger();
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error(JSON.stringify({ msg: "GET /api/ledger failed", error: error instanceof Error ? error.name : "error" }));
    return Response.json({ error: "The Fuji RPC did not answer; the ledger could not be read." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
