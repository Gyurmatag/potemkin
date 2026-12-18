/**
 * Session key of a visitor of the CTF target (cursor/05-edge.md section 1, ARCHITECTURE 2). Pure.
 *
 * - The `acme_sid` cookie (HttpOnly, Secure, SameSite=Lax) when the client sends a valid one.
 * - Otherwise HMAC(dailySalt, fullIpHash + UA + Accept + Accept-Encoding + Accept-Language): most
 *   agents' fetch tools drop cookies. The venue shares one NATed IP, so the IP is never the key alone
 *   and never a prefix; the raw IP never leaves this module, only its salted hash.
 * The Durable Object name is the HMAC of the key (`exports.Session.getByName(keyHash)`), never the
 * key itself, so neither the cookie nor the fingerprint is stored anywhere.
 */
import { hmacBytes, hmacHex, randomId } from "./crypto";
import { toBase64Url } from "../../lib/crypto-util";

export const SID_COOKIE = "acme_sid";
/** Parameter: how long the browser keeps the session cookie (7 days; IP hashes are kept 30 days). */
export const SID_MAX_AGE_S = 7 * 24 * 60 * 60;
const SID_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;

export type SessionKeyInput = {
  cookieHeader: string | null;
  /** cf-connecting-ip; "local" in local dev. Hashed here, never returned. */
  ip: string;
  ua: string;
  accept: string;
  acceptEncoding: string;
  acceptLanguage: string;
};

export type SessionKey = {
  /** HMAC of the session key (32 hex): the Session DO name, the session id and the rate-limit key. */
  keyHash: string;
  kind: "cookie" | "fingerprint";
  /** Salted (daily) hash of the full IP; stored instead of the IP. */
  ipHash: string;
  /** A fresh cookie value to set on the response, when the request had none. */
  newSid: string | null;
};

export function utcDay(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/** Reads `acme_sid` from a Cookie header; an invalid value counts as no cookie. */
export function readSidCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== SID_COOKIE) continue;
    const value = part.slice(index + 1).trim();
    return SID_PATTERN.test(value) ? value : null;
  }
  return null;
}

/** 24 random bytes, base64url (32 characters). */
export function newSid(): string {
  return randomId(24);
}

export function sidCookie(sid: string): string {
  return `${SID_COOKIE}=${sid}; Path=/; Max-Age=${SID_MAX_AGE_S}; HttpOnly; Secure; SameSite=Lax`;
}

/** The salt of the day: IP hashes and fingerprints cannot be linked across days. */
export async function dailySalt(saltSecret: string, at: number): Promise<string> {
  return hmacHex(saltSecret, `potemkin:daily-salt:v1:${utcDay(at)}`);
}

export async function hashIp(salt: string, ip: string): Promise<string> {
  return hmacHex(salt, `ip:${ip}`);
}

export async function fingerprint(
  salt: string,
  parts: { ipHash: string; ua: string; accept: string; acceptEncoding: string; acceptLanguage: string },
): Promise<string> {
  const material = [parts.ipHash, parts.ua, parts.accept, parts.acceptEncoding, parts.acceptLanguage].join("\n");
  return toBase64Url(await hmacBytes(salt, `fp:${material}`));
}

/**
 * 128 bits of HMAC(SESSION_SALT_SECRET, key) as 32 hex characters. It is the Session DO name AND the
 * session id (D1 `sessions.id` = `key_hash`), so any module reaches a session with
 * `exports.Session.getByName(sessionId)` without a lookup (the village proxy and keeper do).
 */
export async function keyHashOf(saltSecret: string, kind: SessionKey["kind"], value: string): Promise<string> {
  return (await hmacHex(saltSecret, `potemkin:session-key:v1:${kind}:${value}`)).slice(0, 32);
}

export async function resolveSessionKey(input: SessionKeyInput, saltSecret: string, at: number): Promise<SessionKey> {
  const salt = await dailySalt(saltSecret, at);
  const ipHash = await hashIp(salt, input.ip);
  const sid = readSidCookie(input.cookieHeader);
  if (sid) return { keyHash: await keyHashOf(saltSecret, "cookie", sid), kind: "cookie", ipHash, newSid: null };
  const fp = await fingerprint(salt, { ipHash, ...input });
  return { keyHash: await keyHashOf(saltSecret, "fingerprint", fp), kind: "fingerprint", ipHash, newSid: newSid() };
}

