import { z } from "zod";
import { startTrace } from "@/lib/obs/langfuse";
import { XAI_KEY_PATTERN } from "./verify-pattern";

/**
 * Checks a customer's xAI key with one real, free call: GET https://api.x.ai/v1/models
 * (https://docs.x.ai/docs/api-reference#list-models, read 2026-12-18). The key goes only into the
 * Authorization header; it is never logged, traced or returned.
 */
export { XAI_KEY_PATTERN };

const ModelList = z.object({ data: z.array(z.object({ id: z.string() })) });

export type KeyCheck = { ok: true; models: number } | { ok: false; reason: string };

export async function verifyXaiKey(key: string): Promise<KeyCheck> {
  if (!XAI_KEY_PATTERN.test(key)) return { ok: false, reason: "That does not look like an xAI API key (it starts with xai-)." };
  const trace = startTrace("byok.verify", { "langfuse.trace.tags": "byok" });
  const span = trace.span("xai.models", { "byok.provider": "xai" });
  try {
    const response = await fetch("https://api.x.ai/v1/models", {
      headers: { authorization: `Bearer ${key}`, accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      span.end({ "http.status_code": response.status });
      return { ok: false, reason: "xAI did not accept this key." };
    }
    if (!response.ok) {
      span.end({ "http.status_code": response.status });
      return { ok: false, reason: `xAI answered ${response.status}. Try again in a minute.` };
    }
    const parsed = ModelList.safeParse(await response.json());
    if (!parsed.success) {
      span.end({ "http.status_code": response.status }, new Error("unexpected models response"));
      return { ok: false, reason: "xAI sent an unexpected answer. Try again in a minute." };
    }
    span.end({ "http.status_code": response.status, "byok.models": parsed.data.data.length });
    return { ok: true, models: parsed.data.data.length };
  } catch (error) {
    span.end({}, error);
    return { ok: false, reason: "Could not reach xAI. Try again in a minute." };
  } finally {
    void trace.flush();
  }
}
