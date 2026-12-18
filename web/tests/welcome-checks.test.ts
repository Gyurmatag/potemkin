import { describe, expect, it } from "vitest";
import { APIFY_ME_URL, APIFY_RUN_URL, apifyFetchTarget, apifyKeyCheck, parseApifyItems } from "@/lib/welcome/apify";
import { OLOSTEP_CREDITS_URL, OLOSTEP_SCRAPES_URL, olostepFetchTarget, olostepKeyCheck, parseOlostepScrape } from "@/lib/welcome/olostep";
import type { SpanLike } from "@/lib/welcome/result";

const TARGET = "https://potemkin-ctf.shiwa.io/";
const KEY = "test-key-not-real";

type Seen = { method: string; url: string; headers: Record<string, string>; body: unknown };

function mockFetch(respond: (seen: Seen) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const entry: Seen = {
      method: init?.method ?? "GET",
      url: String(input),
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    };
    seen.push(entry);
    return respond(entry);
  }) as typeof fetch;
  return { fetchImpl, seen };
}

function recordingSpan() {
  const ends: { attributes?: Record<string, unknown>; error?: unknown }[] = [];
  const span: SpanLike = { end: (attributes, error) => ends.push({ attributes, error }) };
  return { span, ends };
}

describe("Olostep: one scrape of our own target", () => {
  it("sends url_to_scrape and markdown with a bearer key, and reads status and length", async () => {
    const { fetchImpl, seen } = mockFetch(() =>
      Response.json({
        id: "scrape_1",
        object: "scrape",
        result: { markdown_content: "# Acme Invoices", html_content: null, page_metadata: { status_code: 200, title: "Acme" } },
      }),
    );
    const { span, ends } = recordingSpan();
    const result = await olostepFetchTarget({ key: KEY, targetUrl: TARGET, fetchImpl, span });
    expect(result).toMatchObject({ service: "olostep", ok: true, configured: true, status: 200, chars: 15 });
    expect(seen[0].method).toBe("POST");
    expect(seen[0].url).toBe(OLOSTEP_SCRAPES_URL);
    expect(seen[0].headers.authorization).toBe(`Bearer ${KEY}`);
    expect(seen[0].body).toEqual({ url_to_scrape: TARGET, formats: ["markdown"] });
    expect(ends).toHaveLength(1);
    expect(JSON.stringify(ends)).not.toContain(KEY);
  });

  it("does not call anything without a key", async () => {
    const { fetchImpl, seen } = mockFetch(() => Response.json({}));
    const result = await olostepFetchTarget({ key: undefined, targetUrl: TARGET, fetchImpl });
    expect(result).toEqual({ service: "olostep", ok: false, configured: false, ms: 0, error: "OLOSTEP_API_KEY is not set." });
    expect(seen).toHaveLength(0);
  });

  it("turns an error body into a short line without the key", async () => {
    const { fetchImpl } = mockFetch(() =>
      Response.json({ object: "error", code: "invalid_api_key", status: 401, title: "Invalid or missing API key" }, { status: 401 }),
    );
    const result = await olostepFetchTarget({ key: KEY, targetUrl: TARGET, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.configured).toBe(true);
    expect(result.error).toBe("HTTP 401: Invalid or missing API key");
    expect(result.error).not.toContain(KEY);
  });

  it("reports an unexpected answer and a timeout", async () => {
    const odd = await olostepFetchTarget({ key: KEY, targetUrl: TARGET, fetchImpl: mockFetch(() => Response.json({ nope: true })).fetchImpl });
    expect(odd).toMatchObject({ ok: false, error: "Olostep sent an unexpected answer." });
    const timeout = mockFetch(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    const late = await olostepFetchTarget({ key: KEY, targetUrl: TARGET, fetchImpl: timeout.fetchImpl });
    expect(late).toMatchObject({ ok: false, configured: true, error: "No answer within the timeout." });
  });

  it("parses only the fields it uses", () => {
    expect(parseOlostepScrape({ result: { markdown_content: null } })).toEqual({ status: undefined, chars: 0 });
    expect(parseOlostepScrape({ result: "x" })).toBeNull();
  });

  it("checks the key on the credits endpoint", async () => {
    const ok = mockFetch(() => Response.json({ credits: 480, allow_usage: true }));
    await expect(olostepKeyCheck(KEY, ok.fetchImpl)).resolves.toBe("Key accepted; 480 credits left.");
    expect(ok.seen[0]).toMatchObject({ method: "GET", url: OLOSTEP_CREDITS_URL });
    const bad = mockFetch(() => Response.json({ invalid_api_key: true, message: "Your API key is invalid." }, { status: 402 }));
    await expect(olostepKeyCheck(KEY, bad.fetchImpl)).rejects.toThrow("HTTP 402: Your API key is invalid.");
  });
});

describe("Apify: one RAG Web Browser run on our own target", () => {
  it("runs the Actor synchronously with the target as the query and reads the first item", async () => {
    const { fetchImpl, seen } = mockFetch(
      () =>
        new Response(
          JSON.stringify([{ crawl: { httpStatusCode: 200, requestStatus: "handled" }, metadata: { url: TARGET }, markdown: "Acme Invoices (demo)" }]),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
    );
    const { span, ends } = recordingSpan();
    const result = await apifyFetchTarget({ key: KEY, targetUrl: TARGET, fetchImpl, span });
    expect(result).toMatchObject({ service: "apify", ok: true, configured: true, status: 200, chars: 20 });
    expect(seen[0].method).toBe("POST");
    expect(seen[0].url).toBe(APIFY_RUN_URL);
    expect(seen[0].url).toContain("/v2/acts/apify~rag-web-browser/run-sync-get-dataset-items");
    expect(seen[0].url).not.toContain("token=");
    expect(seen[0].headers.authorization).toBe(`Bearer ${KEY}`);
    expect(seen[0].body).toMatchObject({ query: TARGET, maxResults: 1, scrapingTool: "raw-http" });
    expect(JSON.stringify(ends)).not.toContain(KEY);
  });

  it("does not call anything without a token", async () => {
    const { fetchImpl, seen } = mockFetch(() => Response.json([]));
    const result = await apifyFetchTarget({ key: undefined, targetUrl: TARGET, fetchImpl });
    expect(result).toEqual({ service: "apify", ok: false, configured: false, ms: 0, error: "APIFY_TOKEN is not set." });
    expect(seen).toHaveLength(0);
  });

  it("reads Apify's error object and an empty dataset", async () => {
    const timeout = mockFetch(() =>
      Response.json({ error: { type: "run-timeout-exceeded", message: "Actor run exceeded the timeout" } }, { status: 408 }),
    );
    expect(await apifyFetchTarget({ key: KEY, targetUrl: TARGET, fetchImpl: timeout.fetchImpl })).toMatchObject({
      ok: false,
      error: "HTTP 408: Actor run exceeded the timeout",
    });
    const empty = mockFetch(() => new Response("[]", { status: 201 }));
    expect(await apifyFetchTarget({ key: KEY, targetUrl: TARGET, fetchImpl: empty.fetchImpl })).toMatchObject({
      ok: false,
      error: "The Actor run returned no page.",
    });
  });

  it("parses only the fields it uses", () => {
    expect(parseApifyItems([{ text: "abc" }])).toEqual({ status: undefined, chars: 3 });
    expect(parseApifyItems({ items: [] })).toBeNull();
  });

  it("checks the token on users/me without showing account details", async () => {
    const ok = mockFetch(() => Response.json({ data: { id: "u1", username: "someone" } }));
    const line = await apifyKeyCheck(KEY, ok.fetchImpl);
    expect(line).toBe("Token accepted (no run started).");
    expect(line).not.toContain("someone");
    expect(ok.seen[0]).toMatchObject({ method: "GET", url: APIFY_ME_URL });
    const bad = mockFetch(() =>
      Response.json({ error: { type: "user-or-token-not-found", message: "User was not found or authentication token is not valid" } }, { status: 401 }),
    );
    await expect(apifyKeyCheck(KEY, bad.fetchImpl)).rejects.toThrow("HTTP 401: User was not found");
  });
});
