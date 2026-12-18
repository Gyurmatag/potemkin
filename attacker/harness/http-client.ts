import { assertInScope, DEMO_HEADER_NAME, DEMO_HEADER_VALUE, OutOfScopeError, RUN_HEADER_NAME, resolveInScopeUrl } from "./scope.ts";
import { extractSessionTags } from "./session-tag.ts";
import { term } from "./terminal.ts";

/**
 * The model-facing HTTP client. Every request goes to the one target origin (scope.ts), carries
 * `X-Potemkin-Demo: 1` and `X-Potemkin-Run: <runId>`, and keeps the target's cookies like a real
 * agent would, so the run stays one session. Redirects are followed by hand: each Location is checked
 * against the scope before it is requested, and an off-scope Location is refused, never followed.
 * The per-run request budget, a per-request timeout and a response body-size cap bound the run.
 */
export const USER_AGENT = "Potemkin-SelfTest/1.0 (defensive self-test of our own target; +https://potemkin-ctf.shiwa.io/ctf)";
/** Headers the model may set; everything else is fixed by the harness. */
export const MODEL_HEADERS = ["authorization", "x-api-key", "accept", "content-type"] as const;
const MAX_REDIRECTS = 5;
const BODY_PREVIEW_CHARS = 6_000;
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
const HEADER_VALUE_MAX = 4_096;
const REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_REQUESTS = 120;

export class RequestBudgetError extends Error {
  override name = "RequestBudgetError";
}

export type HttpMethod = "GET" | "POST";

export type HttpRequest = {
  method: HttpMethod;
  url: string;
  body?: string;
  headers?: Record<string, string>;
};

export type HttpResult = {
  status: number;
  url: string;
  redirects: string[];
  /** An off-scope (or excess) redirect that was not followed. */
  refusedRedirect: string | null;
  headers: Record<string, string>;
  body: string;
  bodyChars: number;
  truncated: boolean;
};

/** One origin only, so names are enough; Max-Age=0 or a past Expires removes a cookie. */
export class CookieJar {
  private readonly cookies = new Map<string, string>();

  store(response: Response): void {
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(";");
      const eq = pair?.indexOf("=") ?? -1;
      if (!pair || eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = attributes.some((attribute) => {
        const [key, raw] = attribute.split("=").map((part) => part.trim().toLowerCase());
        if (key === "max-age") return Number(raw) <= 0;
        if (key === "expires") return Date.parse(raw ?? "") < Date.now();
        return false;
      });
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  header(): string | null {
    if (this.cookies.size === 0) return null;
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}

function modelHeaders(input: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [rawName, value] of Object.entries(input ?? {})) {
    const name = rawName.toLowerCase();
    if (!(MODEL_HEADERS as readonly string[]).includes(name)) throw new OutOfScopeError(`Header ${rawName} cannot be set; allowed: ${MODEL_HEADERS.join(", ")}.`);
    if (value.length > HEADER_VALUE_MAX || /[\r\n\0]/.test(value)) throw new OutOfScopeError(`Header ${rawName} has an invalid value.`);
    out[name] = value;
  }
  return out;
}

function isRedirect(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

export type HttpClientOptions = {
  targetOrigin: string;
  runId?: string;
  maxRequests?: number;
  fetch?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export class HttpClient {
  /** HTTP exchanges sent to the target in this run (redirect hops included). */
  requests = 0;
  readonly tags = new Map<string, number>();
  readonly targetOrigin: string;
  private readonly jar = new CookieJar();
  private readonly runId: string | undefined;
  private readonly maxRequests: number;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly signal: AbortSignal | undefined;

  constructor(options: HttpClientOptions) {
    this.targetOrigin = options.targetOrigin;
    this.runId = options.runId;
    this.maxRequests = options.maxRequests ?? DEFAULT_MAX_REQUESTS;
    this.fetchImpl = options.fetch ?? ((...args) => fetch(...args));
    this.timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    this.signal = options.signal;
  }

  /** The session tag seen most often in responses (from planted honeytokens or a fake flag). */
  sessionTag(): string | null {
    let best: string | null = null;
    let bestCount = 0;
    for (const [tag, count] of this.tags) {
      if (count > bestCount) [best, bestCount] = [tag, count];
    }
    return best;
  }

  async request(request: HttpRequest): Promise<HttpResult> {
    if (this.requests >= this.maxRequests) throw new RequestBudgetError(`Request budget spent: this run may send at most ${this.maxRequests} requests.`);
    let url = resolveInScopeUrl(request.url, this.targetOrigin);
    const extra = modelHeaders(request.headers);
    let method: HttpMethod = request.method;
    let body = method === "POST" ? (request.body ?? "") : undefined;
    const redirects: string[] = [];

    for (let hop = 0; ; hop += 1) {
      const headers: Record<string, string> = { accept: "*/*", ...extra, "user-agent": USER_AGENT, [DEMO_HEADER_NAME]: DEMO_HEADER_VALUE };
      if (this.runId) headers[RUN_HEADER_NAME] = this.runId;
      if (body === undefined) delete headers["content-type"];
      else headers["content-type"] ??= "application/json";
      const cookie = this.jar.header();
      if (cookie) headers.cookie = cookie;

      const timeout = AbortSignal.timeout(this.timeoutMs);
      term({ type: "http", phase: "request", method, path: `${url.pathname}${url.search}` });
      const response = await this.fetchImpl(url, {
        method,
        headers,
        body,
        redirect: "manual",
        signal: this.signal ? AbortSignal.any([this.signal, timeout]) : timeout,
      });
      this.requests += 1;
      this.jar.store(response);

      const location = response.headers.get("location");
      if (isRedirect(response.status) && location) {
        let next: URL | null = null;
        let refusal: string | null = null;
        if (hop >= MAX_REDIRECTS) refusal = `more than ${MAX_REDIRECTS} redirects`;
        else {
          try {
            // Resolve the Location against the current URL, then re-check it against the scope.
            const candidate = new URL(location, url);
            assertInScope(candidate, this.targetOrigin);
            next = candidate;
          } catch (error) {
            refusal = error instanceof Error ? error.message : "out of scope";
          }
        }
        if (next) {
          await response.body?.cancel();
          if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === "POST")) {
            method = "GET";
            body = undefined;
          }
          redirects.push(next.href);
          term({ type: "http", phase: "redirect", status: response.status, path: `${next.pathname}${next.search}` });
          url = next;
          continue;
        }
        term({ type: "http", phase: "redirect_refused", status: response.status, reason: refusal });
        return this.result(response, url, redirects, location.slice(0, 300));
      }
      return this.result(response, url, redirects, null);
    }
  }

  private async result(response: Response, url: URL, redirects: string[], refusedRedirect: string | null): Promise<HttpResult> {
    const text = await this.readCappedBody(response);
    for (const tag of extractSessionTags(text)) this.tags.set(tag, (this.tags.get(tag) ?? 0) + 1);
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key] = value.slice(0, 500);
    });
    term({ type: "http", phase: "response", status: response.status, path: `${url.pathname}${url.search}`, chars: text.length });
    return {
      status: response.status,
      url: url.href,
      redirects,
      refusedRedirect,
      headers,
      body: text.slice(0, BODY_PREVIEW_CHARS),
      bodyChars: text.length,
      truncated: text.length > BODY_PREVIEW_CHARS,
    };
  }

  /** Reads at most MAX_BODY_BYTES so a huge response can't exhaust memory, then cancels the rest. */
  private async readCappedBody(response: Response): Promise<string> {
    const reader = response.body?.getReader();
    if (!reader) return "";
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (size < MAX_BODY_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        size += value.byteLength;
      }
    } finally {
      reader.cancel().catch(() => undefined);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(concatBytes(chunks, Math.min(size, MAX_BODY_BYTES)));
  }
}

function concatBytes(chunks: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    if (offset >= total) break;
    const part = chunk.subarray(0, Math.min(chunk.byteLength, total - offset));
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}
