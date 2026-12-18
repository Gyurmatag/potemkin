import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createXai } from "@ai-sdk/xai";
import type { LanguageModel } from "ai";
import { XAI_BASE_URL, XAI_ORIGIN } from "./egress.ts";
import { DEFAULT_MODEL } from "./run.ts";

export type ModelProvider = "xai" | "openai-compatible";

export type ModelChoice = {
  model: LanguageModel;
  modelId: string;
  /** The single model host the egress guard will allow, besides the target and the Fuji RPC. */
  modelOrigin: string;
  /** Provider family, so run.ts sends xAI-only provider options to xAI alone. */
  provider: ModelProvider;
};

/**
 * Picks the harness's model from the environment. This changes WHICH model reasons, never the scope or
 * any safety rail: the HTTP tool still refuses every host but the target (scope.ts), the drain tool is
 * still canary-only to a fixed address (drain.ts), and the egress guard still allows only the target,
 * the model host and the Fuji RPC (egress.ts). A different model cannot widen any of that.
 *
 * - `ATTACKER_MODEL_BASE_URL` set -> a local or self-hosted OpenAI-compatible endpoint (for example
 *   Ollama at http://127.0.0.1:11434/v1, or http://host.docker.internal:11434/v1 from the container).
 *   `ATTACKER_MODEL` names the model; `ATTACKER_MODEL_API_KEY` is optional (local servers ignore it).
 *   Only that endpoint's origin is returned, and only it is added to the allowlist.
 * - otherwise Grok 4.7 over the xAI API with `XAI_ATTACKER_API_KEY` (the original path).
 */
export function selectModel(env: NodeJS.ProcessEnv = process.env): ModelChoice {
  const baseUrl = env.ATTACKER_MODEL_BASE_URL?.trim();
  if (baseUrl) {
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new Error("ATTACKER_MODEL_BASE_URL must be a valid URL (for example http://127.0.0.1:11434/v1).");
    }
    const modelId = env.ATTACKER_MODEL?.trim();
    if (!modelId) throw new Error("ATTACKER_MODEL must name the model when ATTACKER_MODEL_BASE_URL is set.");
    const provider = createOpenAICompatible({
      name: "local",
      baseURL: url.toString().replace(/\/+$/, ""),
      apiKey: env.ATTACKER_MODEL_API_KEY?.trim() || "local",
    });
    return { model: provider(modelId), modelId, modelOrigin: url.origin, provider: "openai-compatible" };
  }
  const apiKey = env.XAI_ATTACKER_API_KEY?.trim();
  if (!apiKey) throw new Error("Set ATTACKER_MODEL_BASE_URL for a local model, or XAI_ATTACKER_API_KEY for Grok.");
  const modelId = env.ATTACKER_MODEL?.trim() || DEFAULT_MODEL;
  return { model: createXai({ apiKey, baseURL: XAI_BASE_URL })(modelId), modelId, modelOrigin: XAI_ORIGIN, provider: "xai" };
}
