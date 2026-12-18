import { describe, expect, it } from "vitest";
import { passcodeMatches, signSession, verifySession } from "@/lib/session-core";

const secret = "s".repeat(48);

describe("session tokens", () => {
  it("round-trips a valid token", async () => {
    const token = await signSession({ sid: "a", role: "console", exp: Date.now() + 60_000 }, secret);
    await expect(verifySession(token, secret)).resolves.toMatchObject({ sid: "a", role: "console" });
  });

  it("rejects a tampered payload", async () => {
    const token = await signSession({ sid: "a", role: "console", exp: Date.now() + 60_000 }, secret);
    const [, signature] = token.split(".");
    const forged = `${btoa(JSON.stringify({ sid: "b", role: "console", exp: Date.now() + 60_000 })).replace(/=+$/, "")}.${signature}`;
    await expect(verifySession(forged, secret)).resolves.toBeNull();
  });

  it("rejects another secret and an expired token", async () => {
    const token = await signSession({ sid: "a", role: "console", exp: Date.now() + 60_000 }, secret);
    await expect(verifySession(token, "t".repeat(48))).resolves.toBeNull();
    const old = await signSession({ sid: "a", role: "console", exp: Date.now() - 1 }, secret);
    await expect(verifySession(old, secret)).resolves.toBeNull();
  });

  it("refuses a short secret", async () => {
    await expect(signSession({ sid: "a", role: "console", exp: Date.now() + 1 }, "short")).rejects.toThrow();
  });
});

describe("passcode", () => {
  it("matches only the exact passcode", async () => {
    await expect(passcodeMatches("correct horse", "correct horse")).resolves.toBe(true);
    await expect(passcodeMatches("correct hors", "correct horse")).resolves.toBe(false);
    await expect(passcodeMatches("", "")).resolves.toBe(false);
  });
});
