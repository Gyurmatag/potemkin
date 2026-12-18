/**
 * Published grok-4.7 token rates, used only when a response omits `cost_in_usd_ticks`.
 * https://docs.grok.com/developers/pricing (read 2026-12-18)
 * Short context: input $2.00, cached input $0.50, output $6.00 per 1M tokens.
 * Long context (a request whose prompt is at least 200k tokens): $4.00 / $1.00 / $12.00 for every token in that request.
 * Stored usage is a sum across steps. A total at or above 200k with more than one step is not priced:
 * the threshold is per request, and guessing which step crossed it would invent a cost.
 */
export const GROK_47_MODEL = "grok-4.7";
export const GROK_47_LONG_CONTEXT_TOKENS = 200_000;
const SHORT = { input: 2, cached: 0.5, output: 6 };
const LONG = { input: 4, cached: 1, output: 12 };

export type PriceableUsage = {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  steps: number;
};

export function priceGrok47Usd(usage: PriceableUsage): number | null {
  if (usage.model !== GROK_47_MODEL) return null;
  const input = Math.max(0, usage.inputTokens);
  const long = input >= GROK_47_LONG_CONTEXT_TOKENS;
  if (long && usage.steps !== 1) return null;
  const rate = long ? LONG : SHORT;
  const cached = Math.min(Math.max(0, usage.cachedInputTokens), input);
  const fresh = input - cached;
  return (fresh * rate.input + cached * rate.cached + Math.max(0, usage.outputTokens) * rate.output) / 1_000_000;
}
