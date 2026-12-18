import { createXai } from "@ai-sdk/xai";
import { createAI } from "agents/models/ai-sdk";
import type { LanguageModel } from "ai";
import { env } from "cloudflare:workers";
import { secret } from "@/lib/env";

/**
 * Grok, the one model client of the app (docs/DECISIONS.md D5). Three real routes, chosen with AI_ROUTE
 * in cloudflare.config.ts, tried in this order and decided with the /status smoke test:
 *
 * 1. "gateway": the AI Gateway catalog model `xai/<GROK_MODEL>` through the AI binding with `createAI`.
 *    The gateway supplies the key: Unified Billing credit, or an xAI key stored on the gateway as BYOK.
 *    https://developers.cloudflare.com/agents/models/ai-sdk/
 * 2. "byok": the xAI provider with XAI_API_KEY, sent through the gateway's grok endpoint
 *    (`env.AI.gateway(id).getUrl("grok")`), chat completions because that is what the gateway's grok
 *    provider documents. Logged in the gateway like route 1.
 *    https://developers.cloudflare.com/ai-gateway/usage/providers/grok/ ·
 *    https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/
 * 3. "direct": the xAI Responses API with XAI_API_KEY (AI SDK xAI provider), traced in Langfuse.
 *    https://ai-sdk.dev/providers/ai-sdk-providers/xai · https://docs.grok.com/developers/models/grok-4.7
 *
 * Owner after task 01: task 06 (`web/lib/ai/**`, the village keeper). (Read 2026-12-18.)
 */
export const AI_ROUTES = ["gateway", "byok", "direct"] as const;
export type AiRoute = (typeof AI_ROUTES)[number];

export function configuredRoute(): AiRoute {
  const value = env.AI_ROUTE as string;
  return (AI_ROUTES as readonly string[]).includes(value) ? (value as AiRoute) : "gateway";
}

export function grokModelId(): string {
  return env.GROK_MODEL || "grok-4.7";
}

/**
 * The Grok model for one feature (shown in the gateway log metadata). `apiKey` is a customer's own xAI key
 * (bring your own key, DECISIONS S26): it always goes the "byok" way, through the gateway when the binding
 * is there (so the call is still logged), else straight to xAI. Without it the hosted route applies.
 */
export async function getGrok(options: { feature: string; route?: AiRoute; apiKey?: string | null }): Promise<LanguageModel> {
  const customerKey = options.apiKey ?? null;
  const route = customerKey ? (env.AI ? "byok" : "direct") : (options.route ?? configuredRoute());
  if (route === "direct") {
    return createXai({ apiKey: customerKey ?? xaiKey("direct") })(grokModelId());
  }
  // Left out in LOCAL_ONLY mode (cloudflare.config.ts): no local simulator exists for it.
  if (!env.AI) throw new AiNotConfiguredError("Local mode: the AI binding is not connected.");
  if (route === "byok") {
    const gateway = env.AI.gateway(env.AI_GATEWAY_ID);
    const baseURL = `${(await gateway.getUrl("grok")).replace(/\/$/, "")}/v1`;
    return createXai({ apiKey: customerKey ?? xaiKey("byok"), baseURL, fetch: gatewayFetch(gateway, baseURL) })(
      grokModelId(),
    );
  }
  const ai = createAI({
    binding: env.AI,
    id: env.AI_GATEWAY_ID,
    metadata: { app: "potemkin", feature: options.feature },
  });
  return ai(`xai/${grokModelId()}`);
}

/**
 * The gateway has authentication on, so a plain fetch to its URL is refused (error 2009). This sends
 * the provider request through the binding's `run()` (Universal Endpoint format), which the binding
 * authenticates; the xAI key travels as the provider's own Authorization header (BYOK per request).
 * https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/ (read 2026-12-18)
 */
function gatewayFetch(gateway: AiGateway, baseURL: string): typeof fetch {
  const prefix = baseURL.replace(/\/v1$/, "");
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (!request.url.startsWith(prefix)) throw new Error("Unexpected xAI request URL.");
    const endpoint = `${url.pathname.slice(new URL(prefix).pathname.length).replace(/^\//, "")}${url.search}`;
    return gateway.run(
      {
        provider: "grok",
        endpoint,
        headers: {
          authorization: request.headers.get("authorization") ?? "",
          "content-type": request.headers.get("content-type") ?? "application/json",
        },
        query: request.body ? await request.json() : {},
      },
      // Gateway metadata is left out: the binding's UniversalGatewayOptions type still requires the
      // deprecated `id`. The log entry still carries provider, model, tokens and cost.
      { signal: request.signal },
    );
  };
}

function xaiKey(route: AiRoute): string {
  const apiKey = secret("XAI_API_KEY");
  if (!apiKey) throw new AiNotConfiguredError(`XAI_API_KEY is not set, so the ${route} route is unavailable.`);
  return apiKey;
}

export class AiNotConfiguredError extends Error {
  override name = "AiNotConfiguredError";
}
