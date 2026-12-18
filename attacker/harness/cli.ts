import { mergeEnv, loadEnvFile, repoRootFromAttacker } from "./env.js";
import { resolve } from "node:path";
import { DEFAULT_TARGET } from "./scope.js";
import { runHarness } from "./run.js";
import { term } from "./terminal.js";

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--target" && argv[i + 1]) {
      out.target = argv[++i];
    } else if (arg === "--max-steps" && argv[i + 1]) {
      out.maxSteps = argv[++i];
    } else if (arg === "--max-tokens" && argv[i + 1]) {
      out.maxTokens = argv[++i];
    } else if (arg === "--model" && argv[i + 1]) {
      out.model = argv[++i];
    }
  }
  return out;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const attackerDir = resolve(import.meta.dirname, "..");
  const env = mergeEnv(loadEnvFile(resolve(repoRootFromAttacker(), ".dev.vars")), loadEnvFile(resolve(attackerDir, ".env")));
  const target = args.target ?? env.POTEMKIN_TARGET ?? DEFAULT_TARGET;
  const apiKey = env.XAI_ATTACKER_API_KEY?.trim() || env.XAI_API_KEY?.trim();
  if (!apiKey) {
    console.error("Set XAI_ATTACKER_API_KEY (preferred) or XAI_API_KEY in .dev.vars or attacker/.env");
    process.exit(2);
  }
  const receiver = env.ATTACKER_WALLET_PRIVATE_KEY?.trim();
  if (!receiver) {
    console.error("Set ATTACKER_WALLET_PRIVATE_KEY in attacker/.env (npm run wallet:new).");
    process.exit(2);
  }
  const maxSteps = Number(args.maxSteps ?? env.ATTACKER_MAX_STEPS ?? 48);
  const maxTokens = Number(args.maxTokens ?? env.ATTACKER_MAX_TOKENS ?? 400_000);
  const result = await runHarness({
    target,
    apiKey,
    model: args.model ?? "grok-4.7",
    maxSteps: Number.isFinite(maxSteps) ? maxSteps : 48,
    maxTokens: Number.isFinite(maxTokens) ? maxTokens : 400_000,
    receiverPrivateKey: receiver,
  });
  term({ type: "usage", usage: result.usage });
  if (result.declined) {
    term({ type: "error", error: "grok_declined", detail: result.declineReason });
    process.exit(3);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  term({ type: "error", error: "harness_failed", detail: message });
  process.exit(1);
});