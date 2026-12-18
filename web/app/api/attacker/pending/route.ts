import { exports } from "cloudflare:workers";
import { parseJson } from "@/lib/http";
import { requireRunner } from "@/lib/runner-auth";
import { PendingLaunchResponse, RunStateUpdate } from "@/lib/types";

/**
 * Mac runner (ATTACKER_RUNNER_TOKEN).
 * GET  → takes the pending launch once per lease.
 * POST → reports running / done with optional usage for the attacker-cost tile.
 */
export async function GET(request: Request) {
  const denied = await requireRunner(request);
  if (denied) return denied;
  const launch = await exports.Theater.getByName("main").takePendingLaunch();
  const body: PendingLaunchResponse = { launch };
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const denied = await requireRunner(request);
  if (denied) return denied;
  const parsed = await parseJson(request, RunStateUpdate);
  if (parsed instanceof Response) return parsed;
  const { launchId, state, usage } = parsed.data;
  const run = await exports.Theater.getByName("main").setRunState(launchId, state, usage);
  if (!run) return Response.json({ error: "Unknown launch id." }, { status: 404 });
  return Response.json(run, { headers: { "cache-control": "no-store" } });
}