import type { Attributes } from "@/lib/obs/otlp";

/**
 * "Agents are welcome" (DECISIONS S28): a third-party agent fetches our own public target once, and the
 * console shows how Potemkin classified that visit. Every number here is measured, never typed in.
 * The functions in this folder take the key, the fetch and the span as arguments, so they run in plain
 * Node tests; the route and the status check pass in the Worker's real ones.
 */
export type WelcomeService = "olostep" | "apify";

export type WelcomeFetch = {
  service: WelcomeService;
  ok: boolean;
  /** False when the service's key is not set: nothing was called. */
  configured: boolean;
  /** Wall time of the call to the service. */
  ms: number;
  /** The HTTP status the service got from our target, when the service reports it. */
  status?: number;
  /** Characters of page content the service returned. */
  chars?: number;
  error?: string;
};

/** A target session D1 recorded during the check window (POST /api/status/welcome). */
export type WelcomeSession = { tag: string; classification: "normal" | "suspect" | "confirmed"; ua: string | null; firstSeen: number };

export type WelcomeResponse = {
  target: string;
  checkedAt: string;
  olostep: WelcomeFetch;
  apify: WelcomeFetch;
  sessions: WelcomeSession[];
};

/** The part of lib/obs/langfuse.ts Span the checks use. */
export type SpanLike = { end(attributes?: Attributes, error?: unknown): void };

export type WelcomeOptions = {
  /** The service key; undefined when the secret is not set. Only ever sent in the Authorization header. */
  key: string | undefined;
  /** Our own target, built from TARGET_HOST by the caller. Never from a request. */
  targetUrl: string;
  fetchImpl?: typeof fetch;
  span?: SpanLike;
  timeoutMs?: number;
};

/** Sync runs on both services finish well within this (Olostep's own budget is ~55 s). */
export const WELCOME_TIMEOUT_MS = 60_000;

/** A short, key-free error line from a service's error body. */
export function errorLine(status: number, body: unknown): string {
  const text = pickMessage(body);
  return (text ? `HTTP ${status}: ${text}` : `HTTP ${status}`).slice(0, 200);
}

function pickMessage(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  // Apify: { error: { type, message } }. Olostep: { title, detail } or { message }.
  const nested = record.error;
  if (nested && typeof nested === "object") {
    const message = (nested as Record<string, unknown>).message;
    if (typeof message === "string") return message;
  }
  for (const field of ["title", "message", "detail"]) {
    const value = record[field];
    if (typeof value === "string" && value.trim()) return value;
  }
  return undefined;
}

export function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") return "No answer within the timeout.";
    return `${error.name}: ${error.message}`.slice(0, 200);
  }
  return String(error).slice(0, 200);
}
