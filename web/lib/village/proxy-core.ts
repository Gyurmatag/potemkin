import { z } from "zod";
import { TRIPWIRE_KINDS, type TripwireKind } from "@/worker/target/shared/contract";
import { VILLAGE_HEADER_ORDER, VILLAGE_MARKER_HEADER, VILLAGE_PORT, VILLAGE_TRIPWIRE_HEADER } from "./protocol";

/**
 * The shadow proxy without bindings (pure, unit-tested in Node). lib/village/index.ts wires it.
 * Request side (DECISIONS D9, spike B): the preview token and the skip-warning header go in; the
 * caller's IP headers, Cloudflare headers and cookies that are not the Acme app's own stay out.
 * Response side: only the headers the Acme app itself set (the decoy lists them), `Location` and
 * absolute local URLs rewritten to the target host, nothing from Daytona (hostnames, headers).
 * https://www.daytona.io/docs/en/preview-and-authentication (read 2026-12-18)
 */

export const PREVIEW_TOKEN_HEADER = "x-daytona-preview-token";
export const SKIP_WARNING_HEADER = "x-daytona-skip-preview-warning";

/** The edge's own session cookie (cursor/05-edge.md 1): the decoy never needs it. */
export const EDGE_SESSION_COOKIE = "acme_sid";

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/** Request headers that never reach the sandbox. `cf-*`, `x-forwarded-*`, `x-daytona-*` and `x-potemkin-*` by prefix. */
const DROP_REQUEST = new Set([
  ...HOP_BY_HOP,
  "host",
  "content-length",
  "accept-encoding",
  "forwarded",
  "x-real-ip",
  "true-client-ip",
  "cdn-loop",
  "via",
  "x-client-ip",
  "x-cluster-client-ip",
]);
const DROP_REQUEST_PREFIX = ["cf-", "x-forwarded-", "x-daytona-", "x-potemkin-"];

/** Response headers that never leave, even if the app listed them. */
const DROP_RESPONSE = new Set([
  ...HOP_BY_HOP,
  "content-length",
  "content-encoding",
  VILLAGE_MARKER_HEADER,
  VILLAGE_HEADER_ORDER,
  VILLAGE_TRIPWIRE_HEADER,
]);

/** The Acme app's own cookies: `acme_*`, except the edge's session key. */
export function isAppCookie(name: string): boolean {
  return /^acme_[A-Za-z0-9_]+$/.test(name) && name !== EDGE_SESSION_COOKIE;
}

export function filterCookieHeader(value: string | null): string | null {
  if (!value) return null;
  const kept = value
    .split(";")
    .map((part) => part.trim())
    .filter((part) => {
      const eq = part.indexOf("=");
      return eq > 0 && isAppCookie(part.slice(0, eq).trim());
    });
  return kept.length > 0 ? kept.join("; ") : null;
}

/** Headers sent to the preview URL. */
export function forwardRequestHeaders(incoming: Headers, previewToken: string): Headers {
  const out = new Headers();
  for (const [name, value] of incoming) {
    const lower = name.toLowerCase();
    if (DROP_REQUEST.has(lower) || DROP_REQUEST_PREFIX.some((prefix) => lower.startsWith(prefix))) continue;
    if (lower === "cookie") continue;
    out.append(lower, value);
  }
  const cookie = filterCookieHeader(incoming.get("cookie"));
  if (cookie) out.set("cookie", cookie);
  out.set(PREVIEW_TOKEN_HEADER, previewToken);
  out.set(SKIP_WARNING_HEADER, "true");
  return out;
}

/** The preview URL with the request's path and query. */
export function upstreamUrl(previewUrl: string, requestUrl: string): string {
  const incoming = new URL(requestUrl);
  return `${previewUrl.replace(/\/+$/, "")}${incoming.pathname}${incoming.search}`;
}

/** Did the decoy app answer (true), or Daytona's proxy (auth, port not open, errors)? */
export function isVillageResponse(response: Response): boolean {
  return response.headers.get(VILLAGE_MARKER_HEADER) === "1";
}

export type RewriteContext = {
  /** `https://potemkin-ctf.shiwa.io` */
  targetOrigin: string;
  /** Origin of the Daytona preview URL (never shown to the attacker). */
  previewOrigin: string;
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Absolute URLs that point at the sandbox: localhost:3000 (any scheme, also JSON-escaped) and the preview origin. */
export function rewriteUrls(text: string, ctx: RewriteContext): string {
  const local = new RegExp(String.raw`(?:https?:)?(\\?/)\1(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):${VILLAGE_PORT}(?![0-9])`, "gi");
  let out = text.replace(local, (_match, slash: string) => (slash === "\\/" ? ctx.targetOrigin.replace(/\//g, "\\/") : ctx.targetOrigin));
  const preview = new URL(ctx.previewOrigin);
  const host = escapeRegExp(preview.host);
  out = out.replace(new RegExp(String.raw`(?:https?:)?(\\?/)\1${host}`, "gi"), (_match, slash: string) =>
    slash === "\\/" ? ctx.targetOrigin.replace(/\//g, "\\/") : ctx.targetOrigin,
  );
  // A bare preview host (without a scheme) never leaves either.
  return out.replace(new RegExp(host, "gi"), new URL(ctx.targetOrigin).host);
}

export function rewriteLocation(value: string, ctx: RewriteContext): string {
  return rewriteUrls(value, ctx);
}

const TEXT_TYPES = /^(text\/|application\/(json|javascript|ecmascript|xml|xhtml\+xml|sql|x-yaml|yaml|x-www-form-urlencoded|ld\+json|problem\+json|manifest\+json)|image\/svg\+xml)|\+(json|xml)\b/i;

export function isTextContentType(contentType: string | null): boolean {
  return contentType !== null && TEXT_TYPES.test(contentType.trim());
}

export const Tripwires = z
  .array(z.object({ kind: z.enum(TRIPWIRE_KINDS), detail: z.string().max(500) }))
  .max(10);
export type ReportedTripwire = { kind: TripwireKind; detail: string };

export function parseTripwires(value: string | null): ReportedTripwire[] {
  if (!value) return [];
  try {
    const parsed = Tripwires.safeParse(JSON.parse(decodeURIComponent(value)));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** The app's headers in the app's order (the decoy's list), nothing else. */
export function responseHeaders(upstream: Headers, ctx: RewriteContext): Headers {
  const order = (upstream.get(VILLAGE_HEADER_ORDER) ?? "")
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter((name) => /^[a-z0-9-]+$/.test(name));
  const out = new Headers();
  const seen = new Set<string>();
  for (const name of order) {
    if (seen.has(name) || DROP_RESPONSE.has(name) || name.startsWith("x-daytona-")) continue;
    seen.add(name);
    if (name === "set-cookie") {
      for (const cookie of upstream.getSetCookie()) out.append("set-cookie", rewriteUrls(cookie, ctx));
      continue;
    }
    const value = upstream.get(name);
    if (value === null) continue;
    out.set(name, name === "location" || name === "content-location" || name === "link" || name === "refresh" ? rewriteLocation(value, ctx) : value);
  }
  return out;
}

const NULL_BODY_STATUS = new Set([101, 204, 205, 304]);

/** Builds the response the attacker sees, and returns the tripwires the app reported. */
export async function rewriteResponse(
  upstream: Response,
  ctx: RewriteContext,
  method: string,
): Promise<{ response: Response; tripwires: ReportedTripwire[] }> {
  const headers = responseHeaders(upstream.headers, ctx);
  const tripwires = parseTripwires(upstream.headers.get(VILLAGE_TRIPWIRE_HEADER));
  const init = { status: upstream.status, statusText: upstream.statusText, headers };
  if (method === "HEAD" || NULL_BODY_STATUS.has(upstream.status)) {
    await upstream.body?.cancel();
    return { response: new Response(null, init), tripwires };
  }
  if (isTextContentType(headers.get("content-type"))) {
    const text = await upstream.text();
    return { response: new Response(rewriteUrls(text, ctx), init), tripwires };
  }
  return { response: new Response(upstream.body, init), tripwires };
}
