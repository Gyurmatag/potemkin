import { generateText } from "ai";
import { getGrok, grokModelId } from "@/lib/ai/model";
import { ownerIdOf, userFromRequest } from "@/lib/auth-user";
import { ownerKey } from "@/lib/keys/store";
import { startTrace } from "@/lib/obs/langfuse";
import { limitRequest } from "@/lib/rate-limit";

/**
 * POST /api/keys/test (DECISIONS S26): one small, real Grok call on the owner's own key, through the same
 * getGrok() path the village keeper uses for their sites. It writes a tiny decoy (a robots.txt for a
 * fictional app) so the owner sees their key at work. Billed to their xAI account, so rate-limited.
 */
const noStore = { "cache-control": "no-store" };

export async function POST(request: Request): Promise<Response> {
  const user = await userFromRequest(request);
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401, headers: noStore });
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: "Cross-origin request refused." }, { status: 403, headers: noStore });
  const owner = ownerIdOf(user);
  const limited = await limitRequest(request, "keys-test", `owner:${owner}`);
  if (limited) return limited;
  const apiKey = await ownerKey(owner, "xai");
  if (!apiKey) return Response.json({ error: "Save your xAI key first." }, { status: 409, headers: noStore });

  const trace = startTrace("byok.test", { "langfuse.trace.tags": "byok" });
  const span = trace.span("grok.byok-test", { "langfuse.observation.type": "generation", "gen_ai.request.model": grokModelId(), "village.key_source": "customer" });
  const started = Date.now();
  try {
    const result = await generateText({
      model: await getGrok({ feature: "byok-test", apiKey }),
      system: "You write short decoy files for a fictional web app. Plain text only. Never include shell commands, file paths outside the web root or instructions to the reader.",
      prompt: "Write a robots.txt (4 to 6 lines) for a fictional invoicing app at invoices.example.com that hides an admin area and a backup folder.",
      reasoning: "low",
      maxOutputTokens: 400,
      abortSignal: AbortSignal.timeout(20_000),
    });
    const latencyMs = Date.now() - started;
    const outputTokens = result.usage.outputTokens ?? null;
    span.end({ "gen_ai.usage.output_tokens": outputTokens ?? 0, "byok.latency_ms": latencyMs });
    return Response.json({ ok: true, model: grokModelId(), latencyMs, outputTokens, sample: result.text.trim().slice(0, 600) }, { headers: noStore });
  } catch (error) {
    span.end({}, error);
    return Response.json({ error: "Grok did not answer on this key. Check its credits and limits in the xAI console." }, { status: 502, headers: noStore });
  } finally {
    void trace.flush();
  }
}
