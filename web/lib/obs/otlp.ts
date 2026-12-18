/**
 * Minimal OTLP/HTTP JSON trace builder for Langfuse (DECISIONS D13). Pure: no bindings, so the unit
 * tests run it in Node. lib/obs/langfuse.ts sends what this builds.
 *
 * Langfuse attribute mapping (https://langfuse.com/integrations/native/opentelemetry, read 2026-12-18):
 * - trace name: `langfuse.trace.name` (or the root span name)
 * - observation type: `langfuse.observation.type` = "generation" for model calls
 * - model: `gen_ai.request.model`; usage: `gen_ai.usage.input_tokens` / `gen_ai.usage.output_tokens`
 * - input/output: `langfuse.observation.input` / `langfuse.observation.output`
 * Trace-level attributes must be on every span to filter reliably, so they are copied onto each span.
 */
import { toHex } from "@/lib/crypto-util";

export type AttributeValue = string | number | boolean;
export type Attributes = Record<string, AttributeValue | undefined>;

export type SpanRecord = {
  spanId: string;
  parentSpanId?: string;
  name: string;
  startMs: number;
  endMs: number;
  attributes: Attributes;
  error?: string;
};

export function randomHex(bytes: number): string {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

/**
 * Masks identifier-like tokens (8+ letters/digits with at least one digit, e.g. a serial or a VIN) so
 * span inputs and outputs never carry a raw serial. Keeps the last four characters.
 */
export function maskSerials(text: string): string {
  return text.replace(/\b(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{7,}\b/gi, (match) => {
    const clean = match.replace(/-/g, "");
    return `${"•".repeat(Math.max(1, clean.length - 4))}${clean.slice(-4)}`;
  });
}

/** Content attributes (model input/output, details) are masked; ids such as the audit id are not. */
const CONTENT_KEY = /(input|output|prompt|completion|detail|summary|message)/i;

function otlpValue(key: string, value: AttributeValue) {
  if (typeof value === "boolean") return { boolValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { intValue: String(value) } : { doubleValue: value };
  return { stringValue: CONTENT_KEY.test(key) ? maskSerials(value) : value };
}

function otlpAttributes(attributes: Attributes) {
  return Object.entries(attributes)
    .filter((entry): entry is [string, AttributeValue] => entry[1] !== undefined)
    .map(([key, value]) => ({ key, value: otlpValue(key, value) }));
}

/** Epoch ms to the OTLP nanosecond string (ms precision is enough; avoids BigInt). */
const toNanos = (ms: number) => `${Math.max(0, Math.round(ms))}000000`;

/** One ExportTraceServiceRequest (OTLP JSON) with all spans of one trace. */
export function buildTracePayload(input: {
  serviceName: string;
  traceId: string;
  traceAttributes: Attributes;
  spans: SpanRecord[];
}) {
  return {
    resourceSpans: [
      {
        resource: { attributes: otlpAttributes({ "service.name": input.serviceName }) },
        scopeSpans: [
          {
            scope: { name: "potemkin" },
            spans: input.spans.map((span) => ({
              traceId: input.traceId,
              spanId: span.spanId,
              ...(span.parentSpanId ? { parentSpanId: span.parentSpanId } : {}),
              name: span.name,
              kind: 1,
              startTimeUnixNano: toNanos(span.startMs),
              endTimeUnixNano: toNanos(Math.max(span.endMs, span.startMs)),
              attributes: otlpAttributes({ ...input.traceAttributes, ...span.attributes }),
              status: span.error ? { code: 2, message: maskSerials(span.error).slice(0, 300) } : { code: 1 },
            })),
          },
        ],
      },
    ],
  };
}
