import { exports } from "cloudflare:workers";
import { handleClaim, handleRunState } from "@/lib/attacker/handlers";
import { requireRunner } from "@/lib/runner-auth";

/**
 * The Mac runner (Authorization: Bearer <ATTACKER_RUNNER_TOKEN>).
 * GET  -> PendingLaunchResponse: claims the pending launch once (it becomes "running").
 * POST RunStateUpdate -> RunState: reports "done" with the run's outcome and usage.
 */
const deps = { requireRunner, theater: () => exports.Theater.getByName("main") };

export async function GET(request: Request) {
  return handleClaim(request, deps);
}

export async function POST(request: Request) {
  return handleRunState(request, deps);
}
