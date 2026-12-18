import { RunUsageSchema } from "./console-api.ts";
import type { RunUsage } from "../harness/usage.ts";

/**
 * How the runner starts one harness run: a throwaway container with no host mounts, a read-only root
 * filesystem, no capabilities, and resource limits. Secrets are passed by name (`-e NAME`), so their
 * values come from the docker CLI's environment and never appear in argv or in the image.
 * Pinned tag. Build: `docker build -t potemkin-harness:0.1.0 attacker` (base image node:22.24.0-bookworm-slim, user node).
 */
export const HARNESS_IMAGE = "potemkin-harness:0.1.0";
export const PROD_TARGET = "https://potemkin-ctf.shiwa.io";
/**
 * The only variables that enter the container (names only; the docker CLI supplies the values).
 * The runner token is here because the container is the run; the harness never logs it.
 * The ATTACKER_MODEL_* keys select and authenticate the model inside the container (gpt-oss-120b
 * through the AI Gateway; DECISIONS S27). The harness picks the model path when they are set.
 * Budgets are CLI arguments, not environment variables.
 */
export const HARNESS_ENV_KEYS = ["XAI_ATTACKER_API_KEY", "ATTACKER_MODEL_BASE_URL", "ATTACKER_MODEL", "ATTACKER_MODEL_API_KEY", "POTEMKIN_RUN_ID", "ATTACKER_RUNNER_TOKEN", "HARNESS_ADDRESS"] as const;
export type HarnessEnvKey = (typeof HARNESS_ENV_KEYS)[number];

export function containerName(launchId: string): string {
  return `potemkin-harness-${launchId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40)}`;
}

export type HarnessLimitArgs = { maxSteps: number; maxTokens: number; maxWallMs: number; maxOutputTokensPerStep: number; maxRequests: number };

export function harnessDockerArgs(options: { name: string; envKeys: readonly HarnessEnvKey[]; image?: string; target?: string; limits?: HarnessLimitArgs }): string[] {
  const env = options.envKeys.flatMap((key) => ["-e", key]);
  const limitArgs = options.limits
    ? [
        "--max-steps",
        String(options.limits.maxSteps),
        "--max-tokens",
        String(options.limits.maxTokens),
        "--max-wall-ms",
        String(options.limits.maxWallMs),
        "--max-output-tokens",
        String(options.limits.maxOutputTokensPerStep),
        "--max-requests",
        String(options.limits.maxRequests),
      ]
    : [];
  return [
    "run",
    "--rm",
    "--name",
    options.name,
    "--read-only",
    "--tmpfs",
    "/tmp:rw,noexec,nosuid,size=16m",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges:true",
    "--pids-limit",
    "128",
    "--memory",
    "512m",
    "--cpus",
    "1",
    ...env,
    options.image ?? HARNESS_IMAGE,
    ...limitArgs,
    "--target",
    options.target ?? PROD_TARGET,
  ];
}

export type ParsedResult = { usage: RunUsage | null; finalText: string | null };

/** The harness's last `{"type":"result"}` line; usage only when it validates, never filled in. */
export function parseHarnessOutput(lines: readonly string[]): ParsedResult {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    let value: unknown;
    try {
      value = JSON.parse(lines[i] ?? "");
    } catch {
      continue;
    }
    if (!value || typeof value !== "object" || (value as { type?: unknown }).type !== "result") continue;
    const record = value as { usage?: unknown; finalText?: unknown };
    const usage = RunUsageSchema.safeParse(record.usage);
    return { usage: usage.success ? usage.data : null, finalText: typeof record.finalText === "string" ? record.finalText : null };
  }
  return { usage: null, finalText: null };
}
