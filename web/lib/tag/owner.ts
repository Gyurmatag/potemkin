import { currentSession, sessionFromRequest } from "@/lib/session";
import { limitRequest } from "@/lib/rate-limit";
import { PASSCODE_OWNER } from "./contract";

/**
 * The single auth seam for Tier-1 onboarding (DECISIONS S23). ONE place to swap when Better Auth lands
 * (lib/auth-user.ts on the design branch): replace currentSession()/sessionFromRequest() with
 * currentUser()/userFromRequest() and return the real user id instead of PASSCODE_OWNER.
 *
 * It deliberately does NOT use requireConsole(): the post-auth console rule 403s every non-GET console
 * route for account users, but registering a site and running a self-test must stay open to any signed-in
 * owner. So we gate on a session + rate-limit here directly.
 */
export async function ownerForPage(): Promise<string | null> {
  return (await currentSession()) ? PASSCODE_OWNER : null;
}

export async function ownerForRequest(request: Request, route: string): Promise<{ ownerId: string } | Response> {
  const session = await sessionFromRequest(request);
  if (!session) return Response.json({ error: "Sign in to the console first." }, { status: 401 });
  const limited = await limitRequest(request, route, session.sid);
  if (limited) return limited;
  return { ownerId: PASSCODE_OWNER };
}
