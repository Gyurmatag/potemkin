import { env, waitUntil } from "cloudflare:workers";
import { secret } from "@/lib/env";
import { buildTracePayload, randomHex, type Attributes, type SpanRecord } from "@/lib/obs/otlp";

/**
 * Langfuse from the Worker (DECISIONS D13): OTLP/HTTP JSON to `/api/public/otel/v1/traces`, sent in
 * `waitUntil` so it never delays a response; scores to `POST /api/public/scores` (OTLP has no score type).
 * Auth (https://langfuse.com/integrations/native/opentelemetry and
 * https://langfuse.com/docs/evaluation/evaluation-methods/scores-via-sdk, read 2026-12-18):
 * `Authorization: Bearer <secret key>` + `langfuse-project-id`; `x-langfuse-ingestion-version: 4`
 * makes OTLP data visible in real time. Serials are masked in span content (lib/obs/otlp.ts).
 * Owner: task 01. Without keys every call is a no-op (the feature reports "not configured" on /status).
 *
 * Usage:
 *   const trace = startTrace("audit", { "langfuse.session.id": auditId });
 *   const span = trace.span("label_check");
 *   ... span.end({ "langfuse.observation.output": "label matched" });
 *   trace.flush();            // queued in waitUntil
 *   score(trace.traceId, "verdict", 1);
 */

type LangfuseAuth = { headers: Record<string, string>; base: string };

function auth(): LangfuseAuth | null {
  const secretKey = secret("LANGFUSE_SECRET_KEY");
  const projectId = secret("LANGFUSE_PROJECT_ID") ?? secret("LANGFUSE_PUBLIC_KEY");
  if (!secretKey || !projectId) return null;
  return {
    base: env.LANGFUSE_BASE_URL,
    headers: { authorization: `Bearer ${secretKey}`, "langfuse-project-id": projectId },
  };
}

export function langfuseConfigured(): boolean {
  return auth() !== null;
}

export class Span {
  readonly spanId = randomHex(8);
  private readonly startMs = Date.now();
  private done = false;

  constructor(
    private readonly trace: Trace,
    readonly name: string,
    private readonly attributes: Attributes,
    readonly parentSpanId?: string,
  ) {}

  child(name: string, attributes: Attributes = {}): Span {
    return new Span(this.trace, name, attributes, this.spanId);
  }

  end(attributes: Attributes = {}, error?: unknown): void {
    if (this.done) return;
    this.done = true;
    this.trace.record({
      spanId: this.spanId,
      parentSpanId: this.parentSpanId,
      name: this.name,
      startMs: this.startMs,
      endMs: Date.now(),
      attributes: { ...this.attributes, ...attributes },
      error: error === undefined ? undefined : error instanceof Error ? error.message : String(error),
    });
  }
}

export class Trace {
  readonly traceId = randomHex(16);
  readonly root: Span;
  private spans: SpanRecord[] = [];

  constructor(
    readonly name: string,
    private readonly traceAttributes: Attributes,
  ) {
    this.root = new Span(this, name, {});
  }

  span(name: string, attributes: Attributes = {}): Span {
    return new Span(this, name, attributes, this.root.spanId);
  }

  record(span: SpanRecord): void {
    this.spans.push(span);
  }

  /** Ends the root span and sends everything recorded so far. Returns the promise (also in waitUntil). */
  flush(): Promise<boolean> {
    this.root.end();
    const spans = this.spans;
    this.spans = [];
    const sending = exportSpans(this.traceId, { "langfuse.trace.name": this.name, ...this.traceAttributes }, spans);
    waitUntil(sending);
    return sending;
  }
}

export function startTrace(name: string, traceAttributes: Attributes = {}): Trace {
  return new Trace(name, traceAttributes);
}

async function exportSpans(traceId: string, traceAttributes: Attributes, spans: SpanRecord[]): Promise<boolean> {
  const config = auth();
  if (!config || spans.length === 0) return false;
  const body = buildTracePayload({ serviceName: "potemkin", traceId, traceAttributes, spans });
  try {
    const response = await fetch(new URL("/api/public/otel/v1/traces", config.base), {
      method: "POST",
      headers: { ...config.headers, "content-type": "application/json", "x-langfuse-ingestion-version": "4" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.warn(`Langfuse OTLP export failed: HTTP ${response.status}`);
    return response.ok;
  } catch (error) {
    console.warn(`Langfuse OTLP export failed: ${error instanceof Error ? error.name : "error"}`);
    return false;
  }
}

/** Sends one score for a trace (e.g. `verdict`, `label_match`, `integrity`). Queued in waitUntil. */
export function score(traceId: string, name: string, value: number, comment?: string): Promise<boolean> {
  const config = auth();
  if (!config) return Promise.resolve(false);
  const sending = fetch(new URL("/api/public/scores", config.base), {
    method: "POST",
    headers: { ...config.headers, "content-type": "application/json" },
    body: JSON.stringify([{ traceId, name, value, dataType: "NUMERIC", ...(comment ? { comment } : {}) }]),
    signal: AbortSignal.timeout(10_000),
  })
    .then((response) => {
      if (!response.ok) console.warn(`Langfuse score failed: HTTP ${response.status}`);
      return response.ok;
    })
    .catch(() => false);
  waitUntil(sending);
  return sending;
}
