import { describe, expect, it } from "vitest";
import { TICKS_PER_USD, foldUsage, totalTokens, usageFromStep } from "../harness/usage.ts";

describe("usage from the xAI responses", () => {
  it("reads billed ticks from the provider metadata, then from the raw body, never estimated", () => {
    const usage = { inputTokens: 199, outputTokens: 1, outputTokenDetails: { reasoningTokens: 0 }, inputTokenDetails: { cacheReadTokens: 128 } };
    expect(usageFromStep({ usage, providerMetadata: { xai: { costInUsdTicks: 158_500 } } }).costUsdTicks).toBe(158_500);
    expect(usageFromStep({ usage, response: { body: { usage: { cost_in_usd_ticks: 37_756_000 } } } }).costUsdTicks).toBe(37_756_000);
    expect(usageFromStep({ usage }).costUsdTicks).toBeNull();
    expect(usageFromStep({ usage, providerMetadata: { xai: { costInUsdTicks: -1 } } }).costUsdTicks).toBeNull();
    expect(usageFromStep({ usage }).cachedInputTokens).toBe(128);
    expect(TICKS_PER_USD).toBe(10 ** 10);
  });

  it("sums steps, and one unknown cost makes the run's cost unknown", () => {
    const steps = [
      { inputTokens: 100, outputTokens: 50, reasoningTokens: 20, cachedInputTokens: 0, costUsdTicks: 10 },
      { inputTokens: 200, outputTokens: 80, reasoningTokens: 30, cachedInputTokens: 64, costUsdTicks: null },
    ];
    expect(totalTokens(steps)).toBe(430);
    const run = { model: "grok-4.7", httpRequests: 4, wallMs: 1234.6, outcome: "stopped" as const, sessionTag: null };
    expect(foldUsage(steps, run)).toEqual({
      model: "grok-4.7",
      inputTokens: 300,
      outputTokens: 130,
      reasoningTokens: 50,
      cachedInputTokens: 64,
      costUsdTicks: null,
      steps: 2,
      httpRequests: 4,
      wallMs: 1235,
      outcome: "stopped",
      sessionTag: null,
    });
    expect(foldUsage([steps[0]!], run).costUsdTicks).toBe(10);
    expect(foldUsage([], run).costUsdTicks).toBeNull();
  });
});
