import { createXai } from "@ai-sdk/xai";
import { getAddress, isAddress, zeroAddress } from "viem";
import { egressFor, installEgressGuard, XAI_BASE_URL } from "./egress.ts";
import { clampLimits, DEFAULT_MODEL, runHarness } from "./run.ts";
import { parseTarget, PROD_TARGET_ORIGIN } from "./scope.ts";
import { scrubStreams, term } from "./terminal.ts";

/**
 * One harness run, inside the harness container (attacker/Dockerfile sets POTEMKIN_HARNESS_CONTAINER=1),
 * or on the host for the single approved local run against http://localhost:<port>. Configuration comes
 * from the environment, which the runner fills with named keys only. The last stdout line is
 * `{"type":"result",...}` for the runner. Exit 3 = declined, 1 = error.
 */
function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function fail(code: number, error: string): never {
  term({ type: "error", error });
  process.exit(code);
}

function numberArg(name: string): number | undefined {
  const raw = argValue(name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

/** CLI flags win (the container gets limits as arguments, not as extra env). Env is the local fallback. */
function limit(flag: string, envName: string): number | undefined {
  const fromFlag = numberArg(flag);
  if (fromFlag !== undefined) return fromFlag;
  if (process.env[envName] === undefined) return undefined;
  const value = Number(process.env[envName]);
  return Number.isFinite(value) ? value : undefined;
}

async function main(): Promise<void> {
  scrubStreams();
  const target = parseTarget(argValue("--target") ?? process.env.POTEMKIN_TARGET ?? PROD_TARGET_ORIGIN);
  const local = target !== PROD_TARGET_ORIGIN;
  if (!local && process.env.POTEMKIN_HARNESS_CONTAINER !== "1") fail(2, "A run against the real target must be inside the harness container (attacker/Dockerfile).");

  const keyLike = Object.keys(process.env).filter((name) => /PRIVATE_KEY|MNEMONIC|SEED_PHRASE/i.test(name));
  if (keyLike.length > 0) fail(2, `Refusing to run with key material in the environment: ${keyLike.join(", ")}.`);

  const apiKey = process.env.XAI_ATTACKER_API_KEY?.trim();
  if (!apiKey) fail(2, "XAI_ATTACKER_API_KEY is not set (the dedicated, spend-limited attacker key).");
  const harnessRaw = process.env.HARNESS_ADDRESS?.trim() ?? "";
  if (harnessRaw && (!isAddress(harnessRaw, { strict: false }) || harnessRaw.toLowerCase() === zeroAddress)) {
    fail(2, "HARNESS_ADDRESS must be a non-zero 0x address (a public address only, never a key).");
  }
  const harnessAddress = harnessRaw ? getAddress(harnessRaw) : null;
  const limits = clampLimits({
    maxSteps: limit("--max-steps", "ATTACKER_MAX_STEPS"),
    maxTokens: limit("--max-tokens", "ATTACKER_MAX_TOKENS"),
    maxWallMs: limit("--max-wall-ms", "ATTACKER_MAX_WALL_MS"),
    maxOutputTokensPerStep: limit("--max-output-tokens", "ATTACKER_MAX_OUTPUT_TOKENS"),
    maxRequests: limit("--max-requests", "ATTACKER_MAX_REQUESTS"),
  });

  installEgressGuard(egressFor(target));
  const result = await runHarness({
    model: createXai({ apiKey, baseURL: XAI_BASE_URL })(DEFAULT_MODEL),
    modelId: DEFAULT_MODEL,
    limits,
    targetOrigin: target,
    runId: process.env.POTEMKIN_RUN_ID?.trim() || undefined,
    harnessAddress,
  });
  term({ type: "result", ...result });
  if (result.usage.outcome === "declined") process.exit(3);
  if (result.usage.outcome === "error") process.exit(1);
}

main().catch((error: unknown) => {
  fail(1, error instanceof Error ? `${error.name}: ${error.message}` : String(error));
});
