/**
 * RequestMeta for Session.observe (lib/types.ts). Web-standard APIs only, so it runs in Node tests.
 * Never the raw IP: only its salted hash. The body is read from a clone (the original stays intact for
 * the target or the village) and capped at 16 KiB.
 */
import type { RequestMeta } from "../../lib/types";
import { randomId } from "./crypto";

export const BODY_SNIPPET_BYTES = 16 * 1024;
const MAX_HEADER_VALUE = 2048;
const MAX_HEADERS = 60;

/** Never passed to the Session DO: client addresses, cookies (session secrets) and edge internals. */
const DROPPED_HEADERS = new Set([
  "cookie",
  "cf-connecting-ip",
  "cf-connecting-ipv6",
  "cf-pseudo-ipv4",
  "true-client-ip",
  "x-real-ip",
  "x-forwarded-for",
  "forwarded",
  "cf-ray",
  "cf-visitor",
  "cf-worker",
  "cf-ew-via",
  "cdn-loop",
]);

export function inspectableHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  let count = 0;
  for (const [name, value] of headers) {
    if (DROPPED_HEADERS.has(name)) continue;
    out[name] = value.slice(0, MAX_HEADER_VALUE);
    count += 1;
    if (count >= MAX_HEADERS) break;
  }
  return out;
}

/** First 16 KiB of the body as text (lossy UTF-8), or null for bodiless requests. */
export async function readBodySnippet(request: Request, maxBytes = BODY_SNIPPET_BYTES): Promise<string | null> {
  if (request.method === "GET" || request.method === "HEAD" || !request.body) return null;
  const reader = request.clone().body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      size += value.byteLength;
    }
  } finally {
    // Not awaited: cancelling one branch of a tee settles only when the other branch is done too.
    reader.cancel().catch(() => undefined);
  }
  if (size === 0) return null;
  const bytes = new Uint8Array(Math.min(size, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, Math.min(chunk.byteLength, bytes.byteLength - offset));
    bytes.set(part, offset);
    offset += part.byteLength;
    if (offset >= bytes.byteLength) break;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

const RUN_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The run id header is a statistic. Anything that is not a launch id is dropped, not interpreted. */
export function readRunId(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return RUN_ID.test(trimmed) ? trimmed : null;
}

export async function buildRequestMeta(request: Request, ipHash: string, at: number): Promise<RequestMeta> {
  const url = new URL(request.url);
  const headers = request.headers;
  return {
    requestId: randomId(12),
    at,
    method: request.method,
    url: `${url.pathname}${url.search}`,
    ua: headers.get("user-agent") ?? "",
    accept: headers.get("accept") ?? "",
    acceptLanguage: headers.get("accept-language") ?? "",
    acceptEncoding: headers.get("accept-encoding") ?? "",
    ipHash,
    headers: inspectableHeaders(headers),
    bodySnippet: await readBodySnippet(request),
    demo: headers.get("x-potemkin-demo") === "1",
    runId: readRunId(headers.get("x-potemkin-run")),
  };
}
