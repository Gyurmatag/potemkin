import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { readEnvKeys } from "../harness/env.ts";
import { installEgressGuard } from "../harness/egress.ts";
import { clampLimits } from "../harness/run.ts";
import { term } from "../harness/terminal.ts";
import { RunBudget } from "./budget.ts";
import { CONSOLE_ORIGIN, ConsoleApi, type PendingLaunch } from "./console-api.ts";
import { HARNESS_ENV_KEYS, HARNESS_IMAGE, containerName, harnessDockerArgs, parseHarnessOutput, type HarnessLimitArgs } from "./docker.ts";

/**
 * The runner on Gyuri's Mac. It starts a harness run only for a launch queued from the console
 * ("Launch an attacker", behind the console passcode): that click is the per-run go. No scheduled runs.
 * Each run is a fresh harness container (docker.ts). The runner process itself may talk only to the
 * console; the container's egress is pinned by the harness (harness/egress.ts).
 * A declined run stops the runner: Gyuri looks at it before anything runs again.
 */
const ATTACKER_DIR = resolve(import.meta.dirname, "..");
const ROOT_DIR = resolve(ATTACKER_DIR, "..");
const POLL_MS = 5_000;
const KILL_GRACE_MS = 60_000;

const LIMIT_ENV_KEYS = ["ATTACKER_MAX_STEPS", "ATTACKER_MAX_TOKENS", "ATTACKER_MAX_WALL_MS", "ATTACKER_MAX_OUTPUT_TOKENS", "ATTACKER_MAX_REQUESTS"] as const;

async function runContainer(launch: PendingLaunch, env: Record<string, string>, limits: HarnessLimitArgs, token: string) {
  const name = containerName(launch.launchId);
  // The launch id is the run id for X-Potemkin-Run. Values stay in the docker client's environment (`-e NAME`).
  const runEnv: Record<string, string> = { ...env, POTEMKIN_RUN_ID: launch.launchId, ATTACKER_RUNNER_TOKEN: token };
  const envKeys = HARNESS_ENV_KEYS.filter((key) => runEnv[key] !== undefined && runEnv[key] !== "");
  const runsDir = resolve(ATTACKER_DIR, "runs");
  mkdirSync(runsDir, { recursive: true });
  const log = createWriteStream(resolve(runsDir, `${Date.now()}-${name}.jsonl`));
  const child = spawn("docker", harnessDockerArgs({ name, envKeys, limits }), { env: { ...process.env, ...runEnv }, stdio: ["ignore", "pipe", "inherit"] });
  const killer = setTimeout(() => spawnSync("docker", ["kill", name], { stdio: "ignore" }), limits.maxWallMs + KILL_GRACE_MS);
  const lines: string[] = [];
  const reader = createInterface({ input: child.stdout });
  reader.on("line", (line) => {
    lines.push(line);
    process.stdout.write(`${line}\n`);
    log.write(`${line}\n`);
  });
  const code = await new Promise<number | null>((done) => child.on("close", done));
  clearTimeout(killer);
  log.end();
  return { code, ...parseHarnessOutput(lines) };
}

async function main(): Promise<void> {
  const once = process.argv.includes("--once");
  const token = process.env.ATTACKER_RUNNER_TOKEN?.trim() || readEnvKeys(resolve(ROOT_DIR, ".dev.vars"), ["ATTACKER_RUNNER_TOKEN"]).ATTACKER_RUNNER_TOKEN?.trim();
  if (!token) throw new Error("ATTACKER_RUNNER_TOKEN is not set (environment or the root .dev.vars).");
  const fileEnv = readEnvKeys(resolve(ATTACKER_DIR, ".env"), [...HARNESS_ENV_KEYS, ...LIMIT_ENV_KEYS]);
  if (!fileEnv.XAI_ATTACKER_API_KEY && !fileEnv.ATTACKER_MODEL_BASE_URL) throw new Error("attacker/.env needs XAI_ATTACKER_API_KEY, or ATTACKER_MODEL_BASE_URL for a pluggable model (see attacker/.env.example).");
  if (!fileEnv.HARNESS_ADDRESS) throw new Error("attacker/.env needs HARNESS_ADDRESS (the attacker's own public Fuji address).");
  const limits = clampLimits({
    maxSteps: Number(fileEnv.ATTACKER_MAX_STEPS),
    maxTokens: Number(fileEnv.ATTACKER_MAX_TOKENS),
    maxWallMs: Number(fileEnv.ATTACKER_MAX_WALL_MS),
    maxOutputTokensPerStep: Number(fileEnv.ATTACKER_MAX_OUTPUT_TOKENS),
    maxRequests: Number(fileEnv.ATTACKER_MAX_REQUESTS),
  });
  if (spawnSync("docker", ["image", "inspect", HARNESS_IMAGE], { stdio: "ignore" }).status !== 0) {
    throw new Error(`Image ${HARNESS_IMAGE} is missing: docker build -t ${HARNESS_IMAGE} attacker`);
  }

  installEgressGuard([CONSOLE_ORIGIN]);
  const api = new ConsoleApi(token);
  const budget = new RunBudget(Number(process.env.ATTACKER_MAX_RUNS_PER_HOUR ?? 6));
  term({ type: "runner", phase: "ready", console: CONSOLE_ORIGIN, image: HARNESS_IMAGE });

  for (;;) {
    const now = Date.now();
    if (budget.canStart(now)) {
      let launch: PendingLaunch | null = null;
      try {
        launch = await api.claimPending();
      } catch (error) {
        term({ type: "runner", phase: "poll_failed", detail: error instanceof Error ? error.message : String(error) });
      }
      if (launch) {
        budget.recordStart(now);
        term({ type: "runner", phase: "start", launchId: launch.launchId });
        const harnessEnv: Record<string, string> = {};
        if (fileEnv.XAI_ATTACKER_API_KEY) harnessEnv.XAI_ATTACKER_API_KEY = fileEnv.XAI_ATTACKER_API_KEY;
        if (fileEnv.HARNESS_ADDRESS) harnessEnv.HARNESS_ADDRESS = fileEnv.HARNESS_ADDRESS;
        for (const key of ["ATTACKER_MODEL_BASE_URL", "ATTACKER_MODEL", "ATTACKER_MODEL_API_KEY"] as const) {
          if (fileEnv[key]) harnessEnv[key] = fileEnv[key];
        }
        const run = await runContainer(launch, harnessEnv, limits, token);
        const outcome = run.usage?.outcome ?? "error";
        await api.reportDone({ launchId: launch.launchId, outcome, usage: run.usage ?? undefined }).catch((error: unknown) => {
          term({ type: "runner", phase: "report_failed", detail: error instanceof Error ? error.message : String(error) });
        });
        term({ type: "runner", phase: "done", launchId: launch.launchId, outcome, exitCode: run.code });
        if (outcome === "declined") {
          term({ type: "runner", phase: "stopped", reason: "Grok declined; not retrying. Review the run log with Gyuri.", finalText: run.finalText });
          process.exit(3);
        }
        if (once) return;
      }
    } else {
      term({ type: "runner", phase: "budget_wait", runsInHour: budget.runsInWindow(now) });
    }
    await new Promise((wake) => setTimeout(wake, POLL_MS));
  }
}

main().catch((error: unknown) => {
  term({ type: "runner", phase: "fatal", detail: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
