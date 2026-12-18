import { requireConsole } from "@/lib/console-session";
import { FindingIdParam, findingsStore, type FindingResponse } from "@/lib/findings";
import { d1Failure } from "@/lib/findings/console";

/** GET /api/findings/[id] -> FindingResponse: the finding with its weakness and full evidence. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireConsole(request, "findings-detail");
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!FindingIdParam.safeParse(id).success) return Response.json({ error: "Invalid finding id." }, { status: 400 });
  try {
    const finding = await findingsStore().getFinding(id);
    if (!finding) return Response.json({ error: "No finding with this id." }, { status: 404, headers: { "cache-control": "no-store" } });
    const body: FindingResponse = { finding };
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return d1Failure("GET /api/findings/[id]", error);
  }
}
