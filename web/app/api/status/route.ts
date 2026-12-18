import { allChecks, secretRows } from "@/lib/health";
import { limitRequest } from "@/lib/rate-limit";

/**
 * Real checks against every binding and service (lib/health.ts, cursor/01-skeleton.md step 5).
 * Secret rows carry names and set/not set only. Grok and Daytona results are cached for 60 s in the
 * Theater Durable Object.
 */
export async function GET(request: Request) {
  const limited = await limitRequest(request, "status");
  if (limited) return limited;
  const [checks, secrets] = await Promise.all([allChecks(), Promise.resolve(secretRows())]);
  const ok = checks.every((check) => check.ok) && secrets.every((row) => row.ok);
  return Response.json(
    { ok, checkedAt: new Date().toISOString(), checks, secrets },
    { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
