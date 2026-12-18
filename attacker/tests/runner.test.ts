import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readEnvKeys } from "../harness/env.ts";
import { CONSOLE_ORIGIN, ConsoleApi } from "../runner/console-api.ts";
import { HARNESS_ENV_KEYS, HARNESS_IMAGE, containerName, harnessDockerArgs, parseHarnessOutput } from "../runner/docker.ts";

const ROOT = join(import.meta.dirname, "..");

const usage = {
  model: "grok-4.7",
  inputTokens: 10,
  outputTokens: 5,
  reasoningTokens: 2,
  cachedInputTokens: 0,
  costUsdTicks: 100,
  steps: 1,
  httpRequests: 3,
  wallMs: 900,
  outcome: "reported",
  sessionTag: "k3xmq2ab",
};

describe("harness container", () => {
  const args = harnessDockerArgs({
    name: containerName("abc_123"),
    envKeys: ["XAI_ATTACKER_API_KEY", "ATTACKER_MODEL_BASE_URL", "ATTACKER_MODEL", "ATTACKER_MODEL_API_KEY", "POTEMKIN_RUN_ID", "ATTACKER_RUNNER_TOKEN", "HARNESS_ADDRESS"],
    limits: { maxSteps: 40, maxTokens: 400_000, maxWallMs: 720_000, maxOutputTokensPerStep: 4_000, maxRequests: 120 },
  });

  it("has no host mounts, a read-only root, no capabilities and resource limits", () => {
    const joined = args.join(" ");
    for (const flag of ["-v", "--volume", "--mount", "--privileged", "--network", "--net", "--pid", "--ipc", "--cap-add", "--device", "-p", "--publish"]) {
      expect(args).not.toContain(flag);
    }
    expect(joined).not.toMatch(/docker\.sock|:\/work|\$HOME|\/Users\//);
    expect(args).toEqual(expect.arrayContaining(["--rm", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true", "--pids-limit", "--memory", "--cpus"]));
    expect(args.slice(-2)).toEqual(["--target", "https://potemkin-ctf.shiwa.io"]);
    expect(args).toContain(HARNESS_IMAGE);
    expect(args).toEqual(expect.arrayContaining(["--max-steps", "40", "--max-requests", "120"]));
    expect(HARNESS_IMAGE).toBe("potemkin-harness:0.1.0");
  });

  it("targets a localhost origin when asked (for the local handshake test)", () => {
    const local = harnessDockerArgs({ name: "x", envKeys: ["XAI_ATTACKER_API_KEY"], target: "http://localhost:5176" });
    expect(local.slice(-2)).toEqual(["--target", "http://localhost:5176"]);
  });

  it("passes only the named variables, never their values and never a private key", () => {
    const envFlags = args.flatMap((arg, i) => (arg === "-e" ? [args[i + 1]] : []));
    expect(envFlags).toEqual(["XAI_ATTACKER_API_KEY", "ATTACKER_MODEL_BASE_URL", "ATTACKER_MODEL", "ATTACKER_MODEL_API_KEY", "POTEMKIN_RUN_ID", "ATTACKER_RUNNER_TOKEN", "HARNESS_ADDRESS"]);
    expect([...HARNESS_ENV_KEYS]).toEqual(envFlags);
    expect(args.some((arg) => /^[A-Z_]+=/.test(arg) || /xai-|0x[0-9a-fA-F]{20}/.test(arg))).toBe(false);
    expect(HARNESS_ENV_KEYS.some((key) => /PRIVATE|MNEMONIC|SEED/.test(key))).toBe(false);
  });

  it("pins the image tag and runs as non-root", () => {
    const harness = readFileSync(join(ROOT, "Dockerfile"), "utf8");
    const grok = readFileSync(join(ROOT, "grok-build/Dockerfile"), "utf8");
    expect(harness).toMatch(/node:22\.24\.0-bookworm-slim/);
    expect(harness).toMatch(/^USER node$/m);
    expect(grok).toMatch(/GROK_CLI_VERSION=2\.0\.21/);
    expect(grok).toMatch(/^USER node$/m);
    expect(harness + grok).not.toMatch(/:latest/);
  });

  it("sanitises the container name", () => {
    expect(containerName("a b/../c;rm")).toBe("potemkin-harness-abcrm");
  });
});

describe("harness output", () => {
  it("takes the last valid result line", () => {
    const lines = ['{"type":"http"}', "not json", JSON.stringify({ type: "result", usage, finalText: null })];
    expect(parseHarnessOutput(lines).usage).toEqual(usage);
  });

  it("never fills in usage when the harness produced none or an invalid one", () => {
    expect(parseHarnessOutput(['{"type":"error","error":"x"}']).usage).toBeNull();
    expect(parseHarnessOutput([JSON.stringify({ type: "result", usage: { ...usage, inputTokens: -1 } })]).usage).toBeNull();
    expect(parseHarnessOutput([JSON.stringify({ type: "result", usage: { ...usage, sessionTag: "NOT-A-TAG" } })]).usage).toBeNull();
  });
});

describe("console API client", () => {
  it("claims with the bearer token and validates the body", async () => {
    const fetch = vi.fn(async () => Response.json({ launch: { launchId: "abc123", requestedAt: 1 } }));
    const api = new ConsoleApi("tok", fetch as unknown as typeof globalThis.fetch);
    await expect(api.claimPending()).resolves.toEqual({ launchId: "abc123", requestedAt: 1 });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${CONSOLE_ORIGIN}/api/attacker/pending`);
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer tok");
    expect(init.redirect).toBe("error");
  });

  it("rejects an unexpected body or status", async () => {
    const bad = new ConsoleApi("tok", (async () => Response.json({ launch: { launchId: "../x", requestedAt: 1 } })) as unknown as typeof fetch);
    await expect(bad.claimPending()).rejects.toThrow(/unexpected body/);
    const denied = new ConsoleApi("tok", (async () => new Response("no", { status: 401 })) as unknown as typeof fetch);
    await expect(denied.claimPending()).rejects.toThrow(/401/);
  });

  it("reports done with the outcome, and usage only when there is one", async () => {
    const fetch = vi.fn(async () => Response.json({}));
    const api = new ConsoleApi("tok", fetch as unknown as typeof globalThis.fetch);
    await api.reportDone({ launchId: "abc", outcome: "error" });
    await api.reportDone({ launchId: "abc", outcome: "reported", usage: usage as never });
    const bodies = fetch.mock.calls.map((call) => JSON.parse(String((call as unknown as [string, RequestInit])[1].body)) as Record<string, unknown>);
    expect(bodies[0]).toEqual({ launchId: "abc", state: "done", outcome: "error" });
    expect(bodies[1]).toMatchObject({ state: "done", outcome: "reported", usage });
  });
});

describe("readEnvKeys", () => {
  it("returns only the named keys and skips everything else", () => {
    const dir = mkdtempSync(join(tmpdir(), "potemkin-env-"));
    const file = join(dir, ".dev.vars");
    writeFileSync(file, 'OPERATOR_PRIVATE_KEY=0xabc\nATTACKER_RUNNER_TOKEN="runner-token"\n# comment\nOTHER=1\n');
    expect(readEnvKeys(file, ["ATTACKER_RUNNER_TOKEN"])).toEqual({ ATTACKER_RUNNER_TOKEN: "runner-token" });
    expect(readEnvKeys(join(dir, "missing"), ["ATTACKER_RUNNER_TOKEN"])).toEqual({});
  });
});
