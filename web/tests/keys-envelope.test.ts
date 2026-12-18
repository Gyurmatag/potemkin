import { describe, expect, it } from "vitest";
import { open, seal } from "@/lib/keys/envelope";
import { XAI_KEY_PATTERN } from "@/lib/keys/verify-pattern";

const base = "b".repeat(48);
const key = "xai-" + "A1b2C3d4".repeat(8);

describe("BYOK envelope", () => {
  it("round-trips and never stores the key in the clear", async () => {
    const sealed = await seal(base, key, "user_1", "xai");
    expect(sealed.ciphertext).not.toContain(key);
    expect(atob(sealed.ciphertext)).not.toContain(key.slice(4));
    await expect(open(base, sealed.ciphertext, sealed.iv, "user_1", "xai")).resolves.toBe(key);
  });

  it("uses a fresh IV every time", async () => {
    const a = await seal(base, key, "user_1", "xai");
    const b = await seal(base, key, "user_1", "xai");
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it("refuses another owner, another provider and another secret", async () => {
    const sealed = await seal(base, key, "user_1", "xai");
    await expect(open(base, sealed.ciphertext, sealed.iv, "user_2", "xai")).rejects.toThrow();
    await expect(open(base, sealed.ciphertext, sealed.iv, "user_1", "openai")).rejects.toThrow();
    await expect(open("c".repeat(48), sealed.ciphertext, sealed.iv, "user_1", "xai")).rejects.toThrow();
  });

  it("refuses a short base secret", async () => {
    await expect(seal("short", key, "user_1", "xai")).rejects.toThrow();
  });
});

describe("xAI key shape", () => {
  it("accepts xai- keys and rejects others", () => {
    expect(XAI_KEY_PATTERN.test(key)).toBe(true);
    expect(XAI_KEY_PATTERN.test("sk-" + "a".repeat(40))).toBe(false);
    expect(XAI_KEY_PATTERN.test("xai-short")).toBe(false);
    expect(XAI_KEY_PATTERN.test(`xai-${"a".repeat(30)} rm`)).toBe(false);
  });
});
