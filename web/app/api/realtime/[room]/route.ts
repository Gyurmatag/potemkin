import { exports } from "cloudflare:workers";
import { ROOM_NAME_PATTERN } from "@/lib/realtime-protocol";

/**
 * WebSocket upgrade, handed to the Room Durable Object (Hibernation API).
 * vinext gives route handlers a NextRequest wrapper; the stub needs a plain Request.
 * https://developers.cloudflare.com/durable-objects/best-practices/websockets/ (read 2026-12-18)
 */
export async function GET(request: Request, { params }: { params: Promise<{ room: string }> }) {
  const { room } = await params;
  if (!ROOM_NAME_PATTERN.test(room)) return new Response("Invalid room name", { status: 400 });
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected a WebSocket upgrade", { status: 426 });
  }
  return exports.Room.getByName(room).fetch(new Request(request.url, { headers: request.headers }));
}
