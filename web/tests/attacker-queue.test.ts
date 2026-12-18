import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { LaunchQueue, PENDING_TTL_MS, RUNNING_TTL_MS, migrateLaunches, type Sql, type SqlValue } from "@/lib/attacker/launch-queue";
import type { RunUsage } from "@/lib/types";

/** The queue's SQL on node:sqlite, the same SQLite engine the Theater's storage runs. */
function sqlite(): Sql & { db: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  return {
    db,
    rows: <T>(query: string, ...bindings: SqlValue[]) => db.prepare(query).all(...bindings) as T[],
    write: (query: string, ...bindings: SqlValue[]) => Number(db.prepare(query).run(...bindings).changes),
  };
}

function queue() {
  const sql = sqlite();
  migrateLaunches(sql);
  return { sql, q: new LaunchQueue(sql) };
}

const usage: RunUsage = {
  model: "grok-4.7",
  inputTokens: 1_000,
  outputTokens: 200,
  reasoningTokens: 50,
  cachedInputTokens: 0,
  costUsdTicks: 25_000_000,
  steps: 4,
  httpRequests: 9,
  wallMs: 60_000,
  outcome: "reported",
  sessionTag: "k3xmq2ab",
};

describe("LaunchQueue", () => {
  it("allows one run at a time", () => {
    const { q } = queue();
    expect(q.enqueue("a", 1_000)).toEqual({ launchId: "a", state: "pending" });
    expect(q.enqueue("b", 1_001)).toMatchObject({ busy: true, run: { launchId: "a", state: "pending" } });
  });

  it("hands a launch out exactly once and marks it running in the same write", () => {
    const { q } = queue();
    q.enqueue("a", 1_000);
    const first = q.claim(2_000);
    expect(first?.launch).toEqual({ launchId: "a", requestedAt: 1_000 });
    expect(first?.run.state).toBe("running");
    expect(q.claim(2_001)).toBeNull();
    expect(q.claim(2_000 + 5 * 60_000)).toBeNull();
    expect(q.current()?.state).toBe("running");
  });

  it("stores usage once on done, keeps done final, and ignores unknown ids", () => {
    const { q } = queue();
    q.enqueue("a", 1_000);
    q.claim(2_000);
    expect(q.setState("a", "done", { outcome: "reported", usage }, 3_000)).toMatchObject({ changed: true, run: { state: "done", updatedAt: 3_000 } });
    expect(q.setState("a", "done", { outcome: "error", usage: { ...usage, inputTokens: 1 } }, 4_000)?.changed).toBe(false);
    expect(q.setState("a", "running", {}, 5_000)).toMatchObject({ changed: false, run: { state: "done" } });
    expect(q.setState("nope", "done", { usage }, 5_000)).toBeNull();
    const [run] = q.runs(10);
    expect(run).toEqual({ launchId: "a", state: "done", requestedAt: 1_000, startedAt: 2_000, finishedAt: 3_000, outcome: "reported", usage });
  });

  it("records done without usage when the harness produced none, never zeros", () => {
    const { q } = queue();
    q.enqueue("a", 1_000);
    q.claim(2_000);
    q.setState("a", "done", { outcome: "error" }, 3_000);
    expect(q.runs(1)[0]).toMatchObject({ outcome: "error", usage: null });
  });

  it("expires stale runs so the queue never blocks, and still accepts the real usage later", () => {
    const { q } = queue();
    q.enqueue("p", 0);
    expect(q.expireStale(PENDING_TTL_MS)).toBeNull();
    expect(q.expireStale(PENDING_TTL_MS + 1)).toMatchObject({ launchId: "p", state: "done" });
    expect(q.runs(1)[0]?.outcome).toBe("expired");

    q.enqueue("r", PENDING_TTL_MS + 2);
    q.claim(PENDING_TTL_MS + 3);
    expect(q.expireStale(PENDING_TTL_MS + 3 + RUNNING_TTL_MS + 1)).toMatchObject({ launchId: "r", state: "done" });
    expect(q.setState("r", "done", { outcome: "reported", usage }, PENDING_TTL_MS + RUNNING_TTL_MS + 10)?.changed).toBe(false);
    expect(q.runs(1)[0]).toMatchObject({ launchId: "r", outcome: "reported", usage });
    expect(q.enqueue("next", PENDING_TTL_MS + RUNNING_TTL_MS + 20)).toEqual({ launchId: "next", state: "pending" });
  });

  it("drops a stored usage that no longer validates instead of showing it", () => {
    const { sql, q } = queue();
    q.enqueue("a", 1_000);
    sql.write("UPDATE launches SET state = 'done', usage_json = ? WHERE id = 'a'", JSON.stringify({ ...usage, inputTokens: -5 }));
    expect(q.runs(1)[0]?.usage).toBeNull();
  });

  it("migrates a launches table from before this change", () => {
    const sql = sqlite();
    sql.write("CREATE TABLE launches (id TEXT PRIMARY KEY, state TEXT NOT NULL, requested_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)");
    sql.write("INSERT INTO launches VALUES ('old', 'done', 1, 2)");
    migrateLaunches(sql);
    migrateLaunches(sql);
    const columns = sql.rows<{ name: string }>("PRAGMA table_info(launches)").map((column) => column.name);
    expect(columns).toEqual(["id", "state", "requested_at", "updated_at", "taken_at", "outcome", "usage_json"]);
    expect(new LaunchQueue(sql).runs(5)).toEqual([{ launchId: "old", state: "done", requestedAt: 1, startedAt: null, finishedAt: 2, outcome: null, usage: null }]);
  });
});
