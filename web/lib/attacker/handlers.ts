import { toLaunchStatus } from "@/lib/attacker/runs";
import { RunStateUpdate, type PendingLaunchResponse, type TheaterRpc } from "@/lib/types";

/**
 * Request handling behind /api/attacker/launch and /api/attacker/pending, with the bindings injected
 * so it is unit tested without a Worker (tests/attacker-routes.test.ts).
 * Launch: console session (passcode login) + rate limit, same-origin only. Pending: the runner's
 * bearer token (constant-time compare in lib/runner-auth.ts), a size-capped, zod-validated body.
 */
export const THEATER_TIMEOUT_MS = 5_000;
export const MAX_RUNNER_BODY_BYTES = 16 * 1024;

type Theater = Pick<TheaterRpc, "enqueueLaunch" | "takePendingLaunch" | "setRunState" | "attackerRuns">;

export type LaunchDeps = {
  requireConsole: (request: Request, route: string) => Promise<unknown>;
  theater: () => Theater;
};

export type RunnerDeps = {
  requireRunner: (request: Request) => Promise<Response | null>;
  theater: () => Theater;
};

const NO_STORE = { "cache-control": "no-store" };

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

export function withTimeout<T>(promise: Promise<T>, ms = THEATER_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Theater did not answer within ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function theaterCall<T>(call: () => Promise<T>): Promise<T | Response> {
  try {
    return await withTimeout(call());
  } catch (error) {
    console.warn(JSON.stringify({ msg: "attacker route: theater call failed", error: error instanceof Error ? error.name : "error" }));
    return json({ error: "The console could not reach the launch queue. Try again." }, 503);
  }
}

/** A browser POST from another site never carries the session cookie (SameSite=Lax); refuse it anyway. */
function crossOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin !== new URL(request.url).origin;
}

export async function handleLaunch(request: Request, deps: LaunchDeps): Promise<Response> {
  if (crossOrigin(request)) return json({ error: "Cross-origin launch refused." }, 403);
  const auth = await deps.requireConsole(request, "attacker-launch");
  if (auth instanceof Response) return auth;
  const result = await theaterCall(() => deps.theater().enqueueLaunch());
  if (result instanceof Response) return result;
  return json(result);
}

/** GET /api/attacker/launch: the latest launch, or null when the console has not queued one. */
export async function handleLaunchStatus(request: Request, deps: LaunchDeps): Promise<Response> {
  if (crossOrigin(request)) return json({ error: "Cross-origin launch refused." }, 403);
  const auth = await deps.requireConsole(request, "attacker-launch");
  if (auth instanceof Response) return auth;
  const runs = await theaterCall(() => deps.theater().attackerRuns(1));
  if (runs instanceof Response) return runs;
  return json(toLaunchStatus(runs[0] ?? null));
}

export async function handleClaim(request: Request, deps: RunnerDeps): Promise<Response> {
  const denied = await deps.requireRunner(request);
  if (denied) return denied;
  const launch = await theaterCall(() => deps.theater().takePendingLaunch());
  if (launch instanceof Response) return launch;
  return json({ launch } satisfies PendingLaunchResponse);
}

export async function handleRunState(request: Request, deps: RunnerDeps): Promise<Response> {
  const denied = await deps.requireRunner(request);
  if (denied) return denied;
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_RUNNER_BODY_BYTES) return json({ error: "Body too large." }, 413);
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_RUNNER_BODY_BYTES) return json({ error: "Body too large." }, 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  const parsed = RunStateUpdate.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return json({ error: `Invalid body: ${issue?.path.join(".") || "root"} ${issue?.message ?? ""}`.trim() }, 400);
  }
  const { launchId, state, outcome, usage } = parsed.data;
  const run = await theaterCall(() => deps.theater().setRunState(launchId, state, { outcome, usage }));
  if (run instanceof Response) return run;
  if (!run) return json({ error: "Unknown launch id." }, 404);
  return json(run);
}
