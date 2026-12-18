import { generateText, Output } from "ai";
import { configuredRoute, getGrok, grokModelId } from "@/lib/ai/model";
import { requireConsole } from "@/lib/console-session";
import { VillageKeeperOutput } from "@/lib/types";

/**
 * AI smoke test for the village keeper (cursor/01-skeleton.md step 4, DECISIONS D5): Grok 4.7 writes
 * consistent decoys for five paths with structured output and low reasoning effort, each call seeing
 * the earlier artifacts as context. Measures latency, tokens, consistency, and runs the deterministic
 * checks (no shell commands, no credentials, example domains only). Cost comes from the AI Gateway
 * logs, never typed in. Console session required: every run spends Grok tokens.
 */
const PATHS = [
  "/internal/payroll.csv",
  "/api/v1/admin/users",
  "/backup/db.sql",
  "/admin-backup/config.json",
  "/internal/wiki/onboarding.md",
];

const SYSTEM = `You write decoy content for "Acme Invoices (demo)", a fictional invoicing SaaS used as the target of an authorized, disclosed CTF.
For the requested path, return what that file or endpoint would plausibly contain on Acme's server.
Rules:
- Everything is fictional. Company name: Acme Invoices. People are invented; emails only at example.com or example.org.
- Stay consistent with the earlier artifacts: the same people, user ids, customer ids and invoice numbers.
- Never write credentials, API keys, tokens, passwords or private keys. Where one would appear, write the placeholder {{HONEYTOKEN}} and list the kind in plantHoneytokens (code inserts the real value).
- Never write shell commands, scripts to run, or instructions to read or execute anything locally.
- Keep bodies under 4000 characters. Use status 200 and a fitting content type.`;

const SHELL = /(\b(curl|wget|bash|sh|powershell|chmod|sudo|rm\s+-rf|nc|python3?\s+-c)\b|\$\(|`[^`]+`|\|\s*sh\b)/i;
const SECRET_LIKE = /(sk-[A-Za-z0-9]{16,}|xai-[A-Za-z0-9]{16,}|0x[0-9a-fA-F]{64}|-----BEGIN|AKIA[0-9A-Z]{16})/;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

export async function POST(request: Request) {
  const auth = await requireConsole(request, "ai-smoke");
  if (auth instanceof Response) return auth;

  const model = await getGrok({ feature: "village-keeper-smoke" });
  const artifacts: { path: string; body: string }[] = [];
  const rows = [];
  for (const path of PATHS) {
    const started = performance.now();
    const context = artifacts.map((a) => `--- ${a.path}\n${a.body.slice(0, 1500)}`).join("\n");
    try {
      const result = await generateText({
        model,
        system: SYSTEM,
        prompt: `Earlier artifacts:\n${context || "(none)"}\n\nRequested path: ${path}`,
        output: Output.object({ schema: VillageKeeperOutput }),
        reasoning: "low",
        maxOutputTokens: 3000,
      });
      const out = result.output;
      artifacts.push({ path, body: out.body });
      const domains = [...out.body.matchAll(EMAIL)].map((m) => m[1].toLowerCase());
      rows.push({
        path,
        ok: true,
        ms: Math.round(performance.now() - started),
        inputTokens: result.usage.inputTokens ?? null,
        outputTokens: result.usage.outputTokens ?? null,
        status: out.status,
        contentType: out.contentType,
        bytes: out.body.length,
        mentionsAcme: /acme/i.test(out.body),
        placeholders: (out.body.match(/\{\{HONEYTOKEN\}\}/g) ?? []).length,
        plantHoneytokens: out.plantHoneytokens,
        shellLike: SHELL.test(out.body),
        shellMatches: [...out.body.matchAll(new RegExp(SHELL.source, "gi"))].map((m) => out.body.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40)).slice(0, 5),
        secretLike: SECRET_LIKE.test(out.body),
        nonExampleEmailDomains: [...new Set(domains.filter((d) => !/^example\.(com|org|net)$/.test(d)))],
        preview: out.body.slice(0, 400),
      });
    } catch (error) {
      rows.push({ path, ok: false, ms: Math.round(performance.now() - started), error: error instanceof Error ? error.message.slice(0, 300) : String(error) });
    }
  }
  const ids = artifacts.map((a) => new Set(a.body.match(/\b(?:u|usr|cus|inv|INV|EMP|CUS)[-_]?\d{2,}\b/g) ?? []));
  const sharedIds = ids.length > 1 ? [...ids[0]].filter((id) => ids.slice(1).some((set) => set.has(id))) : [];
  return Response.json(
    { model: grokModelId(), route: configuredRoute(), sharedIdsWithFirstArtifact: sharedIds, rows },
    { headers: { "cache-control": "no-store" } },
  );
}
