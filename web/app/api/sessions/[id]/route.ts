import { readSessionDetail } from "@/app/_server/readers";
import { requireConsole } from "@/lib/console-session";
import { SessionIdParam, type SessionDetailResponse } from "@/lib/types";

/** GET /api/sessions/[id] -> SessionDetailResponse (lib/types.ts), from D1. Owner: task 07. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireConsole(request, "session-detail");
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!SessionIdParam.safeParse(id).success) return Response.json({ error: "Invalid session id." }, { status: 400 });
  try {
    const body: SessionDetailResponse | null = await readSessionDetail(id);
    if (!body) return Response.json({ error: "No session with this id." }, { status: 404, headers: { "cache-control": "no-store" } });
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error(JSON.stringify({ msg: "GET /api/sessions/[id] failed", error: error instanceof Error ? error.name : "error" }));
    return Response.json({ error: "The session could not be read from D1." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
