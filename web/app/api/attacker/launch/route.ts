import { requireConsole } from "@/lib/console-session";
import { notImplemented } from "@/lib/http";

/**
 * POST /api/attacker/launch -> LaunchResponse (lib/types.ts): the console's "Launch an attacker"
 * button queues one run in the Theater (Theater.enqueueLaunch). Owner: task 08.
 */
export async function POST(request: Request) {
  const auth = await requireConsole(request, "attacker-launch");
  if (auth instanceof Response) return auth;
  return notImplemented("POST /api/attacker/launch", "08");
}
