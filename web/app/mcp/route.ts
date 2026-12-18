import { env } from "cloudflare:workers";
import { secret } from "@/lib/env";
import { findingsStore } from "@/lib/findings";
import { createFindingsMcpEndpoint } from "@/lib/findings/mcp";
import { limitRequest } from "@/lib/rate-limit";

/**
 * /mcp: the findings MCP server for the team's coding agent (stateless Streamable HTTP, MCP SDK v2
 * through `createMcpHandler`). `Authorization: Bearer <FINDINGS_MCP_TOKEN>`; rate limited per token
 * (API_RATE_LIMITER). Served on the console host only (worker/index.ts sends the target host to the
 * edge pipeline). How to connect: cursor/findings.DONE.md.
 */

function allowedHostnames(): string[] {
  const hosts = new Set<string>(["localhost", "127.0.0.1", "[::1]", env.CONSOLE_HOST, "vienna.shiwa.io"]);
  try {
    hosts.add(new URL(env.PUBLIC_ORIGIN).hostname);
  } catch {
    // PUBLIC_ORIGIN is a fixed text binding; CONSOLE_HOST covers it.
  }
  return [...hosts];
}

let endpoint: ((request: Request) => Promise<Response>) | undefined;

/** Request bodies above this are refused before they are read (JSON-RPC calls are small). */
const MAX_BODY_BYTES = 256 * 1024;

async function serve(request: Request): Promise<Response> {
  endpoint ??= createFindingsMcpEndpoint({
    token: () => secret("FINDINGS_MCP_TOKEN"),
    limit: (req, key) => limitRequest(req, "findings-mcp", key),
    store: findingsStore,
    allowedHostnames: allowedHostnames(),
  });
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return Response.json({ error: "Request body too large." }, { status: 413 });
  }
  // vinext hands route handlers a NextRequest wrapper; the MCP handler gets a plain Request copy.
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  if (body && body.byteLength > MAX_BODY_BYTES) return Response.json({ error: "Request body too large." }, { status: 413 });
  return endpoint(new Request(request.url, { method: request.method, headers: request.headers, body }));
}

export const POST = serve;
export const GET = serve;
export const DELETE = serve;
