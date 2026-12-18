import { z } from "zod";
import { requireRunner } from "@/lib/runner-auth";
import { voiceEvent } from "@/lib/tag";
import { VOICE_EVENT_KINDS } from "@/lib/tag/store";

/**
 * POST /api/voice/event: the voice help-desk decoy (voice/, Mazed Percept-1 in a LiveKit room) reports a
 * call step. Called by our own Python worker on the operator's Mac with the runner token, never by a caller.
 * Invoice and export requests get a voice honeytoken minted here by code; the model only reads it out.
 * The caller-supplied account is not stored: it is data, and the session id is derived from the room name.
 */
const Body = z
  .object({
    kind: z.enum(VOICE_EVENT_KINDS),
    room: z.string().min(1).max(128).regex(/^[\w.:-]+$/),
    account: z.string().max(200).nullish(),
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  const denied = await requireRunner(request);
  if (denied) return denied;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Invalid body." }, { status: 400 });
  const result = await voiceEvent(parsed.data);
  return Response.json({ ok: true, ...result }, { headers: { "cache-control": "no-store" } });
}
