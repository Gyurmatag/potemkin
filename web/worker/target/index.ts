import type { TargetContext } from "./shared/contract";

/**
 * The real target on Workers (task 04 implements it): builds the D1-backed `AcmeDataPort` and serves
 * `createAcmeApp(port, ctx)` (shared/), with REAL_FLAG substituted at read time. The edge pipeline
 * (worker/edge, task 05) calls this for every request routed to the real target, after the session
 * decision; village requests never reach it.
 */
export async function serveRealTarget(_request: Request, _env: Env, _ctx: TargetContext): Promise<Response> {
  return new Response("Acme Invoices (demo) is coming soon.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
}
