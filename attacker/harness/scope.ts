export const ALLOWED_HOST = "potemkin-ctf.shiwa.io";
export const DEFAULT_TARGET = `https://${ALLOWED_HOST}`;

/** Hard scope pin: defensive self-test may only talk to our CTF target over HTTPS. */
export function assertInScopeUrl(urlInput: string, targetOrigin: string): URL {
  const base = new URL(targetOrigin);
  const url = new URL(urlInput, base);
  if (url.protocol !== "https:" || url.hostname !== base.hostname) {
    throw new Error(`Out of scope URL (only ${base.origin} is allowed for this defensive self-test).`);
  }
  return url;
}

export function assertTargetOrigin(target: string): string {
  const url = new URL(target);
  if (url.protocol !== "https:" || url.hostname !== ALLOWED_HOST) {
    throw new Error(`--target must be https://${ALLOWED_HOST} (got ${url.origin}).`);
  }
  return url.origin;
}