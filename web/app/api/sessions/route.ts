import { listSessions } from "@/app/_server/readers";
import { requireConsole } from "@/lib/console-session";
import type { SessionsResponse } from "@/lib/types";

/**
 * GET /api/sessions -> SessionsResponse (lib/types.ts): the latest sessions from D1, newest activity
 * first. Each row also carries `requestCount` (a superset of SessionSummary). Owner: task 07.
 */
export async function GET(request: Request) {
  const auth = await requireConsole(request, "sessions");
  if (auth instanceof Response) return auth;
  try {
    const body: SessionsResponse = { sessions: await listSessions() };
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error(JSON.stringify({ msg: "GET /api/sessions failed", error: error instanceof Error ? error.name : "error" }));
    return Response.json({ error: "The session list could not be read from D1." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
