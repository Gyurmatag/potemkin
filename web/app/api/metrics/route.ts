import { readMetrics } from "@/app/_server/readers";
import { requireConsole } from "@/lib/console-session";
import type { MetricsResponse } from "@/lib/types";

/**
 * GET /api/metrics -> MetricsResponse (lib/types.ts), from D1 and the Theater only (AGENTS.md rule 5).
 * Values without a source are null ("unknown" in the console), never estimated. Owner: task 07.
 */
export async function GET(request: Request) {
  const auth = await requireConsole(request, "metrics");
  if (auth instanceof Response) return auth;
  try {
    const body: MetricsResponse = await readMetrics();
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error(JSON.stringify({ msg: "GET /api/metrics failed", error: error instanceof Error ? error.name : "error" }));
    return Response.json({ error: "The metrics could not be read from D1." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
