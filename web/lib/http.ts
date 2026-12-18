import type { z } from "zod";

/**
 * Small HTTP helpers shared by the route handlers.
 * Errors are always `{ error: string }` (lib/types.ts ApiError).
 */

/**
 * Route stub from task 01: the contract (path, method, auth, types in lib/types.ts) is fixed, the
 * implementation belongs to `owner` (docs/ARCHITECTURE.md section 10; cursor/01-skeleton.md 5a).
 */
export function notImplemented(route: string, owner: string): Response {
  return Response.json(
    { error: `${route} is not implemented yet (task ${owner}).`, owner },
    { status: 501, headers: { "cache-control": "no-store" } },
  );
}

/** Parses a JSON body with a zod schema; returns the data or a 400 response. */
export async function parseJson<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<{ data: z.infer<T> } | Response> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json(
      { error: `Invalid body: ${issue?.path.join(".") || "root"} ${issue?.message ?? ""}`.trim() },
      { status: 400 },
    );
  }
  return { data: parsed.data };
}
