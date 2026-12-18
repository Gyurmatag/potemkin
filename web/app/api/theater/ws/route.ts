import { exports } from "cloudflare:workers";
import { sessionFromRequest } from "@/lib/session";

/**
 * The console's live feed: a WebSocket to the Theater Durable Object (Hibernation API), snapshot on
 * connect, then every TheaterEvent (lib/types.ts). Console session required.
 * vinext gives route handlers a NextRequest wrapper; the stub needs a plain Request.
 * https://developers.cloudflare.com/durable-objects/best-practices/websockets/ (read 2026-12-18)
 */
export async function GET(request: Request) {
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected a WebSocket upgrade", { status: 426 });
  }
  if (!(await sessionFromRequest(request))) return new Response("Sign in to the console first.", { status: 401 });
  return exports.Theater.getByName("main").fetch(new Request(request.url, { headers: request.headers }));
}
