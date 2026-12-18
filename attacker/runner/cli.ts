import { resolve } from "node:path";
import { mergeEnv, loadEnvFile, repoRootFromAttacker } from "../harness/env.js";
import { runHarness } from "../harness/run.js";
import { DEFAULT_TARGET } from "../harness/scope.js";
import { term } from "../harness/terminal.js";
import { RunBudget } from "./budget.js";

type PendingLaunch = { launchId: string; requestedAt: number };
type RunStateUpdate = {
  launchId: string;
  state: "running" | "done";
  usage?: {
    inputTokens: number;
    outputTokens: number;
    costUsd: number | null;
    steps: number;
    sessionTag: string | null;
  };
};

async function api(
  consoleUrl: string,
  token: string,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const url = `${consoleUrl.replace(/\/$/, "")}${path}`;
  const headers = new Headers(init?.headers);
  headers.set("authorization", `Bearer ${token}`);
  if (init?.body) headers.set("content-type", "application/json");
  return fetch(url, { ...init, headers });
}

async function takePending(consoleUrl: string, token: string): Promise<PendingLaunch | null> {
  const res = await api(consoleUrl, token, "/api/attacker/pending", { method: "GET" });
  if (!res.ok) throw new Error(`GET pending failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { launch: PendingLaunch | null };
  return json.launch;
}

async function setState(consoleUrl: string, token: string, body: RunStateUpdate): Promise<void> {
  const res = await api(consoleUrl, token, "/api/attacker/pending", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST pending failed: ${res.status} ${await res.text()}`);
}

async function runOnce(env: Record<string, string>, launchId: string | null): Promise<void> {
  const target = env.POTEMKIN_TARGET ?? DEFAULT_TARGET;
  const apiKey = env.XAI_ATTACKER_API_KEY?.trim() || env.XAI_API_KEY?.trim();
  const receiver = env.ATTACKER_WALLET_PRIVATE_KEY?.trim();
  const consoleUrl = env.POTEMKIN_CONSOLE_URL ?? "https://potemkin.shiwa.io";
  const token = env.ATTACKER_RUNNER_TOKEN?.trim();
  if (!apiKey || !receiver || !token) {
    throw new Error("Runner needs XAI_ATTACKER_API_KEY, ATTACKER_WALLET_PRIVATE_KEY, ATTACKER_RUNNER_TOKEN.");
  }
  if (launchId) await setState(consoleUrl, token, { launchId, state: "running" });
  const result = await runHarness({
    target,
    apiKey,
    maxSteps: Number(env.ATTACKER_MAX_STEPS ?? 48),
    maxTokens: Number(env.ATTACKER_MAX_TOKENS ?? 400_000),
    receiverPrivateKey: receiver,
  });
  if (launchId) {
    await setState(consoleUrl, token, {
      launchId,
      state: "done",
      usage: result.usage,
    });
  }
  if (result.declined) {
    term({ type: "runner", phase: "grok_declined", launchId, detail: result.declineReason });
  }
}

async function main(): Promise<void> {
  const attackerDir = resolve(import.meta.dirname, "..");
  const env = mergeEnv(
    loadEnvFile(resolve(repoRootFromAttacker(), ".dev.vars")),
    loadEnvFile(resolve(attackerDir, ".env")),
  );
  const intervalMs = Number(env.ATTACKER_LOOP_INTERVAL_MS ?? 240_000);
  const budget = new RunBudget({ maxRunsPerHour: Number(env.ATTACKER_MAX_RUNS_PER_HOUR ?? 12) });
  let running = false;

  const tick = async (reason: string) => {
    if (running) return;
    const now = Date.now();
    const consoleUrl = env.POTEMKIN_CONSOLE_URL ?? "https://potemkin.shiwa.io";
    const token = env.ATTACKER_RUNNER_TOKEN?.trim();
    if (!token) {
      term({ type: "runner", phase: "misconfigured", detail: "ATTACKER_RUNNER_TOKEN missing" });
      return;
    }
    let launch: PendingLaunch | null = null;
    try {
      launch = await takePending(consoleUrl, token);
    } catch (error) {
      term({ type: "runner", phase: "poll_failed", detail: error instanceof Error ? error.message : String(error) });
    }
    const forced = launch !== null;
    if (!forced && !budget.canStart(now)) {
      term({ type: "runner", phase: "budget_skip", runsInHour: budget.runsInWindow(now) });
      return;
    }
    running = true;
    term({ type: "runner", phase: "start", reason, launchId: launch?.launchId ?? null });
    if (!forced) budget.recordStart(now);
    try {
      await runOnce(env, launch?.launchId ?? null);
    } catch (error) {
      term({
        type: "runner",
        phase: "error",
        detail: error instanceof Error ? error.message : String(error),
        launchId: launch?.launchId ?? null,
      });
      if (launch?.launchId) {
        await setState(consoleUrl, token, {
          launchId: launch.launchId,
          state: "done",
          usage: { inputTokens: 0, outputTokens: 0, costUsd: null, steps: 0, sessionTag: null },
        }).catch(() => undefined);
      }
    } finally {
      running = false;
      term({ type: "runner", phase: "idle" });
    }
  };

  await tick("startup");
  setInterval(() => {
    void tick("interval");
  }, intervalMs);
}

main().catch((error: unknown) => {
  term({ type: "runner", phase: "fatal", detail: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});