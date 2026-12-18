import { cookies } from "next/headers";
import { secret } from "@/lib/env";
import { SESSION_TTL_MS, signSession, verifySession, type SessionPayload } from "@/lib/session-core";

/** `__Host-` prefix: Secure, Path=/, no Domain, so no other subdomain of shiwa.io can set or read it. */
export const SESSION_COOKIE = "__Host-console";

function sessionSecret(): string {
  const value = secret("SESSION_SECRET");
  if (!value) throw new Error("SESSION_SECRET is not set.");
  return value;
}

export async function createSessionCookie(): Promise<string> {
  const payload: SessionPayload = { sid: crypto.randomUUID(), role: "console", exp: Date.now() + SESSION_TTL_MS };
  const token = await signSession(payload, sessionSecret());
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

/** For server components. */
export async function currentSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value, sessionSecret());
}

/** For route handlers. */
export async function sessionFromRequest(request: Request): Promise<SessionPayload | null> {
  const header = request.headers.get("cookie") ?? "";
  const token = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  return verifySession(token, sessionSecret());
}
