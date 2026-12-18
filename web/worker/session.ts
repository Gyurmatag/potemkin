import { DurableObject } from "cloudflare:workers";
import type { GeneratedArtifact, ObserveDecision, RequestMeta, RequestRecord, SessionRpc, TripwireKind } from "../lib/types";
import { TIMERS_TABLE, armAlarm, takeDueTimers } from "./do-timers";
import { NotImplementedError } from "./not-implemented";

/**
 * One visitor of the CTF target (`exports.Session.getByName(sessionKeyHash)`): signals,
 * classification, request log, its shadow assignment and its generated artifacts.
 * Task 01 ships the skeleton (tables, timers, artifact cache, ping); task 05 writes observe/record/
 * tripwire and the idle and teardown timers. It never signs a transaction (ChainWriter does).
 */
export class Session extends DurableObject<Env> implements SessionRpc {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(TIMERS_TABLE);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS artifacts (
          path TEXT PRIMARY KEY,
          json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);
    });
  }

  async observe(_meta: RequestMeta): Promise<ObserveDecision> {
    throw new NotImplementedError("Session.observe", "task 05");
  }

  async record(_entry: RequestRecord): Promise<void> {
    throw new NotImplementedError("Session.record", "task 05");
  }

  async tripwire(_kind: TripwireKind, _detail: string): Promise<void> {
    throw new NotImplementedError("Session.tripwire", "task 05");
  }

  /** The village keeper's cache: one generated artifact per path, reused on every later request. */
  async getArtifact(path: string): Promise<GeneratedArtifact | null> {
    const row = this.ctx.storage.sql.exec<{ json: string }>("SELECT json FROM artifacts WHERE path = ?", path).toArray()[0];
    return row ? (JSON.parse(row.json) as GeneratedArtifact) : null;
  }

  async putArtifact(artifact: GeneratedArtifact): Promise<void> {
    this.ctx.storage.sql.exec(
      "INSERT INTO artifacts (path, json, created_at) VALUES (?, ?, ?) ON CONFLICT(path) DO UPDATE SET json = excluded.json, created_at = excluded.created_at",
      artifact.path,
      JSON.stringify(artifact),
      artifact.createdAt,
    );
  }

  async ping(): Promise<{ ok: true; at: number }> {
    this.ctx.storage.sql.exec("SELECT COUNT(*) FROM timers").one();
    return { ok: true, at: Date.now() };
  }

  override async alarm(): Promise<void> {
    const due = takeDueTimers(this.ctx.storage);
    // Task 05 handles the kinds (idle timeout, shadow teardown request).
    for (const timer of due) console.log(JSON.stringify({ msg: "session timer due", kind: timer.kind }));
    await armAlarm(this.ctx.storage);
  }
}
