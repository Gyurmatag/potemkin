import { exports } from "cloudflare:workers";
import { requireConsole } from "@/lib/console-session";
/**
 * POST /api/attacker/launch — queue one defensive self-test harness run (Theater launch queue).
 */
export async function POST(request: Request) {
  const auth = await requireConsole(request, "attacker-launch");
  if (auth instanceof Response) return auth;
  const result = await exports.Theater.getByName("main").enqueueLaunch();
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}