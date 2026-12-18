import { z } from "zod";
import { ownerIdOf, userFromRequest } from "@/lib/auth-user";
import { deleteKey, keyMeta, saveKey } from "@/lib/keys/store";
import { verifyXaiKey } from "@/lib/keys/verify";
import { limitRequest } from "@/lib/rate-limit";

/**
 * /api/keys (DECISIONS S26): the signed-in owner's own xAI key. GET shows only the provider, the last four
 * characters and when it was checked; PUT checks the key with xAI, then stores it encrypted; DELETE goes
 * back to the hosted key. Any signed-in account may manage its own key (not only the operator).
 */
const PutBody = z.object({ provider: z.literal("xai"), key: z.string().trim().min(1).max(256) }).strict();
const noStore = { "cache-control": "no-store" };

async function owner(request: Request, route: string): Promise<string | Response> {
  const user = await userFromRequest(request);
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401, headers: noStore });
  if (request.method !== "GET") {
    // Same-origin writes only. Browsers always send Origin on these methods.
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: "Cross-origin request refused." }, { status: 403, headers: noStore });
  }
  const id = ownerIdOf(user);
  const limited = await limitRequest(request, route, `owner:${id}`);
  return limited ?? id;
}

export async function GET(request: Request): Promise<Response> {
  const id = await owner(request, "keys-read");
  if (id instanceof Response) return id;
  return Response.json({ xai: await keyMeta(id, "xai") }, { headers: noStore });
}

export async function PUT(request: Request): Promise<Response> {
  const id = await owner(request, "keys-write");
  if (id instanceof Response) return id;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400, headers: noStore });
  }
  const parsed = PutBody.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Paste an xAI API key." }, { status: 400, headers: noStore });
  const check = await verifyXaiKey(parsed.data.key);
  if (!check.ok) return Response.json({ error: check.reason }, { status: 422, headers: noStore });
  const meta = await saveKey(id, "xai", parsed.data.key);
  return Response.json({ xai: meta }, { headers: noStore });
}

export async function DELETE(request: Request): Promise<Response> {
  const id = await owner(request, "keys-write");
  if (id instanceof Response) return id;
  await deleteKey(id, "xai");
  return Response.json({ xai: null }, { headers: noStore });
}
