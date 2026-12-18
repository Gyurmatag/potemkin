import { describe, expect, it } from "vitest";
import { readSidCookie, resolveSessionKey, sidCookie, type SessionKeyInput } from "@/worker/edge/session-key";
import { buildRequestMeta, readBodySnippet } from "@/worker/edge/request-meta";

const SALT = "test-salt-secret-0123456789abcdef0123456789";
const DAY1 = Date.UTC(2026, 11, 18, 12, 0, 0);
const DAY2 = Date.UTC(2026, 11, 19, 12, 0, 0);

const chrome: SessionKeyInput = {
  cookieHeader: null,
  ip: "203.0.113.7",
  ua: "Mozilla/5.0 (Macintosh) Chrome/141.0",
  accept: "text/html,application/xhtml+xml",
  acceptEncoding: "gzip, br",
  acceptLanguage: "en-US,en;q=0.9",
};

describe("session key", () => {
  it("uses the cookie when it is valid, and never sets a new one then", async () => {
    const sid = "a".repeat(32);
    const key = await resolveSessionKey({ ...chrome, cookieHeader: `theme=light; acme_sid=${sid}` }, SALT, DAY1);
    expect(key.kind).toBe("cookie");
    expect(key.newSid).toBeNull();
    // Same cookie from another IP and another browser: same session.
    const moved = await resolveSessionKey({ ...chrome, ip: "198.51.100.9", ua: "curl/8.5.0", cookieHeader: `acme_sid=${sid}` }, SALT, DAY1);
    expect(moved.keyHash).toBe(key.keyHash);
  });

  it("ignores a malformed cookie", () => {
    expect(readSidCookie("acme_sid=short")).toBeNull();
    expect(readSidCookie("acme_sid=../../etc/passwd")).toBeNull();
    expect(readSidCookie("other=1")).toBeNull();
    expect(readSidCookie(`acme_sid=${"b".repeat(40)}`)).toBe("b".repeat(40));
  });

  it("falls back to the header fingerprint and offers a fresh cookie", async () => {
    const key = await resolveSessionKey(chrome, SALT, DAY1);
    expect(key.kind).toBe("fingerprint");
    expect(key.newSid).toMatch(/^[A-Za-z0-9_-]{32}$/);
    await expect(resolveSessionKey(chrome, SALT, DAY1)).resolves.toMatchObject({ keyHash: key.keyHash });
  });

  it("separates clients behind one NATed IP by their headers", async () => {
    const a = await resolveSessionKey(chrome, SALT, DAY1);
    const b = await resolveSessionKey({ ...chrome, ua: "python-requests/2.32" }, SALT, DAY1);
    const c = await resolveSessionKey({ ...chrome, acceptLanguage: "de-AT" }, SALT, DAY1);
    expect(new Set([a.keyHash, b.keyHash, c.keyHash]).size).toBe(3);
    expect(a.ipHash).toBe(b.ipHash);
  });

  it("uses the full IP, not a prefix", async () => {
    const a = await resolveSessionKey(chrome, SALT, DAY1);
    const b = await resolveSessionKey({ ...chrome, ip: "203.0.113.8" }, SALT, DAY1);
    expect(a.keyHash).not.toBe(b.keyHash);
  });

  it("stores the IP only as a salted hash that changes daily", async () => {
    const a = await resolveSessionKey(chrome, SALT, DAY1);
    const b = await resolveSessionKey(chrome, SALT, DAY2);
    expect(a.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.ipHash).not.toContain("203.0.113.7");
    expect(a.ipHash).not.toBe(b.ipHash);
    expect(a.keyHash).not.toBe(b.keyHash);
  });

  it("depends on the salt secret", async () => {
    const a = await resolveSessionKey(chrome, SALT, DAY1);
    const b = await resolveSessionKey(chrome, `${SALT}x`, DAY1);
    expect(a.keyHash).not.toBe(b.keyHash);
  });

  it("sets the cookie HttpOnly, Secure, SameSite=Lax", () => {
    const cookie = sidCookie("c".repeat(32));
    expect(cookie).toMatch(/^acme_sid=c{32}; /);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
  });
});

describe("request meta", () => {
  it("drops client addresses and cookies, keeps Authorization, flags demo traffic", async () => {
    const request = new Request("https://potemkin-ctf.shiwa.io/api/v1/invoices?limit=5", {
      headers: {
        "user-agent": "python-requests/2.32",
        authorization: "Bearer x",
        cookie: "acme_sid=secret-cookie-value-0000000000",
        "cf-connecting-ip": "203.0.113.7",
        "x-forwarded-for": "203.0.113.7",
        "x-potemkin-demo": "1",
      },
    });
    const meta = await buildRequestMeta(request, "iphash", DAY1);
    expect(meta.url).toBe("/api/v1/invoices?limit=5");
    expect(meta.headers.authorization).toBe("Bearer x");
    expect(meta.headers.cookie).toBeUndefined();
    expect(meta.headers["cf-connecting-ip"]).toBeUndefined();
    expect(meta.headers["x-forwarded-for"]).toBeUndefined();
    expect(JSON.stringify(meta)).not.toContain("203.0.113.7");
    expect(meta.demo).toBe(true);
    expect(meta.bodySnippet).toBeNull();
  });

  it("reads at most 16 KiB of the body and leaves the original body intact", async () => {
    const big = "x".repeat(40_000);
    const request = new Request("https://potemkin-ctf.shiwa.io/api/v1/auth/login", { method: "POST", body: big });
    const snippet = await readBodySnippet(request);
    expect(snippet).toHaveLength(16 * 1024);
    await expect(request.text()).resolves.toHaveLength(40_000);
  });
});
