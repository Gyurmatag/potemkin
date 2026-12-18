import { z } from "zod";
import { normalizeSiteId } from "@/lib/tag/contract";
import { ownerForRequest } from "@/lib/tag/owner";
import { listSitesForOwner, runTagSelfTest } from "@/lib/tag";

/**
 * POST /api/tag/selftest (DECISIONS S23): run the safe tag self-test probe against a site and surface the
 * caught+diverted session live in the Theater. Gated via the tag auth seam. This drives only our own tag
 * endpoints and is marked demo — it is NOT the scope-pinned CTF harness (AGENTS.md rule 9).
 */
const Body = z.object({ site: z.string().min(1).max(128) }).strip();

export async function POST(request: Request): Promise<Response> {
  const owner = await ownerForRequest(request, "tag-selftest");
  if (owner instanceof Response) return owner;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Invalid body." }, { status: 400 });
  const site = normalizeSiteId(parsed.data.site);
  if (!site) return Response.json({ error: "Invalid site." }, { status: 400 });
  // Only a site this owner registered (never someone else's, never an unregistered id).
  const owned = (await listSitesForOwner(owner.ownerId)).some((s) => s.id === site);
  if (!owned) return Response.json({ error: "Add this site first." }, { status: 404 });
  const result = await runTagSelfTest(site);
  if (!result) return Response.json({ error: "Self-test could not run." }, { status: 503 });
  return Response.json({ ok: true, ...result }, { headers: { "cache-control": "no-store" } });
}
