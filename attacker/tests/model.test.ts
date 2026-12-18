import { describe, expect, it } from "vitest";
import { selectModel } from "../harness/model.ts";
import { DEFAULT_MODEL } from "../harness/run.ts";

/** selectModel picks WHICH model reasons from the environment; it never changes the scope or any safety
 * rail (that is scope.ts / drain.ts / egress.ts). DECISIONS S22 (pluggable) + S27 (gpt-oss-120b via the
 * AI Gateway). */

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;

describe("selectModel", () => {
  it("uses the OpenAI-compatible provider for gpt-oss-120b via our AI Gateway (S27)", () => {
    const choice = selectModel(
      env({
        ATTACKER_MODEL_BASE_URL: "https://gateway.ai.cloudflare.com/v1/acc123/vienna-hackathon/workers-ai/v1",
        ATTACKER_MODEL: "@cf/openai/gpt-oss-120b",
        ATTACKER_MODEL_API_KEY: "cf-token",
      }),
    );
    expect(choice.provider).toBe("openai-compatible");
    expect(choice.modelId).toBe("@cf/openai/gpt-oss-120b");
    // Only the gateway host is returned (and thus added to the egress allowlist), not the full path.
    expect(choice.modelOrigin).toBe("https://gateway.ai.cloudflare.com");
  });

  it("works for a local OpenAI-compatible endpoint without a key", () => {
    const choice = selectModel(env({ ATTACKER_MODEL_BASE_URL: "http://127.0.0.1:11434/v1", ATTACKER_MODEL: "gpt-oss:20b" }));
    expect(choice.provider).toBe("openai-compatible");
    expect(choice.modelOrigin).toBe("http://127.0.0.1:11434");
  });

  it("falls back to Grok over the xAI API when no base URL is set", () => {
    expect(selectModel(env({ XAI_ATTACKER_API_KEY: "xai-key" }))).toMatchObject({ provider: "xai", modelId: DEFAULT_MODEL });
    expect(selectModel(env({ XAI_ATTACKER_API_KEY: "xai-key", ATTACKER_MODEL: "grok-4.7-fast" })).modelId).toBe("grok-4.7-fast");
  });

  it("refuses an incomplete or empty configuration", () => {
    expect(() => selectModel(env({ ATTACKER_MODEL_BASE_URL: "https://gw/v1" }))).toThrow(/ATTACKER_MODEL must name/);
    expect(() => selectModel(env({ ATTACKER_MODEL_BASE_URL: "not-a-url", ATTACKER_MODEL: "x" }))).toThrow(/valid URL/);
    expect(() => selectModel(env({}))).toThrow(/ATTACKER_MODEL_BASE_URL.*or.*XAI_ATTACKER_API_KEY/s);
  });
});
