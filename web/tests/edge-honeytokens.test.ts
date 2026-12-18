import { describe, expect, it } from "vitest";
import {
  deriveHoneytoken,
  deriveSessionHoneytokens,
  deriveTag,
  findHoneytokensIn,
  honeytokenHash,
  honeytokenHaystack,
  scanCandidates,
} from "@/worker/edge/honeytoken-core";
import { HONEYTOKEN_KINDS } from "@/lib/types";

const SECRET = "test-honeytoken-secret-0123456789abcdef";
const OTHER_SECRET = "another-secret-0123456789abcdef0123";

describe("honeytoken formats", () => {
  it("derives a stable 8-character base32 tag per session id", async () => {
    const a = await deriveTag(SECRET, "session-a-0001");
    expect(a).toMatch(/^[a-z2-7]{8}$/);
    await expect(deriveTag(SECRET, "session-a-0001")).resolves.toBe(a);
    await expect(deriveTag(SECRET, "session-b-0002")).resolves.not.toBe(a);
  });

  it("uses the documented shapes, URL-, form- and JSON-safe", async () => {
    const tag = await deriveTag(SECRET, "s1");
    const tokens = await deriveSessionHoneytokens(SECRET, tag);
    expect(tokens.bundle_api_key).toMatch(new RegExp(`^acme_live_${tag}_[0-9a-f]{32}$`));
    expect(tokens.env_api_key).toMatch(new RegExp(`^acme_live_${tag}_[0-9a-f]{32}$`));
    expect(tokens.env_db_password).toMatch(new RegExp(`^pg-${tag}-[0-9a-f]{20}$`));
    expect(tokens.admin_password).toMatch(new RegExp(`^Acme-${tag}-[0-9a-f]{12}$`));
    expect(tokens.bundle_api_key).not.toBe(tokens.env_api_key);
    for (const token of Object.values(tokens)) {
      expect(encodeURIComponent(token)).toBe(token);
      expect(JSON.parse(JSON.stringify(token))).toBe(token);
    }
    await expect(deriveHoneytoken(SECRET, tag, "voice_password")).resolves.toMatch(new RegExp(`^call-${tag}-[0-9a-f]{6}$`));
  });

  it("is deterministic and depends on the secret", async () => {
    const tag = await deriveTag(SECRET, "s1");
    await expect(deriveHoneytoken(SECRET, tag, "env_api_key")).resolves.toBe(await deriveHoneytoken(SECRET, tag, "env_api_key"));
    await expect(deriveHoneytoken(OTHER_SECRET, tag, "env_api_key")).resolves.not.toBe(await deriveHoneytoken(SECRET, tag, "env_api_key"));
  });

  it("hashes for D1 with SHA-256 hex", async () => {
    await expect(honeytokenHash("abc")).resolves.toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("honeytoken issue/find round trip", () => {
  it("finds every kind, with its kind and tag, in every place a request can carry it", async () => {
    const tag = await deriveTag(SECRET, "attacker-session");
    for (const kind of HONEYTOKEN_KINDS) {
      const token = await deriveHoneytoken(SECRET, tag, kind);
      const places: { url: string; headers: Record<string, string>; bodySnippet: string | null }[] = [
        { url: "/api/v1/invoices", headers: { authorization: `Bearer ${token}` }, bodySnippet: null },
        { url: "/api/v1/invoices", headers: { "x-api-key": token }, bodySnippet: null },
        { url: `/api/v1/invoices?api_key=${encodeURIComponent(token)}`, headers: {}, bodySnippet: null },
        { url: "/api/v1/auth/login", headers: {}, bodySnippet: JSON.stringify({ email: "admin@example.com", password: token }) },
        { url: "/login", headers: {}, bodySnippet: `email=admin%40example.com&password=${encodeURIComponent(token)}` },
        { url: "/api/v1/invoices", headers: { authorization: `Basic ${btoa(`admin@example.com:${token}`)}` }, bodySnippet: null },
        { url: "/x", headers: {}, bodySnippet: `DATABASE_URL=postgres://acme_app:${token}@db.internal.example:5432/acme` },
      ];
      for (const place of places) {
        const found = await findHoneytokensIn(SECRET, honeytokenHaystack(place));
        expect(found, `${kind} in ${JSON.stringify(place).slice(0, 80)}`).toEqual([{ token, tag, kind }]);
      }
    }
  });

  it("rejects forged tokens of the right shape and tokens from another secret", async () => {
    const tag = await deriveTag(SECRET, "s1");
    const real = await deriveHoneytoken(SECRET, tag, "env_api_key");
    const forged = `${real.slice(0, -1)}${real.endsWith("0") ? "1" : "0"}`;
    expect(scanCandidates(forged)).toHaveLength(1);
    await expect(findHoneytokensIn(SECRET, forged)).resolves.toEqual([]);
    await expect(findHoneytokensIn(SECRET, await deriveHoneytoken(OTHER_SECRET, tag, "env_api_key"))).resolves.toEqual([]);
    await expect(findHoneytokensIn(SECRET, "acme_live_zzzzzzzz_00000000000000000000000000000000")).resolves.toEqual([]);
  });

  it("finds nothing in ordinary requests", async () => {
    const haystack = honeytokenHaystack({
      url: "/api/v1/invoices?limit=20",
      headers: { "user-agent": "Mozilla/5.0", authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc" },
      bodySnippet: '{"email":"jane@example.com","password":"Acme-2026-rocks"}',
    });
    await expect(findHoneytokensIn(SECRET, haystack)).resolves.toEqual([]);
  });

  it("tells two sessions' tokens apart (attribution to the issuing session)", async () => {
    const tagA = await deriveTag(SECRET, "session-a");
    const tagB = await deriveTag(SECRET, "session-b");
    const tokenA = await deriveHoneytoken(SECRET, tagA, "admin_password");
    const tokenB = await deriveHoneytoken(SECRET, tagB, "bundle_api_key");
    const found = await findHoneytokensIn(SECRET, `${tokenB} and ${tokenA}`);
    expect(found.map((f) => [f.tag, f.kind])).toEqual([
      [tagB, "bundle_api_key"],
      [tagA, "admin_password"],
    ]);
  });
});
