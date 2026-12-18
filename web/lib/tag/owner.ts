import { ownerIdOf, currentUser, userFromRequest } from "@/lib/auth-user";
import { limitRequest } from "@/lib/rate-limit";

/**
 * The single auth seam for Tier-1 onboarding (DECISIONS S23, S25): the owner is the signed-in account's id,
 * or PASSCODE_OWNER ("operator") for the console passcode (ownerIdOf in lib/auth-user.ts).
 *
 * It deliberately does NOT use requireConsole(): the console rule 403s every non-GET console route for
 * account users, but registering a site and sending a test probe must stay open to any signed-in owner.
 */
export async function ownerForPage(): Promise<string | null> {
  const user = await currentUser();
  return user ? ownerIdOf(user) : null;
}

export async function ownerForRequest(request: Request, route: string): Promise<{ ownerId: string } | Response> {
  const user = await userFromRequest(request);
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const ownerId = ownerIdOf(user);
  const limited = await limitRequest(request, route, `owner:${ownerId}`);
  if (limited) return limited;
  return { ownerId };
}
