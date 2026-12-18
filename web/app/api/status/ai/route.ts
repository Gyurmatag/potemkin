import { aiCheck } from "@/lib/health";
import { AI_ROUTES, configuredRoute } from "@/lib/ai/model";
import { limitRequest } from "@/lib/rate-limit";
import { sessionFromRequest } from "@/lib/session";

/** One tiny real Grok call per D6 route (gateway, byok, direct). Console only: every call costs money. */
export async function POST(request: Request) {
  const session = await sessionFromRequest(request);
  if (!session) return Response.json({ error: "Only the operator can run paid checks. Log in with the access code." }, { status: 403 });
  const limited = await limitRequest(request, "status-ai", session.sid);
  if (limited) return limited;
  const checks = await Promise.all(AI_ROUTES.map((route) => aiCheck(route)));
  return Response.json(
    { configuredRoute: configuredRoute(), checkedAt: new Date().toISOString(), checks },
    { headers: { "cache-control": "no-store" } },
  );
}
