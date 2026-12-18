import { headers } from "next/headers";
import { getAuth } from "@/lib/auth";
import { currentSession, sessionFromRequest } from "@/lib/session";

/**
 * Who is signed in: a Better Auth account (email code) or the console passcode (the operator).
 * `via: "passcode"` is the operator: the only one who may run cost-bearing console actions.
 */
export type CurrentUser = { id: string; email: string; name: string | null; via: "account" | "passcode" };

const OPERATOR: CurrentUser = { id: "operator", email: "operator@potemkin", name: "Operator", via: "passcode" };

async function accountFrom(requestHeaders: Headers): Promise<CurrentUser | null> {
  try {
    const auth = await getAuth();
    const result = await auth.api.getSession({ headers: requestHeaders });
    if (!result) return null;
    return { id: result.user.id, email: result.user.email, name: result.user.name || null, via: "account" };
  } catch {
    return null;
  }
}

/** For server components and pages. */
export async function currentUser(): Promise<CurrentUser | null> {
  try {
    if (await currentSession()) return OPERATOR;
  } catch {
    // no SESSION_SECRET (offline preview): fall through to accounts
  }
  return accountFrom(new Headers(await headers()));
}

/** For route handlers. */
export async function userFromRequest(request: Request): Promise<CurrentUser | null> {
  try {
    if (await sessionFromRequest(request)) return OPERATOR;
  } catch {
    // no SESSION_SECRET: fall through
  }
  return accountFrom(request.headers);
}

/** The account's Better Auth session id, for rate-limit keys. */
export async function accountSessionId(request: Request): Promise<string | null> {
  try {
    const auth = await getAuth();
    const result = await auth.api.getSession({ headers: request.headers });
    return result?.session.id ?? null;
  } catch {
    return null;
  }
}
