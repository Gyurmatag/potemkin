/**
 * Signed session tokens for the console (HMAC-SHA-256, Web Crypto). Runtime-agnostic, so the unit
 * tests run it in Node; lib/session.ts binds it to the Worker's secrets and cookies.
 * Token: base64url(JSON payload) + "." + base64url(HMAC(payload)).
 * https://developers.cloudflare.com/workers/runtime-apis/web-crypto/ (read 2026-12-18)
 */

export type SessionPayload = {
  /** Session id: rate limiting and logs key on it instead of the shared venue IP. */
  sid: string;
  role: "console";
  /** Expiry, epoch milliseconds. */
  exp: number;
};

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  if (secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters.");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function signSession(payload: SessionPayload, secret: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Returns the payload when the signature is valid and the token has not expired, else null. */
export async function verifySession(token: string | undefined, secret: string, now = Date.now()) {
  if (!token) return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  let valid = false;
  try {
    // crypto.subtle.verify compares in constant time.
    valid = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromBase64Url(signature), encoder.encode(body));
  } catch {
    return null;
  }
  if (!valid) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as Partial<SessionPayload>;
    if (payload.role !== "console" || typeof payload.sid !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp <= now) return null;
    return payload as SessionPayload;
  } catch {
    return null;
  }
}

/**
 * Constant-time passcode check: both sides are hashed to 32 bytes first, so neither the length nor
 * the content leaks through timing.
 */
export async function passcodeMatches(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(given)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left[i] ^ right[i];
  return diff === 0 && expected.length > 0;
}
