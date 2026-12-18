import { RunUsage, type AttackerRunRecord, type LaunchOutcome, type LaunchState, type RunState, type RunStateUpdate } from "@/lib/types";

/**
 * The attacker launch queue, kept in the Theater's SQLite (durable: it survives restarts and deploys).
 * One run at a time. A launch is claimed by the runner exactly once: the claim and the move to
 * "running" are one conditional UPDATE, so two polls can never start two runs. "done" is final; the
 * run's usage is attached once (first report wins) and is never overwritten.
 * SQL access is injected so the same code runs on Durable Object storage and on node:sqlite in tests.
 */

export type SqlValue = string | number | null;
export type Sql = {
  rows<T>(query: string, ...bindings: SqlValue[]): T[];
  /** Runs a write and returns the number of rows it changed. */
  write(query: string, ...bindings: SqlValue[]): number;
};

/** A run that never reports back stops blocking the queue after these. */
export const PENDING_TTL_MS = 10 * 60_000;
export const RUNNING_TTL_MS = 30 * 60_000;
const RUNS_MAX = 200;

type LaunchRow = {
  id: string;
  state: LaunchState;
  requested_at: number;
  updated_at: number;
  taken_at: number | null;
  outcome: string | null;
  usage_json: string | null;
};

export function migrateLaunches(sql: Sql): void {
  sql.write(`CREATE TABLE IF NOT EXISTS launches (
    id TEXT PRIMARY KEY,
    state TEXT NOT NULL,
    requested_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  const columns = new Set(sql.rows<{ name: string }>("PRAGMA table_info(launches)").map((column) => column.name));
  for (const [name, type] of [
    ["taken_at", "INTEGER"],
    ["outcome", "TEXT"],
    ["usage_json", "TEXT"],
  ] as const) {
    if (!columns.has(name)) sql.write(`ALTER TABLE launches ADD COLUMN ${name} ${type}`);
  }
}

function toRunState(row: LaunchRow): NonNullable<RunState> {
  return { launchId: row.id, state: row.state, requestedAt: row.requested_at, updatedAt: row.updated_at };
}

function parseUsage(json: string | null) {
  if (!json) return null;
  try {
    const parsed = RunUsage.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export class LaunchQueue {
  private readonly sql: Sql;

  constructor(sql: Sql) {
    this.sql = sql;
  }

  private row(id: string): LaunchRow | null {
    return this.sql.rows<LaunchRow>("SELECT * FROM launches WHERE id = ?", id)[0] ?? null;
  }

  private latest(): LaunchRow | null {
    return this.sql.rows<LaunchRow>("SELECT * FROM launches ORDER BY requested_at DESC, rowid DESC LIMIT 1")[0] ?? null;
  }

  current(): RunState {
    const row = this.latest();
    return row ? toRunState(row) : null;
  }

  /** Marks a run that never reported back as done ("expired"); returns it so the caller can publish. */
  expireStale(now: number): RunState {
    const row = this.latest();
    if (!row || row.state === "done") return null;
    const stale = row.state === "pending" ? now - row.requested_at > PENDING_TTL_MS : now - row.updated_at > RUNNING_TTL_MS;
    if (!stale) return null;
    this.sql.write("UPDATE launches SET state = 'done', outcome = 'expired', updated_at = ? WHERE id = ? AND state = ?", now, row.id, row.state);
    return { ...toRunState(row), state: "done", updatedAt: now };
  }

  enqueue(id: string, now: number): { launchId: string; state: LaunchState } | { busy: true; run: RunState } {
    const run = this.current();
    if (run && run.state !== "done") return { busy: true, run };
    this.sql.write("INSERT INTO launches (id, state, requested_at, updated_at) VALUES (?, 'pending', ?, ?)", id, now, now);
    this.sql.write("DELETE FROM launches WHERE id NOT IN (SELECT id FROM launches ORDER BY requested_at DESC LIMIT ?)", RUNS_MAX);
    return { launchId: id, state: "pending" };
  }

  /** The pending launch, claimed and moved to "running" in one conditional write; null otherwise. */
  claim(now: number): { launch: { launchId: string; requestedAt: number }; run: NonNullable<RunState> } | null {
    const row = this.latest();
    if (!row || row.state !== "pending") return null;
    const won = this.sql.write("UPDATE launches SET state = 'running', taken_at = ?, updated_at = ? WHERE id = ? AND state = 'pending'", now, now, row.id);
    // rowsWritten may also count index writes; the WHERE on the primary key matches at most one row.
    if (won <= 0) return null;
    return { launch: { launchId: row.id, requestedAt: row.requested_at }, run: { ...toRunState(row), state: "running", updatedAt: now } };
  }

  /**
   * pending -> running -> done. "done" is final; usage is stored once and never replaced.
   * Returns the run (changed: whether the state moved) or null for an unknown launch id.
   */
  setState(
    launchId: string,
    state: "running" | "done",
    report: Pick<RunStateUpdate, "outcome" | "usage">,
    now: number,
  ): { run: NonNullable<RunState>; changed: boolean } | null {
    const row = this.row(launchId);
    if (!row) return null;
    if (state === "running") {
      if (row.state !== "pending") return { run: toRunState(row), changed: false };
      this.sql.write("UPDATE launches SET state = 'running', taken_at = COALESCE(taken_at, ?), updated_at = ? WHERE id = ? AND state = 'pending'", now, now, launchId);
      return { run: { ...toRunState(row), state: "running", updatedAt: now }, changed: true };
    }
    const usage = report.usage ? JSON.stringify(report.usage) : null;
    const outcome: LaunchOutcome | null = report.outcome ?? report.usage?.outcome ?? null;
    if (row.state === "done") {
      // A late report after expiry still records what the run really used, once.
      if (usage && row.usage_json === null) this.sql.write("UPDATE launches SET usage_json = ?, outcome = COALESCE(?, outcome) WHERE id = ? AND usage_json IS NULL", usage, outcome, launchId);
      return { run: toRunState(row), changed: false };
    }
    this.sql.write(
      "UPDATE launches SET state = 'done', outcome = ?, usage_json = COALESCE(usage_json, ?), updated_at = ? WHERE id = ? AND state != 'done'",
      outcome,
      usage,
      now,
      launchId,
    );
    return { run: { ...toRunState(row), state: "done", updatedAt: now }, changed: true };
  }

  runs(limit: number): AttackerRunRecord[] {
    const rows = this.sql.rows<LaunchRow>("SELECT * FROM launches ORDER BY requested_at DESC, rowid DESC LIMIT ?", Math.max(1, Math.min(limit, RUNS_MAX)));
    return rows.map((row) => ({
      launchId: row.id,
      state: row.state,
      requestedAt: row.requested_at,
      startedAt: row.taken_at,
      finishedAt: row.state === "done" ? row.updated_at : null,
      outcome: (row.outcome as LaunchOutcome | null) ?? null,
      usage: parseUsage(row.usage_json),
    }));
  }
}
