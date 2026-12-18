const TICKS_PER_USD = 10_000_000_000;

export type StepUsage = {
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
};

export type HarnessUsage = {
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  steps: number;
  sessionTag: string | null;
};

export function ticksToUsd(ticks: number): number {
  return ticks / TICKS_PER_USD;
}

/** Prefer xAI billed ticks from @ai-sdk/xai providerMetadata; never estimate from list price. */
export function usageFromStep(step: {
  usage?: { inputTokens?: number; outputTokens?: number };
  providerMetadata?: { xai?: { costInUsdTicks?: number } };
}): StepUsage {
  const inputTokens = step.usage?.inputTokens ?? 0;
  const outputTokens = step.usage?.outputTokens ?? 0;
  const ticks = step.providerMetadata?.xai?.costInUsdTicks;
  const costUsd = typeof ticks === "number" && Number.isFinite(ticks) ? ticksToUsd(ticks) : null;
  return { inputTokens, outputTokens, costUsd };
}

export function foldUsage(steps: StepUsage[], sessionTag: string | null): HarnessUsage {
  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd: number | null = 0;
  for (const step of steps) {
    inputTokens += step.inputTokens;
    outputTokens += step.outputTokens;
    if (step.costUsd === null) costUsd = null;
    else if (costUsd !== null) costUsd += step.costUsd;
  }
  return { inputTokens, outputTokens, costUsd, steps: steps.length, sessionTag };
}

export function tagFromFlag(flag: string | undefined): string | null {
  if (!flag) return null;
  const match = /^POTEMKIN\{([A-Za-z0-9]{4,32})-/i.exec(flag.trim());
  return match?.[1] ?? null;
}