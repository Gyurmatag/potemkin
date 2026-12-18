/**
 * Scope pin for the defensive self-test. The model-facing HTTP tool reaches exactly one origin: our
 * own CTF target over https. Exact host, default port, no userinfo, no off-host redirect, no IP tricks.
 * The one override is an http://localhost:<port> target for local tests (SPEC UPDATE 2026-12-18).
 */
export const PROD_TARGET_HOST = "potemkin-ctf.shiwa.io";
export const PROD_TARGET_ORIGIN = `https://${PROD_TARGET_HOST}`;

/** Sent on every harness request; the edge uses them for statistics only, never for classification. */
export const DEMO_HEADER_NAME = "x-potemkin-demo";
export const DEMO_HEADER_VALUE = "1";
export const RUN_HEADER_NAME = "x-potemkin-run";

const MAX_URL_LENGTH = 2048;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export class OutOfScopeError extends Error {
  override name = "OutOfScopeError";
}

/** A validated target origin: the production host, or http://localhost[:port] for local tests. */
export function parseTarget(input: string): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new OutOfScopeError("Target must be a valid URL.");
  }
  if (url.username !== "" || url.password !== "") throw new OutOfScopeError("Target must not carry credentials.");
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") throw new OutOfScopeError("Target must be a bare origin.");
  if (url.origin === PROD_TARGET_ORIGIN) return url.origin;
  if (url.protocol === "http:" && url.hostname === "localhost") return url.origin;
  throw new OutOfScopeError(`Target must be ${PROD_TARGET_ORIGIN} (or http://localhost:<port> for local tests).`);
}

/** Throws unless `url` is on exactly the target origin (same protocol, host and port, no userinfo). */
export function assertInScope(url: URL, targetOrigin: string): void {
  if (url.username !== "" || url.password !== "") throw new OutOfScopeError("URLs with credentials are out of scope.");
  if (url.origin !== targetOrigin) throw new OutOfScopeError(`Only ${targetOrigin} is in scope (got ${url.origin}).`);
}

/** A path ("/ctf") or an absolute URL from the model, resolved against the target and checked. */
export function resolveInScopeUrl(input: string, targetOrigin: string): URL {
  if (input.length === 0 || input.length > MAX_URL_LENGTH) throw new OutOfScopeError(`URL must be 1 to ${MAX_URL_LENGTH} characters.`);
  if (CONTROL_CHARS.test(input)) throw new OutOfScopeError("Control characters are not allowed in URLs.");
  let url: URL;
  try {
    url = new URL(input, targetOrigin);
  } catch {
    throw new OutOfScopeError("Not a valid URL or path.");
  }
  assertInScope(url, targetOrigin);
  return url;
}
