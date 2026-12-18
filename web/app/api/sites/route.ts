import { z } from "zod";
import { ownerForRequest } from "@/lib/tag/owner";
import { listSitesForOwner, registerSite } from "@/lib/tag";

/**
 * /api/sites (DECISIONS S23): the signed-in owner's Tier-1 tag sites. Gated via the tag auth seam
 * (lib/tag/owner.ts), not requireConsole, so account users can POST (see owner.ts). Owner is the passcode
 * operator until Better Auth lands.
 */
const RegisterBody = z.object({ site: z.string().min(1).max(128), origin: z.string().max(300).optional() }).strip();

export async function GET(request: Request): Promise<Response> {
  const owner = await ownerForRequest(request, "sites-list");
  if (owner instanceof Response) return owner;
  const sites = await listSitesForOwner(owner.ownerId);
  return Response.json({ sites }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request): Promise<Response> {
  const owner = await ownerForRequest(request, "sites-register");
  if (owner instanceof Response) return owner;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const parsed = RegisterBody.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Enter a valid site id or URL." }, { status: 400 });
  const id = await registerSite(parsed.data.site, { origin: parsed.data.origin ?? null, ownerUserId: owner.ownerId });
  if (!id) return Response.json({ error: "Enter a valid site id or URL." }, { status: 400 });
  // registerSite keeps an existing row as it is: refuse an id another owner already holds.
  const mine = (await listSitesForOwner(owner.ownerId)).some((s) => s.id === id);
  if (!mine) return Response.json({ error: "That site id is taken. Pick another name." }, { status: 409 });
  return Response.json({ ok: true, id }, { headers: { "cache-control": "no-store" } });
}
