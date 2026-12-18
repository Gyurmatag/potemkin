import { corsPreflight, tagJson } from "@/lib/tag/http";
import { confirmByToken } from "@/lib/tag";
import { limitRequest } from "@/lib/rate-limit";

/**
 * GET /t/h/<token> (DECISIONS S23): a client USING the planted honeytoken. This is the deterministic
 * confirmation for an arbitrary tenant (DECISIONS D10): the token is verified + located back to its
 * issuing session (reusing findHoneytoken), the session is marked confirmed, a finding is opened, and it
 * all streams live to the Theater. Returns a plausible fake admin payload plus the divert URL; an
 * unknown token is a 404 (the tag only ever generates valid tokens).
 */
export function OPTIONS(): Response {
  return corsPreflight();
}

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  const limited = await limitRequest(request, "tag-honeytoken", token.slice(0, 32));
  if (limited) return limited;

  try {
    const result = await confirmByToken(token);
    if (!result) return tagJson({ ok: false, error: "Not found." }, { status: 404 });
    return tagJson({ ...result.payload, _potemkin: { diverted: true, divertUrl: result.divertUrl } });
  } catch (error) {
    console.error("tag: /t/h failed", String(error));
    return tagJson({ ok: false, error: "Not found." }, { status: 404 });
  }
}
