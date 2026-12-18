import { requireConsole } from "@/lib/console-session";
import { ClaimBody, FindingIdParam, findingsStore } from "@/lib/findings";
import { changeResponse, consoleActor, d1Failure } from "@/lib/findings/console";
import { parseJson } from "@/lib/http";

/**
 * POST /api/findings/[id]/claim, body `{ name?: string }`: a human claims (or takes over) a finding
 * from the console. Publishes a `finding` event (phase "claimed").
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireConsole(request, "findings-claim");
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!FindingIdParam.safeParse(id).success) return Response.json({ error: "Invalid finding id." }, { status: 400 });
  const body = await parseJson(request, ClaimBody);
  if (body instanceof Response) return body;
  try {
    return changeResponse(await findingsStore().claimFinding(id, consoleActor(body.data.name)));
  } catch (error) {
    return d1Failure("POST /api/findings/[id]/claim", error);
  }
}
