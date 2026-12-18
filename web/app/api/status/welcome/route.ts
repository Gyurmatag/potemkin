import { env } from "cloudflare:workers";
import { requireConsole } from "@/lib/console-session";
import { secret } from "@/lib/env";
import { startTrace } from "@/lib/obs/langfuse";
import { apifyFetchTarget } from "@/lib/welcome/apify";
import { olostepFetchTarget } from "@/lib/welcome/olostep";
import type { WelcomeResponse, WelcomeSession } from "@/lib/welcome/result";

/**
 * "Agents are welcome" (DECISIONS S28): Olostep and Apify each fetch our own public target once, then
 * this reads the target sessions D1 recorded in the last two minutes, so the console can show how those
 * visits were classified. Only honeytoken use or an exploit payload confirms an attacker (AGENTS rule 8),
 * so a plain fetch by a well-behaved agent should stay "normal".
 *
 * The URL is always TARGET_HOST from the Worker config, never taken from the request. Operator only
 * (requireConsole answers 403 to accounts on POST): each run spends Olostep credits and an Apify run.
 * Two outbound fetches at most at a time (Workers allow 6 waiting for headers).
 */
const WINDOW_MS = 2 * 60_000;
const SESSION_LIMIT = 20;

export async function POST(request: Request) {
  const auth = await requireConsole(request, "status-welcome");
  if (auth instanceof Response) return auth;

  const olostepKey = secret("OLOSTEP_API_KEY");
  const apifyKey = secret("APIFY_TOKEN");
  const missing = [olostepKey ? null : "OLOSTEP_API_KEY", apifyKey ? null : "APIFY_TOKEN"].filter(Boolean);
  if (missing.length > 0) {
    return Response.json(
      { error: `Not configured: ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} not set as a Worker secret.`, missing },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }

  const targetUrl = `https://${env.TARGET_HOST}/`;
  const startedAt = Date.now();
  const trace = startTrace("welcome.check", { "langfuse.trace.tags": "welcome" });
  const [olostep, apify] = await Promise.all([
    olostepFetchTarget({ key: olostepKey, targetUrl, span: trace.span("olostep.scrape", { "welcome.service": "olostep" }) }),
    apifyFetchTarget({ key: apifyKey, targetUrl, span: trace.span("apify.rag-web-browser", { "welcome.service": "apify" }) }),
  ]);
  void trace.flush();

  // Everything first seen since the run started, or in the last two minutes if the run was quick.
  // Target (edge) sessions only: tag sessions carry a site.
  const since = Math.min(startedAt, Date.now() - WINDOW_MS);
  const { results } = await env.DB.prepare(
    `SELECT tag, classification, ua, first_seen AS firstSeen FROM sessions
     WHERE first_seen >= ? AND site IS NULL ORDER BY first_seen DESC LIMIT ?`,
  )
    .bind(since, SESSION_LIMIT)
    .all<WelcomeSession>();

  const body: WelcomeResponse = { target: targetUrl, checkedAt: new Date().toISOString(), olostep, apify, sessions: results };
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}
