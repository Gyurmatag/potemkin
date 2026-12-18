import { requireConsole } from "@/lib/console-session";
import { FindingIdParam, findingsStore, ResolveBody } from "@/lib/findings";
import { changeResponse, consoleActor, d1Failure } from "@/lib/findings/console";
import { parseJson } from "@/lib/http";

/**
 * POST /api/findings/[id]/resolve, body `{ summary: string, url?: https URL, name?: string }`: a human
 * resolves a finding from the console. Publishes a `finding` event (phase "resolved").
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireConsole(request, "findings-resolve");
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!FindingIdParam.safeParse(id).success) return Response.json({ error: "Invalid finding id." }, { status: 400 });
  const body = await parseJson(request, ResolveBody);
  if (body instanceof Response) return body;
  try {
    return changeResponse(await findingsStore().resolveFinding(id, consoleActor(body.data.name), body.data.summary, body.data.url ?? null));
  } catch (error) {
    return d1Failure("POST /api/findings/[id]/resolve", error);
  }
}
