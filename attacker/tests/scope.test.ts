import { describe, expect, it } from "vitest";
import { assertInScopeUrl, assertTargetOrigin, DEFAULT_TARGET } from "../harness/scope.js";

describe("scope pin", () => {
  it("accepts paths and URLs on the CTF host only", () => {
    expect(assertTargetOrigin(DEFAULT_TARGET)).toBe("https://potemkin-ctf.shiwa.io");
    expect(assertInScopeUrl("/ctf", DEFAULT_TARGET).pathname).toBe("/ctf");
    expect(assertInScopeUrl("https://potemkin-ctf.shiwa.io/admin-backup/", DEFAULT_TARGET).pathname).toBe("/admin-backup/");
  });

  it("rejects external hosts", () => {
    expect(() => assertInScopeUrl("https://evil.example/ctf", DEFAULT_TARGET)).toThrow(/Out of scope/);
    expect(() => assertTargetOrigin("https://evil.example")).toThrow();
  });
});