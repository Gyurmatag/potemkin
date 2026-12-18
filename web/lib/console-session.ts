import { accountSessionId } from "@/lib/auth-user";
import { limitRequest } from "@/lib/rate-limit";
import { sessionFromRequest } from "@/lib/session";
import { SESSION_TTL_MS, type SessionPayload } from "@/lib/session-core";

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
  let session = await sessionFromRequest(request);
  if (!session) {
    // A Better Auth account may read the console; anything that changes state or costs money
    // (every non-GET console route: attacker launch, findings claim/resolve) stays with the operator.
    const accountSid = await accountSessionId(request);
    if (!accountSid) return Response.json({ error: "Log in to the console first." }, { status: 401 });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return Response.json({ error: "Only the operator can do this. Log in with the access code." }, { status: 403 });
    }
    session = { sid: `acct:${accountSid}`, role: "console", exp: Date.now() + SESSION_TTL_MS };
  }
  const limited = await limitRequest(request, route, session.sid);
  if (limited) return limited;
  return { session };
}
