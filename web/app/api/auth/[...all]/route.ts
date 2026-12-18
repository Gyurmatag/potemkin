import { getAuth } from "@/lib/auth";
import { limitRequest } from "@/lib/rate-limit";

/**
 * Better Auth's endpoints under /api/auth/* (email code send, sign in, session, sign out).
 * Better Auth wants a plain Request (vinext hands route handlers a NextRequest wrapper).
 */
async function handle(request: Request): Promise<Response> {
  if (request.method === "POST") {
    const limited = await limitRequest(request, "auth");
    if (limited) return limited;
  }
  const auth = await getAuth();
  return auth.handler(new Request(request.url, { method: request.method, headers: request.headers, body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer() }));
}

export const GET = handle;
export const POST = handle;
