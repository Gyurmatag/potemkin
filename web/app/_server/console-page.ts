import { env } from "cloudflare:workers";
import { secret } from "@/lib/env";
import { currentUser } from "@/lib/auth-user";

/**
 * Console pages require a signed-in user: a Better Auth account (email code) or the operator's
 * passcode cookie (lib/auth-user.ts). A missing SESSION_SECRET counts as signed out, not an error.
 */
export async function consoleSignedIn(): Promise<boolean> {
  try {
    return (await currentUser()) !== null;
  } catch {
    return false;
  }
}

/**
 * Langfuse's session view for a Potemkin session: the traces that carry `langfuse.session.id` equal
 * to the session id. Null when LANGFUSE_PROJECT_ID is not set.
 * https://langfuse.com/docs/observability/features/sessions (read 2026-12-18)
 */
export function langfuseSessionUrl(sessionId: string): string | null {
  const projectId = secret("LANGFUSE_PROJECT_ID");
  const base = (env as unknown as Record<string, unknown>).LANGFUSE_BASE_URL;
  if (!projectId || typeof base !== "string" || !base.startsWith("https://")) return null;
  return `${base.replace(/\/+$/, "")}/project/${encodeURIComponent(projectId)}/sessions/${encodeURIComponent(sessionId)}`;
}
