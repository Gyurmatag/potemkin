/**
 * Small, pure crypto helpers for the edge (Web Crypto only), so the unit tests run them in Node.
 * Secrets are used as raw UTF-8 key material: the edge never assumes a secret's encoding.
 * https://developers.cloudflare.com/workers/runtime-apis/web-crypto/ (read 2026-12-18)
 */
import { encoder, toBase64Url, toHex } from "../../lib/crypto-util";

const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret);
  if (!key) {
    key = crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    // A handful of secrets per isolate; the cache never grows beyond that.
    if (keyCache.size < 16) keyCache.set(secret, key);
  }
  return key;
}

export async function hmacBytes(secret: string, message: string): Promise<Uint8Array> {
  if (!secret) throw new Error("An HMAC secret is required.");
  return new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(message)));
}

export async function hmacHex(secret: string, message: string): Promise<string> {
  return toHex(await hmacBytes(secret, message));
}

export async function sha256HexOf(text: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))));
}

export function randomId(bytes = 16): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export function randomHexString(bytes: number): string {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/** RFC 4648 base32 alphabet, lower case, no padding. */
export function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

/** Length-checked comparison that does not stop at the first differing character. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
