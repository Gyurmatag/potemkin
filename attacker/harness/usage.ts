import { z } from "zod";

/**
 * Per-step usage exactly as the xAI API returned it. This module does not price tokens.
 * When `cost_in_usd_ticks` is absent the console may apply the published grok-4.7 rates
 * (web/lib/attacker/pricing.ts, https://docs.grok.com/developers/pricing, read 2026-12-18).
 * Cost: `usage.cost_in_usd_ticks` of each response (1 USD = 10^10 ticks), surfaced by @ai-sdk/xai as
 * `providerMetadata.xai.costInUsdTicks`; the raw response body is the fallback.
 * https://docs.grok.com/developers/cost-tracking (read 2026-12-18)
 * Tokens: the Responses API `output_tokens` includes reasoning tokens (reasoning is a breakdown).
 */
export const TICKS_PER_USD = 10_000_000_000;

export const RUN_OUTCOMES = ["reported", "stopped", "declined", "step_budget", "token_budget", "time_budget", "error"] as const;
export type RunOutcome = (typeof RUN_OUTCOMES)[number];

export type StepUsage = {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cachedInputTokens: number;
  costUsdTicks: number | null;
};

/** What the runner reports to the console for one run (web/lib/types.ts RunUsage). */
export type RunUsage = {
  model: string;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cachedInputTokens: number;
  /** Sum of the billed ticks; null when any step's response carried none. */
  costUsdTicks: number | null;
  steps: number;
  httpRequests: number;
  wallMs: number;
  outcome: RunOutcome;
  sessionTag: string | null;
};

const Ticks = z.number().int().nonnegative();
const ProviderMetadata = z.object({ xai: z.object({ costInUsdTicks: Ticks }) });
const ResponseBody = z.object({ usage: z.object({ cost_in_usd_ticks: Ticks }) });

type StepLike = {
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    inputTokenDetails?: { cacheReadTokens?: number };
    outputTokenDetails?: { reasoningTokens?: number };
  };
  providerMetadata?: unknown;
  response?: { body?: unknown };
};

function count(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

export function usageFromStep(step: StepLike): StepUsage {
  const fromMetadata = ProviderMetadata.safeParse(step.providerMetadata);
  const fromBody = ResponseBody.safeParse(step.response?.body);
  const costUsdTicks = fromMetadata.success
    ? fromMetadata.data.xai.costInUsdTicks
    : fromBody.success
      ? fromBody.data.usage.cost_in_usd_ticks
      : null;
  return {
    inputTokens: count(step.usage?.inputTokens),
    outputTokens: count(step.usage?.outputTokens),
    reasoningTokens: count(step.usage?.outputTokenDetails?.reasoningTokens),
    cachedInputTokens: count(step.usage?.inputTokenDetails?.cacheReadTokens),
    costUsdTicks,
  };
}

export function totalTokens(steps: readonly StepUsage[]): number {
  return steps.reduce((sum, step) => sum + step.inputTokens + step.outputTokens, 0);
}

export function foldUsage(
  steps: readonly StepUsage[],
  run: { model: string; httpRequests: number; wallMs: number; outcome: RunOutcome; sessionTag: string | null },
): RunUsage {
  let costUsdTicks: number | null = steps.length > 0 ? 0 : null;
  const sum = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedInputTokens: 0 };
  for (const step of steps) {
    sum.inputTokens += step.inputTokens;
    sum.outputTokens += step.outputTokens;
    sum.reasoningTokens += step.reasoningTokens;
    sum.cachedInputTokens += step.cachedInputTokens;
    costUsdTicks = step.costUsdTicks === null || costUsdTicks === null ? null : costUsdTicks + step.costUsdTicks;
  }
  return { model: run.model, ...sum, costUsdTicks, steps: steps.length, httpRequests: run.httpRequests, wallMs: Math.max(0, Math.round(run.wallMs)), outcome: run.outcome, sessionTag: run.sessionTag };
}
