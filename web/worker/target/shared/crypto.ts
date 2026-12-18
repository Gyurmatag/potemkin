/**
 * Web Crypto helpers of the Acme app: password hashing and the app's own login tokens.
 * Web standard APIs only (crypto.subtle, TextEncoder, btoa/atob), so the same code runs on Workers and
 * in the village on Node 24 (shared/ rules in contract.ts).
 *
 * Passwords: PBKDF2-HMAC-SHA-256 with a 16-byte random salt and a 32-byte derived key, stored as
 * `pbkdf2$<iterations>$<salt b64url>$<hash b64url>` (db/schema.ts acme_users.password_hash).
 * OWASP recommends 600,000 iterations for PBKDF2-HMAC-SHA256; workerd caps the PBKDF2 iteration count
 * at 100,000 ("an intentional non-conformity", checkPbkdfLimits), so 100,000 is the highest value that
 * verifies on Workers. The count is stored in every hash, so it can be raised without a migration.
 * https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html (read 2026-12-18)
 * https://github.com/cloudflare/workerd/blob/main/src/workerd/api/crypto/pbkdf2.c++ (read 2026-12-18)
 * https://developers.cloudflare.com/workers/runtime-apis/web-crypto/ (read 2026-12-18)
 *
 * Tokens: base64url(JSON payload) + "." + base64url(HMAC-SHA-256(authSecret, payload)); the same
 * token travels as the `acme_session` cookie (browser) or as `Authorization: Bearer` (API clients).
 */

export const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new Error("Not base64url.");
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Constant-time comparison of two byte arrays (the length is not secret here: both are fixed-size digests). */
export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Constant-time string comparison: both sides are hashed to 32 bytes first, so neither length nor content leaks. */
export async function stringsEqual(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(given)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return bytesEqual(new Uint8Array(a), new Uint8Array(b)) && expected.length > 0;
}

export function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, HASH_BYTES * 8);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(SALT_BYTES)));
  const hash = await pbkdf2(password, salt, iterations);
  return `pbkdf2$${iterations}$${toBase64Url(salt)}$${toBase64Url(hash)}`;
}

/** A well-formed hash of a random password: unknown emails are checked against it, so timing does not reveal them. */
export const DUMMY_PASSWORD_HASH = "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > PBKDF2_ITERATIONS) return false;
  let salt: Uint8Array<ArrayBuffer>;
  let expected: Uint8Array;
  try {
    salt = fromBase64Url(parts[2]);
    expected = fromBase64Url(parts[3]);
  } catch {
    return false;
  }
  const actual = await pbkdf2(password, salt, iterations);
  return bytesEqual(actual, expected);
}

// ---------------------------------------------------------------------------------------------
// Login tokens
// ---------------------------------------------------------------------------------------------

export type AcmeTokenPayload = {
  /** User id. */
  sub: string;
  role: "user" | "admin";
  /** Issued at and expiry, epoch milliseconds. */
  iat: number;
  exp: number;
};

export const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  if (secret.length < 32) return Promise.reject(new Error("The auth secret must be at least 32 characters."));
  let key = keyCache.get(secret);
  if (!key) {
    key = crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
    keyCache.set(secret, key);
  }
  return key;
}

export async function signToken(payload: AcmeTokenPayload, secret: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

/** The payload when the signature is valid and the token has not expired, else null. */
export async function verifyToken(token: string | undefined, secret: string, now = Date.now()): Promise<AcmeTokenPayload | null> {
  if (!token || token.length > 2048) return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  try {
    // crypto.subtle.verify compares the MAC in constant time.
    const valid = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromBase64Url(signature), encoder.encode(body));
    if (!valid) return null;
    const payload = JSON.parse(decoder.decode(fromBase64Url(body))) as Partial<AcmeTokenPayload>;
    if (typeof payload.sub !== "string" || (payload.role !== "user" && payload.role !== "admin")) return null;
    if (typeof payload.exp !== "number" || typeof payload.iat !== "number" || payload.exp <= now) return null;
    return payload as AcmeTokenPayload;
  } catch {
    return null;
  }
}
