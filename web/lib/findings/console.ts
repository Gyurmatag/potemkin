import type { FindingActor, FindingChange } from "./types";

/**
 * Helpers for the console routes (app/api/findings/**). Pure.
 * A human in the console acts as "console" (or "console: <name>" when the UI sends a name); agents
 * cannot use that name (lib/findings/mcp.ts), so a console claim is always a human's.
 */
export function consoleActor(name: string | undefined): FindingActor {
  return { kind: "console", name: name ? `console: ${name}` : "console" };
}

const NO_STORE = { "cache-control": "no-store" };

export function changeResponse(change: FindingChange): Response {
  if (change.ok) return Response.json({ finding: change.finding, changed: change.changed }, { headers: NO_STORE });
  if (change.reason === "not_found") return Response.json({ error: "No finding with this id." }, { status: 404, headers: NO_STORE });
  if (change.reason === "resolved") return Response.json({ error: "This finding is already resolved." }, { status: 409, headers: NO_STORE });
  return Response.json(
    { error: `This finding is claimed by ${change.finding?.claimedBy ?? "someone else"}.` },
    { status: 409, headers: NO_STORE },
  );
}

export function d1Failure(route: string, error: unknown): Response {
  console.error(JSON.stringify({ msg: `${route} failed`, error: error instanceof Error ? error.name : "error" }));
  return Response.json({ error: "Findings could not be read from D1." }, { status: 503, headers: NO_STORE });
}
