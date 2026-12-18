import { exports } from "cloudflare:workers";
import { requiredSecret } from "../../lib/env";
import type { ObserveDecision, ServedBy, SessionHoneytokens, TargetContext, TripwireKind } from "../../lib/types";
import * as village from "../../lib/village";
import { isCtfPath, serveRealTarget } from "../target";
import { hmacHex } from "./crypto";
import { deriveSessionHoneytokens, deriveTag } from "./honeytoken-core";
import { buildRequestMeta } from "./request-meta";
import { resolveSessionKey, sidCookie, type SessionKey } from "./session-key";

/**
 * Everything on TARGET_HOST (potemkin-ctf.shiwa.io, and potemkin-ctf.localhost in local dev) enters
 * here (worker/index.ts). The pipeline (ARCHITECTURE 2, cursor/05-edge.md):
 *
 *   session key (acme_sid cookie, else the header fingerprint; worker/edge/session-key.ts)
 *   -> TARGET_RATE_LIMITER keyed on the session key, never the IP (429 when exceeded)
 *   -> Session.observe (deterministic classification, honeytokens, the route)
 *   -> tarpit (suspect sessions on /api/v1/*)
 *   -> /ctf, /ctf/* and /.well-known/security.txt: always the real target;
 *      route "village": the session's shadow (village.proxy); otherwise the real target
 *   -> Session.record after the response (waitUntil).
 *
 * It never fails closed: when the Session DO, the village or a secret is unavailable, the request is
 * served by the real target (with the tarpit where it applies) and the reason is logged and, for the
 * village, shown on the console by the Session DO.
 * https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ (read 2026-12-18)
 * https://developers.cloudflare.com/durable-objects/best-practices/create-durable-object-stubs-and-send-requests/ (read 2026-12-18)
 */

/** Parameters (hackathon values, not a weaker design). */
const OBSERVE_TIMEOUT_MS = 3_000;
/** Optional internal header from village.proxy: "generated" when the village keeper wrote the answer. */
const SERVED_BY_HEADER = "x-potemkin-served-by";

function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 200);
  return String(error).slice(0, 200);
}

function log(msg: string, fields: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ msg, ...fields }));
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function tarpitMs(env: Env): number {
  const value = Number(env.TARPIT_MS);
  return Number.isFinite(value) && value >= 0 ? Math.min(value, 10_000) : 1_500;
}

type SessionStub = ReturnType<typeof exports.Session.getByName>;

function targetContext(env: Env, ctx: ExecutionContext, input: { sessionTag: string; honeytokens: SessionHoneytokens; authSecret: string; stub: SessionStub | null }): TargetContext {
  return {
    sessionTag: input.sessionTag,
    honeytokens: input.honeytokens,
    authSecret: input.authSecret,
    // A text var, typed as its literal value; compare as a string so flipping it needs no code change.
    ctfOpen: String(env.CTF_OPEN) === "true",
    publicOrigin: `https://${env.TARGET_HOST}`,
    reportTripwire(kind: TripwireKind, detail: string) {
      const stub = input.stub;
      if (!stub) return;
      try {
        ctx.waitUntil(
          stub.tripwire(kind, String(detail ?? "").slice(0, 300)).catch((error: unknown) => {
            log("tripwire report failed", { kind, error: describe(error) });
          }),
        );
      } catch {
        // Fire and forget: a tripwire never breaks the page.
      }
    },
  };
}

/** Honeytokens for a request whose Session DO did not answer: valid MACs, attributable only to this key. */
async function degradedTokens(keyHash: string): Promise<{ sessionTag: string; honeytokens: SessionHoneytokens }> {
  const secretValue = requiredSecret("HONEYTOKEN_SECRET");
  const sessionTag = await deriveTag(secretValue, `degraded:${keyHash}`);
  return { sessionTag, honeytokens: await deriveSessionHoneytokens(secretValue, sessionTag) };
}

/** The village keeper for a shadow 404 (lib/village keep); null keeps the shadow's own 404. */
async function keeper(stub: SessionStub, decision: ObserveDecision, url: URL): Promise<Response | null> {
  try {
    const context = await stub.listArtifacts();
    const artifact = await village.keep(decision.sessionId, `${url.pathname}${url.search}`, context, decision.honeytokens);
    return artifact ? village.artifactResponse(artifact) : null;
  } catch (error) {
    log("village keeper failed; serving the shadow's 404", { error: describe(error) });
    return null;
  }
}

/** The session cookie and the target's baseline headers; the target's own CSP is never replaced. */
function finish(response: Response, key: SessionKey | null): Response {
  if (response.status < 200 || response.status > 599) return response;
  const out = new Response(response.body, response);
  out.headers.delete(SERVED_BY_HEADER);
  if (key?.newSid) out.headers.append("Set-Cookie", sidCookie(key.newSid));
  if (!out.headers.has("X-Robots-Tag")) out.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (!out.headers.has("X-Content-Type-Options")) out.headers.set("X-Content-Type-Options", "nosniff");
  if (!out.headers.has("Referrer-Policy")) out.headers.set("Referrer-Policy", "no-referrer");
  return out;
}

/** Per-isolate fallback secret, only for a request whose configuration is broken (never persisted). */
let emergencySecret: string | null = null;

/**
 * Last resort when the pipeline itself failed before serving (for example a missing secret): the real
 * target with throwaway honeytokens, so the site stays up. Logged; never a 500 from the edge.
 */
async function emergency(request: Request, env: Env, ctx: ExecutionContext, error: unknown): Promise<Response> {
  log("edge pipeline failed; serving the real target without a session", { error: describe(error) });
  emergencySecret ??= crypto.randomUUID() + crypto.randomUUID();
  const sessionTag = await deriveTag(emergencySecret, "emergency");
  const honeytokens = await deriveSessionHoneytokens(emergencySecret, sessionTag);
  try {
    return finish(await serveRealTarget(request, env, targetContext(env, ctx, { sessionTag, honeytokens, authSecret: emergencySecret, stub: null })), null);
  } catch (failure) {
    log("real target failed", { error: describe(failure) });
    return new Response("Acme Invoices is temporarily unavailable. Please try again shortly.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "Retry-After": "30" },
    });
  }
}

export async function edgePipeline(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  let served = false;
  try {
    return await pipeline(request, env, ctx, () => {
      served = true;
    });
  } catch (error) {
    if (!served) return emergency(request, env, ctx, error);
    // The target itself failed while serving: no second attempt (a POST must not run twice).
    log("target failed while serving", { error: describe(error) });
    return new Response("Acme Invoices is temporarily unavailable. Please try again shortly.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "Retry-After": "30" },
    });
  }
}

async function pipeline(request: Request, env: Env, ctx: ExecutionContext, serving: () => void): Promise<Response> {
  const started = Date.now();
  const pathname = new URL(request.url).pathname;
  const authSecret = await hmacHex(requiredSecret("SESSION_SECRET"), "potemkin:acme-target:auth:v1");

  // 1. Session key (never the IP alone; the raw IP stays in this function).
  const key = await resolveSessionKey(
    {
      cookieHeader: request.headers.get("cookie"),
      ip: request.headers.get("cf-connecting-ip") ?? "local",
      ua: request.headers.get("user-agent") ?? "",
      accept: request.headers.get("accept") ?? "",
      acceptEncoding: request.headers.get("accept-encoding") ?? "",
      acceptLanguage: request.headers.get("accept-language") ?? "",
    },
    requiredSecret("SESSION_SALT_SECRET"),
    started,
  );

  // 2. Rate limit per session key. A limiter error never blocks the request.
  try {
    const { success } = await env.TARGET_RATE_LIMITER.limit({ key: `target:${key.keyHash}` });
    if (!success) {
      return finish(
        Response.json({ error: "Too many requests. Wait a minute and try again." }, { status: 429, headers: { "Retry-After": "60" } }),
        key,
      );
    }
  } catch (error) {
    log("target rate limiter failed", { error: describe(error) });
  }

  // 3. Observe: the Session DO classifies the request and decides the route.
  const meta = await buildRequestMeta(request, key.ipHash, started);
  const stub = exports.Session.getByName(key.keyHash);
  let decision: ObserveDecision | null = null;
  try {
    decision = await withTimeout(stub.observe(meta, key.keyHash), OBSERVE_TIMEOUT_MS, "Session.observe");
  } catch (error) {
    log("session observe failed; serving the real target", { error: describe(error) });
  }
  const identity = decision ? { sessionTag: decision.sessionTag, honeytokens: decision.honeytokens } : await degradedTokens(key.keyHash);
  const context = targetContext(env, ctx, { ...identity, authSecret, stub: decision ? stub : null });

  // 4. Tarpit for suspect sessions on the API.
  if (decision && decision.tarpitMs > 0) await scheduler.wait(decision.tarpitMs);

  // 5. Route. The CTF pages are always the real ones.
  let response: Response;
  let servedBy: ServedBy = "real";
  serving();
  if (decision?.route === "village" && decision.assignment && !isCtfPath(pathname)) {
    const hasBody = request.body !== null && request.method !== "GET" && request.method !== "HEAD";
    // The clone keeps the body for the real target when the proxy has consumed it (the types of clone() differ).
    const fallback = hasBody ? (request.clone() as unknown as Request) : request;
    try {
      const proxied = await village.proxy(request, decision.assignment);
      servedBy = proxied.headers.get(SERVED_BY_HEADER) === "generated" ? "generated" : "village";
      response = proxied;
      // A path the shadow does not have: the village keeper writes it (cached per session, budgeted).
      if (proxied.status === 404 && (request.method === "GET" || request.method === "HEAD")) {
        const generated = await keeper(stub, decision, new URL(request.url));
        if (generated) {
          await proxied.body?.cancel();
          response = generated;
          servedBy = "generated";
        }
      }
    } catch (error) {
      const reason = describe(error);
      log("village proxy failed; serving the real target", { error: reason });
      ctx.waitUntil(stub.villageFailed(reason).catch((failure: unknown) => log("village failure report failed", { error: describe(failure) })));
      if (pathname.startsWith("/api/v1/")) await scheduler.wait(tarpitMs(env));
      response = await serveRealTarget(fallback, env, context);
    }
  } else {
    response = await serveRealTarget(request, env, context);
  }

  // 6. Record after the response (status, served_by, latency).
  if (decision) {
    const status = response.status;
    const latencyMs = Date.now() - started;
    ctx.waitUntil(
      stub.record({ requestId: meta.requestId, status, servedBy, latencyMs }).catch((error: unknown) => {
        log("session record failed", { error: describe(error) });
      }),
    );
  }
  return finish(response, key);
}
