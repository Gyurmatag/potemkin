import { describe, expect, it, vi } from "vitest";
import { MAX_RUNNER_BODY_BYTES, handleClaim, handleLaunch, handleLaunchStatus, handleRunState, type LaunchDeps, type RunnerDeps } from "@/lib/attacker/handlers";
import { toLaunchStatus } from "@/lib/attacker/runs";
import type { AttackerRunRecord } from "@/lib/types";
import { passcodeMatches } from "@/lib/session-core";

const CONSOLE = "https://potemkin.shiwa.io";

function theater(overrides: Partial<ReturnType<LaunchDeps["theater"]>> = {}) {
  return {
    enqueueLaunch: vi.fn(async () => ({ launchId: "abc", state: "pending" as const })),
    takePendingLaunch: vi.fn(async () => ({ launchId: "abc", requestedAt: 1 })),
    setRunState: vi.fn(async (launchId: string) => ({ launchId, state: "done" as const, requestedAt: 1, updatedAt: 2 })),
    attackerRuns: vi.fn(async () => []),
    ...overrides,
  };
}

const signedIn: LaunchDeps["requireConsole"] = async () => ({ session: { sid: "s" } });
const signedOut: LaunchDeps["requireConsole"] = async () => Response.json({ error: "Sign in" }, { status: 401 });
const runnerOk: RunnerDeps["requireRunner"] = async () => null;
const runnerDenied: RunnerDeps["requireRunner"] = async () => Response.json({ error: "Unauthorized." }, { status: 401 });

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${CONSOLE}/api/attacker/pending`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers });

const usage = {
  model: "grok-4.7",
  inputTokens: 10,
  outputTokens: 5,
  reasoningTokens: 0,
  cachedInputTokens: 0,
  costUsdTicks: null,
  steps: 1,
  httpRequests: 2,
  wallMs: 100,
  outcome: "stopped",
  sessionTag: null,
};

describe("POST /api/attacker/launch", () => {
  it("queues a run for a signed-in console session", async () => {
    const t = theater();
    const res = await handleLaunch(new Request(`${CONSOLE}/api/attacker/launch`, { method: "POST", headers: { origin: CONSOLE } }), { requireConsole: signedIn, theater: () => t });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ launchId: "abc", state: "pending" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("refuses without a console session and never touches the queue", async () => {
    const t = theater();
    const res = await handleLaunch(new Request(`${CONSOLE}/api/attacker/launch`, { method: "POST" }), { requireConsole: signedOut, theater: () => t });
    expect(res.status).toBe(401);
    expect(t.enqueueLaunch).not.toHaveBeenCalled();
  });

  it("refuses a cross-origin POST before checking the session", async () => {
    const t = theater();
    const requireConsole = vi.fn(signedIn);
    const res = await handleLaunch(new Request(`${CONSOLE}/api/attacker/launch`, { method: "POST", headers: { origin: "https://evil.example" } }), { requireConsole, theater: () => t });
    expect(res.status).toBe(403);
    expect(requireConsole).not.toHaveBeenCalled();
    expect(t.enqueueLaunch).not.toHaveBeenCalled();
  });

  it("answers busy as a normal LaunchResponse and a stuck Theater with 503", async () => {
    const busy = theater({ enqueueLaunch: vi.fn(async () => ({ busy: true as const, run: null })) });
    expect(await (await handleLaunch(new Request(`${CONSOLE}/x`, { method: "POST" }), { requireConsole: signedIn, theater: () => busy })).json()).toEqual({ busy: true, run: null });
    vi.useFakeTimers();
    try {
      const stuck = theater({ enqueueLaunch: vi.fn(() => new Promise<never>(() => undefined)) });
      const pending = handleLaunch(new Request(`${CONSOLE}/x`, { method: "POST" }), { requireConsole: signedIn, theater: () => stuck });
      await vi.advanceTimersByTimeAsync(5_001);
      expect((await pending).status).toBe(503);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("GET /api/attacker/launch", () => {
  const record: AttackerRunRecord = {
    launchId: "abc",
    state: "done",
    requestedAt: 1_700_000_000_000,
    startedAt: 1_700_000_001_000,
    finishedAt: 1_700_000_090_000,
    outcome: "reported",
    usage: {
      model: "grok-4.7",
      inputTokens: 10,
      outputTokens: 5,
      reasoningTokens: 0,
      cachedInputTokens: 0,
      costUsdTicks: null,
      steps: 1,
      httpRequests: 2,
      wallMs: 100,
      outcome: "reported",
      sessionTag: "k3xmq2ab",
    },
  };

  it("returns the latest launch for a signed-in console session", async () => {
    const t = theater({ attackerRuns: vi.fn(async () => [record]) });
    const res = await handleLaunchStatus(new Request(`${CONSOLE}/api/attacker/launch`, { headers: { origin: CONSOLE } }), { requireConsole: signedIn, theater: () => t });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(toLaunchStatus(record));
    expect(t.attackerRuns).toHaveBeenCalledWith(1);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("returns null when nothing has been queued", async () => {
    const res = await handleLaunchStatus(new Request(`${CONSOLE}/api/attacker/launch`), { requireConsole: signedIn, theater: () => theater() });
    expect(await res.json()).toEqual({ launch: null });
  });

  it("requires the console session and refuses a cross-origin read", async () => {
    const t = theater();
    expect((await handleLaunchStatus(new Request(`${CONSOLE}/api/attacker/launch`), { requireConsole: signedOut, theater: () => t })).status).toBe(401);
    expect(t.attackerRuns).not.toHaveBeenCalled();
    const cross = await handleLaunchStatus(new Request(`${CONSOLE}/api/attacker/launch`, { headers: { origin: "https://evil.example" } }), { requireConsole: signedIn, theater: () => t });
    expect(cross.status).toBe(403);
    expect(t.attackerRuns).not.toHaveBeenCalled();
  });
});

describe("GET /api/attacker/pending", () => {
  it("requires the runner token", async () => {
    const t = theater();
    const res = await handleClaim(new Request(`${CONSOLE}/api/attacker/pending`), { requireRunner: runnerDenied, theater: () => t });
    expect(res.status).toBe(401);
    expect(t.takePendingLaunch).not.toHaveBeenCalled();
  });

  it("returns the claimed launch", async () => {
    const res = await handleClaim(new Request(`${CONSOLE}/api/attacker/pending`), { requireRunner: runnerOk, theater: () => theater() });
    expect(await res.json()).toEqual({ launch: { launchId: "abc", requestedAt: 1 } });
  });
});

describe("POST /api/attacker/pending", () => {
  it("requires the runner token before reading the body", async () => {
    const t = theater();
    const res = await handleRunState(post({ launchId: "abc", state: "done" }), { requireRunner: runnerDenied, theater: () => t });
    expect(res.status).toBe(401);
    expect(t.setRunState).not.toHaveBeenCalled();
  });

  it("passes outcome and validated usage to the Theater", async () => {
    const t = theater();
    const res = await handleRunState(post({ launchId: "abc", state: "done", outcome: "stopped", usage }), { requireRunner: runnerOk, theater: () => t });
    expect(res.status).toBe(200);
    expect(t.setRunState).toHaveBeenCalledWith("abc", "done", { outcome: "stopped", usage });
  });

  it.each([
    ["not JSON", "{", 400],
    ["an unknown state", { launchId: "abc", state: "pending" }, 400],
    ["a path in the launch id", { launchId: "../x", state: "done" }, 400],
    ["negative tokens", { launchId: "abc", state: "done", usage: { ...usage, inputTokens: -1 } }, 400],
    ["a fractional cost in ticks", { launchId: "abc", state: "done", usage: { ...usage, costUsdTicks: 1.5 } }, 400],
    ["a bad session tag", { launchId: "abc", state: "done", usage: { ...usage, sessionTag: "<script>" } }, 400],
    ["an unknown outcome", { launchId: "abc", state: "done", outcome: "won" }, 400],
  ])("rejects %s", async (_label, body, status) => {
    const t = theater();
    const res = await handleRunState(post(body), { requireRunner: runnerOk, theater: () => t });
    expect(res.status).toBe(status);
    expect(t.setRunState).not.toHaveBeenCalled();
  });

  it("rejects an oversized body, declared or actual", async () => {
    const t = theater();
    const declared = await handleRunState(post({ launchId: "abc", state: "done" }, { "content-length": String(MAX_RUNNER_BODY_BYTES + 1) }), { requireRunner: runnerOk, theater: () => t });
    expect(declared.status).toBe(413);
    const actual = await handleRunState(post(`{"launchId":"abc","state":"done","pad":"${"x".repeat(MAX_RUNNER_BODY_BYTES)}"}`), { requireRunner: runnerOk, theater: () => t });
    expect(actual.status).toBe(413);
    expect(t.setRunState).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown launch", async () => {
    const t = theater({ setRunState: vi.fn(async () => null) });
    expect((await handleRunState(post({ launchId: "zzz", state: "done" }), { requireRunner: runnerOk, theater: () => t })).status).toBe(404);
  });
});

describe("runner token compare (lib/session-core passcodeMatches, used by requireRunner)", () => {
  it("matches only the exact token and never an empty expected value", async () => {
    expect(await passcodeMatches("runner-token-123", "runner-token-123")).toBe(true);
    expect(await passcodeMatches("runner-token-12", "runner-token-123")).toBe(false);
    expect(await passcodeMatches("runner-token-1234", "runner-token-123")).toBe(false);
    expect(await passcodeMatches("", "")).toBe(false);
  });
});
