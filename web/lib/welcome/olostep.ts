import { z } from "zod";
import { describeError, errorLine, WELCOME_TIMEOUT_MS, type WelcomeFetch, type WelcomeOptions } from "./result";

/**
 * Olostep scrape API (https://docs.olostep.com/api-reference/scrapes/create, read 2026-12-18):
 * `POST https://api.olostep.com/v1/scrapes`, `Authorization: Bearer <key>`, body
 * `{ url_to_scrape, formats: ["markdown"] }`. Synchronous; Olostep answers 504 after its own ~55 s budget.
 * Only the fields used here are parsed.
 */
export const OLOSTEP_SCRAPES_URL = "https://api.olostep.com/v1/scrapes";

/**
 * Cheap key check: `GET https://api.olostep.com/user/credits/info` (no /v1 prefix,
 * https://docs.olostep.com/api-reference/billing/credits-info, read 2026-12-18). A read of the credit
 * balance; an unknown key answers 402 `invalid_api_key`.
 */
export const OLOSTEP_CREDITS_URL = "https://api.olostep.com/user/credits/info";

const ScrapeResponse = z.object({
  id: z.string().optional(),
  result: z.object({
    markdown_content: z.string().nullish(),
    page_metadata: z.object({ status_code: z.number().int().nullish() }).nullish(),
  }),
});

const CreditsResponse = z.object({ credits: z.number().nullish(), allow_usage: z.boolean().nullish() });

export function parseOlostepScrape(body: unknown): { status?: number; chars: number } | null {
  const parsed = ScrapeResponse.safeParse(body);
  if (!parsed.success) return null;
  const { result } = parsed.data;
  return { status: result.page_metadata?.status_code ?? undefined, chars: result.markdown_content?.length ?? 0 };
}

/** Olostep fetches our target once, as any well-behaved scraping agent would. */
export async function olostepFetchTarget(options: WelcomeOptions): Promise<WelcomeFetch> {
  const { key, targetUrl, span } = options;
  if (!key) {
    span?.end({ "welcome.configured": false });
    return { service: "olostep", ok: false, configured: false, ms: 0, error: "OLOSTEP_API_KEY is not set." };
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const started = performance.now();
  const ms = () => Math.round(performance.now() - started);
  try {
    const response = await fetchImpl(OLOSTEP_SCRAPES_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ url_to_scrape: targetUrl, formats: ["markdown"] }),
      signal: AbortSignal.timeout(options.timeoutMs ?? WELCOME_TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      const error = errorLine(response.status, body);
      span?.end({ "http.status_code": response.status }, new Error(error));
      return { service: "olostep", ok: false, configured: true, ms: ms(), error };
    }
    const page = parseOlostepScrape(body);
    if (!page) {
      span?.end({ "http.status_code": response.status }, new Error("unexpected scrape response"));
      return { service: "olostep", ok: false, configured: true, ms: ms(), error: "Olostep sent an unexpected answer." };
    }
    span?.end({ "http.status_code": response.status, "welcome.target_status": page.status, "welcome.chars": page.chars });
    return { service: "olostep", ok: true, configured: true, ms: ms(), status: page.status, chars: page.chars };
  } catch (error) {
    span?.end({}, error);
    return { service: "olostep", ok: false, configured: true, ms: ms(), error: describeError(error) };
  }
}

/** Proves the key is accepted without scraping anything. Throws with a key-free message otherwise. */
export async function olostepKeyCheck(key: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const response = await fetchImpl(OLOSTEP_CREDITS_URL, {
    headers: { authorization: `Bearer ${key}`, accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  const body = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) throw new Error(errorLine(response.status, body));
  const parsed = CreditsResponse.safeParse(body);
  if (!parsed.success) throw new Error("Unexpected answer from Olostep.");
  const { credits, allow_usage: allowUsage } = parsed.data;
  if (allowUsage === false) throw new Error("Key accepted, but Olostep does not allow usage on this account.");
  return credits === null || credits === undefined ? "Key accepted." : `Key accepted; ${credits} credits left.`;
}
