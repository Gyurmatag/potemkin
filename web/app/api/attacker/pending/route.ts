import { notImplemented, parseJson } from "@/lib/http";
import { requireRunner } from "@/lib/runner-auth";
import { RunStateUpdate } from "@/lib/types";

/**
 * The Mac runner (ATTACKER_RUNNER_TOKEN). Owner: task 08.
 * GET  -> PendingLaunchResponse: takes the pending launch (Theater.takePendingLaunch).
 * POST RunStateUpdate -> RunState: reports "running" / "done" (Theater.setRunState).
 */
export async function GET(request: Request) {
  const denied = await requireRunner(request);
  if (denied) return denied;
  return notImplemented("GET /api/attacker/pending", "08");
}

export async function POST(request: Request) {
  const denied = await requireRunner(request);
  if (denied) return denied;
  const body = await parseJson(request, RunStateUpdate);
  if (body instanceof Response) return body;
  return notImplemented("POST /api/attacker/pending", "08");
}
