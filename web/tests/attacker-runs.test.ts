import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { SESSION_WINDOW_SLACK_MS, decoyFromRow, decoyStatsQuery, runCostUsd, runSessionSelector, sumRunUsage, ticksToUsd, toLaunchStatus, type DecoyRow } from "@/lib/attacker/runs";
import type { AttackerRunRecord, RunUsage } from "@/lib/types";

const usage = (over: Partial<RunUsage> = {}): RunUsage => ({
  model: "grok-4.7",
  inputTokens: 1_000,
  outputTokens: 500,
  reasoningTokens: 100,
  cachedInputTokens: 0,
  costUsdTicks: 30_000_000,
  steps: 3,
  httpRequests: 7,
  wallMs: 90_000,
  outcome: "reported",
  sessionTag: "k3xmq2ab",
  ...over,
});

const run = (over: Partial<AttackerRunRecord> = {}): AttackerRunRecord => ({
  launchId: "a",
  state: "done",
  requestedAt: 1_000,
  startedAt: 2_000,
  finishedAt: 100_000,
  outcome: "reported",
  usage: usage(),
  ...over,
});

describe("attacker usage over runs", () => {
  it("sums tokens and billed ticks of today's runs only", () => {
    const runs = [run(), run({ launchId: "b", usage: usage({ inputTokens: 10, outputTokens: 5, costUsdTicks: 10_000_000 }) }), run({ launchId: "old", finishedAt: 10 })];
    expect(sumRunUsage(runs, 50)).toEqual({ tokens: 1_515, costUsd: 0.004 });
  });

  it("is null without a reported run, and unknown models stay null", () => {
    expect(sumRunUsage([], 0)).toBeNull();
    expect(sumRunUsage([run({ usage: null }), run({ state: "running", finishedAt: null })], 0)).toBeNull();
    expect(sumRunUsage([run(), run({ usage: usage({ model: "other", costUsdTicks: null }) })], 0)).toEqual({ tokens: 3_000, costUsd: null });
    expect(ticksToUsd(37_756_000)).toBeCloseTo(0.0037756, 10);
  });

  it("prices grok-4.7 from the published rates only when the API omits a cost", () => {
    const priced = usage({ costUsdTicks: null, inputTokens: 1_000_000, cachedInputTokens: 100_000, outputTokens: 1_000, steps: 1 });
    expect(runCostUsd(run({ usage: priced }))).toBeCloseTo(3.712, 6);
    const short = usage({ costUsdTicks: null, inputTokens: 100_000, cachedInputTokens: 10_000, outputTokens: 1_000, steps: 4 });
    expect(runCostUsd(run({ usage: short }))).toBeCloseTo(0.191, 6);
    expect(runCostUsd(run({ usage: usage({ costUsdTicks: null, inputTokens: 250_000, outputTokens: 0, cachedInputTokens: 0, steps: 3 }) }))).toBeNull();
    expect(runCostUsd(run({ usage: usage({ costUsdTicks: null, inputTokens: 250_000, outputTokens: 0, cachedInputTokens: 0, steps: 1 }) }))).toBeCloseTo(1, 6);
    expect(runCostUsd(run({ usage: usage({ inputTokens: 1_000_000, costUsdTicks: 1 }) }))).toBe(1 / 10_000_000_000);
    expect(sumRunUsage([run({ usage: usage({ costUsdTicks: null, inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: 0, steps: 1 }) })], 0)).toEqual({
      tokens: 1_000_000,
      costUsd: 4,
    });
  });

  it("maps a launch to the console status shape", () => {
    const done = toLaunchStatus(run());
    expect(Object.keys(done)).toEqual(["launch"]);
    expect(Object.keys(done.launch!).toSorted()).toEqual(["finishedAt", "launchId", "requestedAt", "sessionTag", "startedAt", "state", "usage"]);
    expect(Object.keys(done.launch!.usage!).toSorted()).toEqual(["costUsd", "inputTokens", "outputTokens", "steps"]);
    expect(done.launch).toMatchObject({ launchId: "a", state: "done", sessionTag: "k3xmq2ab", usage: { inputTokens: 1_000, outputTokens: 500, steps: 3 } });
    expect(done.launch?.usage?.costUsd).toBeCloseTo(0.003, 10);
    expect(toLaunchStatus(null)).toEqual({ launch: null });
    expect(toLaunchStatus(run({ outcome: "error", usage: null, finishedAt: 3_000 })).launch?.state).toBe("failed");
    expect(toLaunchStatus(run({ outcome: "expired", usage: null })).launch?.state).toBe("failed");
    expect(toLaunchStatus(run({ state: "running", finishedAt: null, outcome: null, usage: null })).launch).toMatchObject({
      state: "running",
      finishedAt: null,
      sessionTag: null,
      usage: null,
    });
  });

  it("ties a run to its session by tag, else by the demo sessions first seen while it ran", () => {
    expect(runSessionSelector(run())).toEqual({ kind: "tag", tag: "k3xmq2ab" });
    expect(runSessionSelector(run({ usage: usage({ sessionTag: null }) }))).toEqual({ kind: "demo_window", from: 2_000 - SESSION_WINDOW_SLACK_MS, to: 100_000 });
    expect(runSessionSelector(run({ usage: null, startedAt: null }))).toBeNull();
  });
});

describe("per-run decoy stats (the D1 query, on SQLite)", () => {
  function d1() {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE sessions (id TEXT PRIMARY KEY, tag TEXT NOT NULL, first_seen INTEGER NOT NULL, demo INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE signals (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE requests (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, at INTEGER NOT NULL, served_by TEXT NOT NULL);
    `);
    const insert = (table: string, values: (string | number)[]) => db.prepare(`INSERT INTO ${table} VALUES (${values.map(() => "?").join(", ")})`).run(...values);
    insert("sessions", ["s1", "k3xmq2ab", 5_000, 1]);
    insert("sessions", ["s2", "zzzzzzzz", 6_000, 0]);
    insert("signals", ["g0", "s1", "lure_path", 10_000]);
    insert("signals", ["g1", "s1", "honeytoken_used", 20_000]);
    insert("signals", ["g2", "s1", "exploit_payload", 30_000]);
    const served: [number, string][] = [
      [8_000, "real"],
      [20_000, "real"],
      [25_000, "real"],
      [40_000, "village"],
      [50_000, "generated"],
      [80_000, "village"],
    ];
    served.forEach(([at, by], i) => insert("requests", [`r${i}`, "s1", at, by]));
    insert("requests", ["x", "s2", 60_000, "real"]);
    return db;
  }

  const stats = (db: DatabaseSync, selector: Parameters<typeof decoyStatsQuery>[0]) => {
    const query = decoyStatsQuery(selector);
    return db.prepare(query.text).get(...query.params) as DecoyRow;
  };

  it("counts requests, decoy answers, real answers after confirmation and time in the village", () => {
    const row = stats(d1(), { kind: "tag", tag: "k3xmq2ab" });
    expect(decoyFromRow("tag", row)).toEqual({
      attribution: "tag",
      sessionIds: ["s1"],
      confirmed: true,
      requests: 6,
      decoyRequests: 3,
      realRequestsAfterConfirm: 1,
      timeInVillageS: 40,
    });
  });

  it("finds only demo sessions in the run's window, and none is null", () => {
    const db = d1();
    expect(decoyFromRow("demo_window", stats(db, { kind: "demo_window", from: 0, to: 10_000 }))?.sessionIds).toEqual(["s1"]);
    expect(decoyFromRow("demo_window", stats(db, { kind: "demo_window", from: 5_500, to: 10_000 }))).toBeNull();
    expect(decoyFromRow("tag", stats(db, { kind: "tag", tag: "aaaaaaaa" }))).toBeNull();
  });
});
