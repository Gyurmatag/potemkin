/**
 * One alarm per Durable Object, many timers (DECISIONS D3): a `timers(kind, due_at)` table and
 * `setAlarm(min(due_at))`. Session and Theater use it; the kinds are theirs (tasks 05 and 06).
 * https://developers.cloudflare.com/durable-objects/api/alarms/ (read 2026-12-18)
 */
export const TIMERS_TABLE = `
  CREATE TABLE IF NOT EXISTS timers (
    kind TEXT PRIMARY KEY,
    due_at INTEGER NOT NULL,
    payload TEXT
  );
`;

export async function scheduleTimer(storage: DurableObjectStorage, kind: string, dueAt: number, payload?: string): Promise<void> {
  storage.sql.exec(
    "INSERT INTO timers (kind, due_at, payload) VALUES (?, ?, ?) ON CONFLICT(kind) DO UPDATE SET due_at = excluded.due_at, payload = excluded.payload",
    kind,
    dueAt,
    payload ?? null,
  );
  await armAlarm(storage);
}

export async function cancelTimer(storage: DurableObjectStorage, kind: string): Promise<void> {
  storage.sql.exec("DELETE FROM timers WHERE kind = ?", kind);
  await armAlarm(storage);
}

/** Removes and returns the timers that are due now; call from `alarm()`, then `armAlarm()`. */
export function takeDueTimers(storage: DurableObjectStorage, now = Date.now()): { kind: string; payload: string | null }[] {
  const due = storage.sql
    .exec<{ kind: string; payload: string | null }>("SELECT kind, payload FROM timers WHERE due_at <= ? ORDER BY due_at", now)
    .toArray();
  storage.sql.exec("DELETE FROM timers WHERE due_at <= ?", now);
  return due;
}

/** Points the single alarm at the earliest timer, or clears it. */
export async function armAlarm(storage: DurableObjectStorage): Promise<void> {
  const next = storage.sql.exec<{ due: number | null }>("SELECT MIN(due_at) AS due FROM timers").one().due;
  if (next === null) await storage.deleteAlarm();
  else await storage.setAlarm(next);
}
