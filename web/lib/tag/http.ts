/**
 * Minimal CORS for the cross-site tag endpoints (DECISIONS S23). No cookies/credentials are used — the
 * visitorId is minted server-side at /t/bait and echoed by the client in the body, and the honeytoken
 * itself identifies the session at /t/h — so Allow-Origin can safely be "*" (no third-party-cookie
 * problems). Every /t/* response is no-store.
 */
const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-potemkin-demo, x-potemkin-run",
  "access-control-max-age": "86400",
};

export function corsPreflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

export function tagJson(body: unknown, init: { status?: number } = {}): Response {
  return Response.json(body, { status: init.status ?? 200, headers: { ...CORS, "cache-control": "no-store" } });
}
