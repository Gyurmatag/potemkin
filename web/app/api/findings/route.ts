import { requireConsole } from "@/lib/console-session";
import { findingsStore, FindingStatus, type FindingsListResponse } from "@/lib/findings";
import { d1Failure } from "@/lib/findings/console";

/**
 * GET /api/findings[?status=open|claimed|resolved] -> FindingsListResponse (lib/findings/types.ts).
 * Opens findings for confirmed sessions that have none first (lazy opening).
 */
export async function GET(request: Request) {
  const auth = await requireConsole(request, "findings-list");
  if (auth instanceof Response) return auth;
  const raw = new URL(request.url).searchParams.get("status");
  const status = raw === null ? undefined : FindingStatus.safeParse(raw);
  if (status && !status.success) return Response.json({ error: "status must be open, claimed or resolved." }, { status: 400 });
  try {
    const body: FindingsListResponse = { findings: await findingsStore().listFindings({ status: status?.data }) };
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return d1Failure("GET /api/findings", error);
  }
}
