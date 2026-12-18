import { exports, waitUntil } from "cloudflare:workers";
import { claimBounty } from "@/lib/chain";
import { requiredSecret, secret } from "@/lib/env";
import { createCtfApp } from "./ctf";
import { createD1Port } from "./d1-port";
import { createAcmeApp } from "./shared";
import type { TargetContext } from "./shared/contract";

/** The CTF infrastructure paths: the edge sends these here for every session, including village ones. */
export function isCtfPath(pathname: string): boolean {
  return pathname === "/ctf" || pathname.startsWith("/ctf/") || pathname === "/.well-known/security.txt";
}

/**
 * The real target on Workers (task 04): the D1-backed `AcmeDataPort` behind `createAcmeApp(port, ctx)`
 * (shared/), with REAL_FLAG substituted at read time, plus the CTF pages (ctf.ts), which are not part
 * of the Acme app. The edge pipeline (worker/edge, task 05) calls this for every request routed to the
 * real target after the session decision, and for /ctf, /ctf/* and /.well-known/security.txt always.
 * Hono on Workers: https://hono.dev/docs/getting-started/cloudflare-workers (read 2026-12-18)
 */
export async function serveRealTarget(request: Request, env: Env, ctx: TargetContext): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (isCtfPath(pathname)) {
    const ctf = createCtfApp({
      db: env.DB,
      // A text var, typed as its literal value; compare as a string so flipping it needs no code change.
      ctx: { ...ctx, ctfOpen: String(env.CTF_OPEN) === "true" },
      realFlag: secret("REAL_FLAG"),
      hashKey: () => requiredSecret("SESSION_SALT_SECRET"),
      targetHost: String(env.TARGET_HOST),
      rateLimitPerMin: String(env.RATE_LIMIT_PER_MIN),
      bountyEurc: String(env.BOUNTY_EURC),
      publish: (event) => exports.Theater.getByName("main").publish(event),
      claimBounty,
      waitUntil,
    });
    return ctf.fetch(request);
  }
  const port = createD1Port(env.DB, () => secret("REAL_FLAG"));
  return createAcmeApp(port, ctx).fetch(request);
}
