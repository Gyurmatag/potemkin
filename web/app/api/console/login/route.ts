import { secret } from "@/lib/env";
import { limitRequest } from "@/lib/rate-limit";
import { createSessionCookie } from "@/lib/session";
import { passcodeMatches } from "@/lib/session-core";

/** Console sign-in with CONSOLE_PASSCODE. Rate limited per IP against guessing. */
export async function POST(request: Request) {
  const limited = await limitRequest(request, "console-login");
  if (limited) return limited;
  const expected = secret("CONSOLE_PASSCODE");
  if (!expected) return Response.json({ error: "CONSOLE_PASSCODE is not set." }, { status: 503 });
  let passcode = "";
  try {
    const body = (await request.json()) as { passcode?: unknown };
    passcode = typeof body.passcode === "string" ? body.passcode : "";
  } catch {
    return Response.json({ error: "Send JSON: { passcode }." }, { status: 400 });
  }
  if (!(await passcodeMatches(passcode, expected))) {
    return Response.json({ error: "Wrong passcode." }, { status: 401 });
  }
  return Response.json({ ok: true }, { headers: { "set-cookie": await createSessionCookie() } });
}
