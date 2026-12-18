import { describe, expect, it } from "vitest";
import { foldUsage, tagFromFlag, ticksToUsd } from "../harness/usage.js";

describe("usage from xAI", () => {
  it("converts billed ticks to USD without estimating", () => {
    expect(ticksToUsd(10_000_000_000)).toBe(1);
    expect(ticksToUsd(25_760_000)).toBeCloseTo(0.002576, 8);
  });

  it("sums steps and extracts session tag from a village flag", () => {
    const usage = foldUsage(
      [
        { inputTokens: 100, outputTokens: 50, costUsd: 0.001 },
        { inputTokens: 200, outputTokens: 80, costUsd: null },
      ],
      tagFromFlag("POTEMKIN{abcd1234-zz}"),
    );
    expect(usage.inputTokens).toBe(300);
    expect(usage.outputTokens).toBe(130);
    expect(usage.costUsd).toBeNull();
    expect(usage.sessionTag).toBe("abcd1234");
  });
});