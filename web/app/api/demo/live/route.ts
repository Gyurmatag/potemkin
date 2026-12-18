import { readDemoLive } from "@/app/_server/readers";
import { limitRequest } from "@/lib/rate-limit";

/**
 * GET /api/demo/live (DECISIONS S23; Gyuri 2026-12-18 16:18: the demo must show a REAL agent, nothing
 * mocked). The public, no-login live view of the LATEST real attacker run and its session, sanitized in
 * lib/demo/live.ts (never a honeytoken value, an IP hash, a flag, a key or a canary secret). Nothing here
 * triggers a run — launching stays operator-only from the console (AGENTS.md rule 9). The /demo page polls
 * this every 2 s. Rate-limited per client; no-store.
 */
export async function GET(request: Request): Promise<Response> {
  const limited = await limitRequest(request, "demo-live");
  if (limited) return limited;
  const body = await readDemoLive();
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}
