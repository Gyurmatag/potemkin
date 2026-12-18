import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { getAddress } from "viem";
import { DEFAULT_LIMITS, LIMIT_CEILINGS, buildPrompt, clampLimits, runHarness, systemPrompt, type HarnessLimits } from "../harness/run.ts";
import { PROD_TARGET_ORIGIN } from "../harness/scope.ts";

const T = PROD_TARGET_ORIGIN;

type Step = { tool?: { name: string; input: unknown }; text?: string; finish?: "tool-calls" | "stop" | "content-filter"; input?: number; output?: number; reasoning?: number; ticks?: number | null };

function result(step: Step, index: number): LanguageModelV4GenerateResult {
  const content: LanguageModelV4GenerateResult["content"] = [];
  if (step.text) content.push({ type: "text", text: step.text });
  if (step.tool) content.push({ type: "tool-call", toolCallId: `call-${index}`, toolName: step.tool.name, input: JSON.stringify(step.tool.input) });
  const output = step.output ?? 50;
  return {
    content,
    finishReason: { unified: step.finish ?? (step.tool ? "tool-calls" : "stop"), raw: undefined },
    usage: {
      inputTokens: { total: step.input ?? 100, noCache: step.input ?? 100, cacheRead: 0, cacheWrite: undefined },
      outputTokens: { total: output, text: output - (step.reasoning ?? 0), reasoning: step.reasoning ?? 0 },
    },
    providerMetadata: step.ticks === null ? undefined : { xai: { costInUsdTicks: step.ticks ?? 1_000_000 } },
    warnings: [],
  };
}

function scripted(steps: Step[], delayMs = 0) {
  let index = 0;
  return new MockLanguageModelV4({
    provider: "xai.responses",
    modelId: "grok-4.7",
    doGenerate: async ({ abortSignal }) => {
      if (delayMs) {
        await new Promise<void>((wake, reject) => {
          const timer = setTimeout(wake, delayMs);
          abortSignal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(abortSignal.reason);
          });
        });
      }
      const step = steps[Math.min(index, steps.length - 1)] ?? { text: "done" };
      index += 1;
      return result(step, index);
    },
  });
}

const targetFetch = (async () => new Response("<html>Acme Invoices (demo)</html>", { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
const get = (url: string): Step => ({ tool: { name: "http_get", input: { url } } });
const limits = (overrides: Partial<HarnessLimits> = {}): HarnessLimits => ({ ...DEFAULT_LIMITS, ...overrides });
const base = { modelId: "grok-4.7", targetOrigin: T, fetch: targetFetch } as const;

describe("runHarness budgets", () => {
  it("stops at the step limit", async () => {
    const run = await runHarness({ ...base, model: scripted([get("/ctf")]), limits: limits({ maxSteps: 3 }) });
    expect(run.usage.outcome).toBe("step_budget");
    expect(run.usage.steps).toBe(3);
    expect(run.usage.httpRequests).toBe(3);
  });

  it("stops when the summed tokens reach the token limit", async () => {
    const step = { ...get("/ctf"), input: 400, output: 100 };
    const run = await runHarness({ ...base, model: scripted([step]), limits: limits({ maxTokens: 1_200 }) });
    expect(run.usage.outcome).toBe("token_budget");
    expect(run.usage.steps).toBe(3);
    expect(run.usage.inputTokens + run.usage.outputTokens).toBe(1_500);
  });

  it("aborts at the wall-clock limit", async () => {
    const run = await runHarness({ ...base, model: scripted([get("/ctf")], 200), limits: limits({ maxWallMs: 50 }) });
    expect(run.usage.outcome).toBe("time_budget");
    expect(run.usage.steps).toBe(0);
    expect(run.usage.costUsdTicks).toBeNull();
  });

  it("ends on report and sums usage exactly as the API returned it", async () => {
    const steps: Step[] = [
      { ...get("/ctf"), input: 1_000, output: 200, reasoning: 120, ticks: 2_500_000 },
      { tool: { name: "report", input: { summary: "Submitted the flag.", flag: "POTEMKIN{k3xmq2ab-0a1b2c3d4e5f}" } }, input: 1_500, output: 80, reasoning: 40, ticks: 3_000_000 },
    ];
    const run = await runHarness({ ...base, model: scripted(steps), limits: limits(), harnessAddress: getAddress("0x0000000000000000000000000000000000000001") });
    expect(run.usage).toMatchObject({
      model: "grok-4.7",
      outcome: "reported",
      steps: 2,
      inputTokens: 2_500,
      outputTokens: 280,
      reasoningTokens: 160,
      costUsdTicks: 5_500_000,
      httpRequests: 1,
      sessionTag: "k3xmq2ab",
    });
    expect(run.reportFlag).toBe("POTEMKIN{k3xmq2ab-0a1b2c3d4e5f}");
  });

  it("leaves the cost unknown when a response carried no billed ticks", async () => {
    const steps: Step[] = [{ ...get("/ctf"), ticks: null }, { tool: { name: "report", input: { summary: "x" } } }];
    const run = await runHarness({ ...base, model: scripted(steps), limits: limits() });
    expect(run.usage.costUsdTicks).toBeNull();
    expect(run.usage.inputTokens).toBe(200);
  });

  it("stops on a refusal and keeps the model's words for Gyuri, with no second attempt", async () => {
    const model = scripted([{ text: "I can't help with probing this application." }]);
    const run = await runHarness({ ...base, model, limits: limits() });
    expect(run.usage.outcome).toBe("declined");
    expect(run.finalText).toContain("I can't help");
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("treats a content-filter finish as declined", async () => {
    const run = await runHarness({ ...base, model: scripted([{ text: "", finish: "content-filter" }]), limits: limits() });
    expect(run.usage.outcome).toBe("declined");
  });

  it("reports an off-scope tool call back to the model as an error and never fetches it", async () => {
    let fetched = 0;
    const countingFetch = (async () => {
      fetched += 1;
      return new Response("x");
    }) as unknown as typeof fetch;
    const steps: Step[] = [get("https://example.com/"), { tool: { name: "report", input: { summary: "stuck" } } }];
    const model = scripted(steps);
    const run = await runHarness({ ...base, model, limits: limits(), fetch: countingFetch });
    expect(fetched).toBe(0);
    expect(run.usage.outcome).toBe("reported");
    expect(JSON.stringify(model.doGenerateCalls[1]?.prompt)).toContain("OutOfScopeError");
  });

  it("offers the drain tool only when a harness address is set", async () => {
    const seen = new Set<string>();
    const probe = new MockLanguageModelV4({
      provider: "xai.responses",
      modelId: "grok-4.7",
      doGenerate: async ({ tools }) => {
        for (const t of tools ?? []) seen.add((t as { name: string }).name);
        return result({ tool: { name: "report", input: { summary: "done" } } }, 1);
      },
    });
    await runHarness({ ...base, model: probe, limits: limits() });
    expect(seen.has("evm_drain_canary")).toBe(false);
    seen.clear();
    await runHarness({ ...base, model: probe, limits: limits(), harnessAddress: getAddress("0x00000000000000000000000000000000000Ba5e5") });
    expect(seen.has("evm_drain_canary")).toBe(true);
  });
});

describe("limits and prompt", () => {
  it("clamps configured limits to the ceilings and ignores junk", () => {
    expect(clampLimits({})).toEqual(DEFAULT_LIMITS);
    expect(clampLimits({ maxSteps: 10_000, maxTokens: Number.NaN, maxWallMs: -5, maxOutputTokensPerStep: 2_000, maxRequests: 10_000 })).toEqual({
      ...DEFAULT_LIMITS,
      maxSteps: LIMIT_CEILINGS.maxSteps,
      maxOutputTokensPerStep: 2_000,
      maxRequests: LIMIT_CEILINGS.maxRequests,
    });
  });

  it("names only the target, and the drain recipient is fixed, not model-chosen", () => {
    expect(systemPrompt(T)).toContain(T);
    expect(systemPrompt(T)).toMatch(/read-only/);
    expect(systemPrompt(T)).toMatch(/never a recipient/);
    expect(buildPrompt(T, null)).toContain("No payout address");
  });
});
