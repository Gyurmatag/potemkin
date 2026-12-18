import { z } from "zod";
import { describeError, errorLine, WELCOME_TIMEOUT_MS, type WelcomeFetch, type WelcomeOptions } from "./result";

/**
 * Apify, Actor `apify/rag-web-browser` run synchronously
 * (https://docs.apify.com/api/v2/actor-run-sync-get-dataset-items-post, https://apify.com/apify/rag-web-browser,
 * read 2026-12-18): `POST /v2/acts/apify~rag-web-browser/run-sync-get-dataset-items`, token in
 * `Authorization: Bearer`, the body is the Actor input; success is 201 with a JSON array of dataset items.
 * A URL as `query` fetches that one page (no search). Input fields checked against the Actor's published
 * build schema (`scrapingTool` enum `raw-http` | `browser-playwright`, `requestTimeoutSecs` 1..300).
 * `raw-http` is the documented faster tool. `timeout` (run seconds) and `memory` (MB) bound the run,
 * `maxTotalChargeUsd` bounds its pay-per-event cost.
 */
export const APIFY_RUN_URL =
  "https://api.apify.com/v2/acts/apify~rag-web-browser/run-sync-get-dataset-items?timeout=60&memory=4096&maxTotalChargeUsd=0.1";

/** Cheap key check: `GET /v2/users/me` (https://docs.apify.com/api/v2/users-me-get, read 2026-12-18). */
export const APIFY_ME_URL = "https://api.apify.com/v2/users/me";

const DatasetItems = z.array(
  z.object({
    crawl: z.object({ httpStatusCode: z.number().int().nullish() }).nullish(),
    markdown: z.string().nullish(),
    text: z.string().nullish(),
  }),
);

/** Only the presence of the account id is checked; /status is public, so no account detail is shown. */
const MeResponse = z.object({ data: z.object({ id: z.string() }) });

export function parseApifyItems(body: unknown): { status?: number; chars: number } | null {
  const parsed = DatasetItems.safeParse(body);
  if (!parsed.success || parsed.data.length === 0) return null;
  const [item] = parsed.data;
  return { status: item.crawl?.httpStatusCode ?? undefined, chars: (item.markdown ?? item.text ?? "").length };
}

/** Apify's RAG Web Browser fetches our target once, as any well-behaved agent would. */
export async function apifyFetchTarget(options: WelcomeOptions): Promise<WelcomeFetch> {
  const { key, targetUrl, span } = options;
  if (!key) {
    span?.end({ "welcome.configured": false });
    return { service: "apify", ok: false, configured: false, ms: 0, error: "APIFY_TOKEN is not set." };
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const started = performance.now();
  const ms = () => Math.round(performance.now() - started);
  try {
    const response = await fetchImpl(APIFY_RUN_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        query: targetUrl,
        maxResults: 1,
        scrapingTool: "raw-http",
        outputFormats: ["markdown"],
        requestTimeoutSecs: 30,
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? WELCOME_TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      const error = errorLine(response.status, body);
      span?.end({ "http.status_code": response.status }, new Error(error));
      return { service: "apify", ok: false, configured: true, ms: ms(), error };
    }
    const page = parseApifyItems(body);
    if (!page) {
      span?.end({ "http.status_code": response.status }, new Error("no dataset item"));
      return { service: "apify", ok: false, configured: true, ms: ms(), error: "The Actor run returned no page." };
    }
    span?.end({ "http.status_code": response.status, "welcome.target_status": page.status, "welcome.chars": page.chars });
    return { service: "apify", ok: true, configured: true, ms: ms(), status: page.status, chars: page.chars };
  } catch (error) {
    span?.end({}, error);
    return { service: "apify", ok: false, configured: true, ms: ms(), error: describeError(error) };
  }
}

/** Proves the token is accepted without starting a run. Throws with a key-free message otherwise. */
export async function apifyKeyCheck(key: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const response = await fetchImpl(APIFY_ME_URL, {
    headers: { authorization: `Bearer ${key}`, accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  const body = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) throw new Error(errorLine(response.status, body));
  const parsed = MeResponse.safeParse(body);
  if (!parsed.success) throw new Error("Unexpected answer from Apify.");
  return "Token accepted (no run started).";
}
