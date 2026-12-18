import { limitRequest } from "@/lib/rate-limit";
import { sessionFromRequest } from "@/lib/session";
import type { SessionPayload } from "@/lib/session-core";

/**
 * Console access for route handlers: a valid signed session cookie (CONSOLE_PASSCODE login,
 * lib/session.ts) plus the API_RATE_LIMITER keyed on the session id (the venue shares one NATed IP).
 * Every console route and every console POST use it (cursor/01-skeleton.md 2d).
 * Owner: task 01. Console pages belong to task 07; `POST /api/console/login` stays here.
 *
 * Usage:
 *   const auth = await requireConsole(request, "attacker-launch");
 *   if (auth instanceof Response) return auth;
 *   // auth.session.sid ...
 */
export async function requireConsole(
  request: Request,
  route: string,
): Promise<{ session: SessionPayload } | Response> {
  const session = await sessionFromRequest(request);
  if (!session) {
    return Response.json({ error: "Sign in to the console first." }, { status: 401 });
  }
  const limited = await limitRequest(request, route, session.sid);
  if (limited) return limited;
  return { session };
}
