import { clearSessionCookie } from "@/lib/session";

export function POST() {
  return Response.json({ ok: true }, { headers: { "set-cookie": clearSessionCookie() } });
}
