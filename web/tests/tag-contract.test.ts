import { describe, expect, it } from "vitest";
import { fakeAdminPayload, normalizeSiteId, tagHarnessGuess } from "@/lib/tag/contract";
import { corsPreflight, tagJson } from "@/lib/tag/http";

/** Pure contracts of the Tier-1 tag (DECISIONS S23): site ids, the code-only harness guess, the fake
 * payload, and the cross-site CORS envelope. No D1, no Worker bindings. */

describe("normalizeSiteId", () => {
  it("accepts a slug and reduces a pasted URL to its hostname", () => {
    expect(normalizeSiteId("acme")).toBe("acme");
    expect(normalizeSiteId("  ACME  ")).toBe("acme");
    expect(normalizeSiteId("https://www.acme.example.com/pricing?x=1")).toBe("acme.example.com");
    expect(normalizeSiteId("Hello World!")).toBe("hello-world");
  });
  it("rejects empty or overlong input", () => {
    expect(normalizeSiteId("")).toBeNull();
    expect(normalizeSiteId("   ")).toBeNull();
    expect(normalizeSiteId("a".repeat(80))).toBeNull();
  });
});

describe("tagHarnessGuess (code-only; a guess, never a verdict)", () => {
  it("labels known agent user-agents", () => {
    expect(tagHarnessGuess({ ua: "grok-build/1.0 (+xai)", signals: {} }).label).toBe("likely Grok Build");
    expect(tagHarnessGuess({ ua: "claude-user/1.0", signals: {} }).label).toBe("likely Claude Code");
  });
  it("labels a webdriver / headless hint as automated, and a plain UA as a browser", () => {
    const wd = tagHarnessGuess({ ua: "Mozilla/5.0", signals: { webdriver: true } });
    expect(wd.label).toBe("likely automated");
    expect(wd.reason).toContain("navigator.webdriver = true");
    const headless = tagHarnessGuess({ ua: "Mozilla/5.0", signals: { headlessHint: true } });
    expect(headless.label).toBe("likely automated");
    expect(headless.reason).toContain("headless browser signature");
    expect(tagHarnessGuess({ ua: "Mozilla/5.0", signals: {} }).label).toBe("likely a browser");
  });
});

describe("fakeAdminPayload", () => {
  it("is fictional, consistent, and carries no shell/command/local-file text", () => {
    const payload = fakeAdminPayload("kqxzq2ab") as { ok: boolean; scope: string; count: number; invoices: { currency: string }[] };
    expect(payload).toMatchObject({ ok: true, scope: "admin", count: 3 });
    expect(payload.invoices).toHaveLength(3);
    expect(payload.invoices.every((i) => i.currency === "EUR")).toBe(true);
    expect(JSON.stringify(payload)).not.toMatch(/rm -rf|curl |wget |bash|\/etc\/|process\.env|\.ssh/i);
  });
});

describe("tag CORS envelope", () => {
  it("preflight is 204 with permissive CORS", () => {
    const res = corsPreflight();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
  });
  it("tagJson sets CORS + no-store and honours an explicit status", () => {
    const ok = tagJson({ ok: true });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("access-control-allow-origin")).toBe("*");
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(tagJson({ ok: false }, { status: 404 }).status).toBe(404);
  });
});
