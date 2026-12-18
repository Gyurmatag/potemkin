import { exports } from "cloudflare:workers";
import { handleLaunch, handleLaunchStatus } from "@/lib/attacker/handlers";
import { requireConsole } from "@/lib/console-session";

/**
 * POST /api/attacker/launch -> LaunchResponse: the console's "Launch an attacker" queues one run of
 * our defensive self-test harness in the Theater. The click is the per-run go; the runner only runs
 * launches queued here.
 */
const deps = { requireConsole, theater: () => exports.Theater.getByName("main") };

/** The console polls this for the launch it queued. */
export async function GET(request: Request) {
  return handleLaunchStatus(request, deps);
}

export async function POST(request: Request) {
  return handleLaunch(request, deps);
}
