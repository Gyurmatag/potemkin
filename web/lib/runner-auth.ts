import { secret } from "@/lib/env";
import { passcodeMatches } from "@/lib/session-core";

/**
 * The attacker loop runner on Gyuri's Mac (task 08): `Authorization: Bearer <ATTACKER_RUNNER_TOKEN>`,
 * compared in constant time. Returns null when allowed, otherwise the error response.
 */
export async function requireRunner(request: Request): Promise<Response | null> {
  const expected = secret("ATTACKER_RUNNER_TOKEN");
  if (!expected) return Response.json({ error: "The runner token is not configured." }, { status: 503 });
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!match || !(await passcodeMatches(match[1], expected))) {
    return Response.json({ error: "Unauthorized." }, { status: 401, headers: { "www-authenticate": "Bearer" } });
  }
  return null;
}
