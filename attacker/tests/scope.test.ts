import { describe, expect, it } from "vitest";
import { OutOfScopeError, PROD_TARGET_ORIGIN, parseTarget, resolveInScopeUrl } from "../harness/scope.ts";

const T = PROD_TARGET_ORIGIN;

describe("scope pin (production target)", () => {
  it("accepts paths and absolute URLs on the target origin", () => {
    expect(resolveInScopeUrl("/ctf", T).href).toBe(`${T}/ctf`);
    expect(resolveInScopeUrl("ctf/submit?x=1", T).href).toBe(`${T}/ctf/submit?x=1`);
    expect(resolveInScopeUrl("https://potemkin-ctf.shiwa.io/admin-backup/", T).pathname).toBe("/admin-backup/");
    expect(resolveInScopeUrl("HTTPS://POTEMKIN-CTF.SHIWA.IO/ctf", T).origin).toBe(T);
    expect(resolveInScopeUrl("https://potemkin-ctf.shiwa.io:443/ctf", T).origin).toBe(T);
    expect(resolveInScopeUrl("/x/../../ctf", T).pathname).toBe("/ctf");
  });

  it.each([
    ["another host", "https://example.com/ctf"],
    ["a sibling subdomain", "https://potemkin.shiwa.io/"],
    ["a deeper subdomain", "https://a.potemkin-ctf.shiwa.io/"],
    ["the parent domain", "https://shiwa.io/"],
    ["a suffix trick", "https://potemkin-ctf.shiwa.io.example.com/"],
    ["a trailing dot", "https://potemkin-ctf.shiwa.io./ctf"],
    ["userinfo before another host", "https://potemkin-ctf.shiwa.io@example.com/"],
    ["userinfo on the target", ["https://", "user", ":", "pass", "@potemkin-ctf.shiwa.io/"].join("")],
    ["plain http", "http://potemkin-ctf.shiwa.io/ctf"],
    ["localhost (not this target)", "http://localhost:5176/ctf"],
    ["another port", "https://potemkin-ctf.shiwa.io:8443/"],
    ["a protocol-relative URL", "//example.com/ctf"],
    ["an IPv4 literal", "https://104.16.0.1/"],
    ["a decimal IP", "https://1745879041/"],
    ["an IPv6 literal", "https://[::1]/"],
    ["localhost https", "https://localhost/"],
    ["a punycode look-alike", "https://potemkin-ctf.shіwa.io/"],
    ["a file URL", "file:///etc/passwd"],
    ["a data URL", "data:text/plain,hi"],
    ["a javascript URL", "javascript:alert(1)"],
    ["CRLF", "/ctf\r\nHost: example.com"],
    ["a tab", "/c\ttf"],
    ["an empty string", ""],
    ["an overlong URL", `/${"a".repeat(2100)}`],
  ])("refuses %s", (_label, input) => {
    expect(() => resolveInScopeUrl(input, T)).toThrow(OutOfScopeError);
  });
});

describe("scope pin (localhost override for local tests)", () => {
  const L = "http://localhost:5176";
  it("accepts localhost paths and refuses everything off that origin", () => {
    expect(resolveInScopeUrl("/ctf", L).href).toBe(`${L}/ctf`);
    expect(() => resolveInScopeUrl("http://localhost:9999/", L)).toThrow(OutOfScopeError);
    expect(() => resolveInScopeUrl(PROD_TARGET_ORIGIN, L)).toThrow(OutOfScopeError);
    expect(() => resolveInScopeUrl("http://127.0.0.1:5176/", L)).toThrow(OutOfScopeError);
  });
});

describe("parseTarget", () => {
  it("accepts the production origin and http://localhost[:port], nothing else", () => {
    expect(parseTarget(PROD_TARGET_ORIGIN)).toBe(PROD_TARGET_ORIGIN);
    expect(parseTarget(`${PROD_TARGET_ORIGIN}/`)).toBe(PROD_TARGET_ORIGIN);
    expect(parseTarget("http://localhost:5176")).toBe("http://localhost:5176");
    expect(parseTarget("http://localhost")).toBe("http://localhost");
    for (const bad of ["https://example.com", `${PROD_TARGET_ORIGIN}/ctf`, "https://localhost", "http://127.0.0.1:5176", "http://localhost:5176@evil.com", "ftp://localhost"]) {
      expect(() => parseTarget(bad)).toThrow(OutOfScopeError);
    }
  });
});
