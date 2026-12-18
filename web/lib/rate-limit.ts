import { env } from "cloudflare:workers";

/**
 * Workers Rate Limiting API. The key is the route plus the session id when there is one, else the
 * client IP: at the venue everyone shares one NATed IP, so a per-IP key alone would be shared by the
 * whole room. Returns a 429 response to send back, or null when the request may proceed.
 * https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ (read 2026-12-18)
 */
export async function limitRequest(request: Request, route: string, sessionId?: string): Promise<Response | null> {
  const client = sessionId ?? request.headers.get("cf-connecting-ip") ?? "local";
  const { success } = await env.API_RATE_LIMITER.limit({ key: `${route}:${client}` });
  if (success) return null;
  return Response.json(
    { error: "Too many requests. Wait a minute and try again." },
    { status: 429, headers: { "Retry-After": "60" } },
  );
}
