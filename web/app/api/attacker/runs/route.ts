import { readAttackerRuns } from "@/app/_server/readers";
import { requireConsole } from "@/lib/console-session";
import type { AttackerRunsResponse } from "@/lib/types";

/**
 * GET /api/attacker/runs -> AttackerRunsResponse: our attacker's recent runs with the usage the xAI
 * API reported and what each run met on the target (D1). Console session only.
 */
export async function GET(request: Request) {
  const auth = await requireConsole(request, "attacker-runs");
  if (auth instanceof Response) return auth;
  try {
    const body: AttackerRunsResponse = { runs: await readAttackerRuns() };
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.warn(JSON.stringify({ msg: "attacker runs failed", error: error instanceof Error ? error.name : "error" }));
    return Response.json({ error: "Attacker runs are unavailable right now." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
