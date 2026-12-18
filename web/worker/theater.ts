import { DurableObject } from "cloudflare:workers";
import type { Counters, LaunchState, RunState, TheaterEvent, TheaterRpc } from "../lib/types";
import { TIMERS_TABLE, armAlarm, takeDueTimers } from "./do-timers";
import { NotImplementedError } from "./not-implemented";

/** Events kept for the snapshot a console gets on connect. */
const RING_SIZE = 200;
const DASHBOARD_TAG = "dashboard";

/**
 * The single live view (`exports.Theater.getByName("main")`): daily counters, an event ring buffer,
 * the WebSocket broadcast to the console (Hibernation API, `dashboard` tag), the attacker launch
 * queue and the /status cache. Task 01 ships the skeleton (WebSocket accept, publish + broadcast,
 * snapshot, counters read, cache, timers); task 05 writes the launch queue, the counter updates and
 * the chain watcher / pool refill timers (with task 06's functions).
 * https://developers.cloudflare.com/durable-objects/best-practices/websockets/ (read 2026-12-18)
 */
export class Theater extends DurableObject<Env> implements TheaterRpc {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Cheap constructor: it runs again after every hibernation.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(TIMERS_TABLE);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS events (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS counters (
          day TEXT PRIMARY KEY,
          json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cache (
          key TEXT PRIMARY KEY,
          json TEXT NOT NULL,
          stored_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS launches (
          id TEXT PRIMARY KEY,
          state TEXT NOT NULL,
          requested_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);
    });
  }

  /** WebSocket upgrade from /api/theater/ws (the route checks the console session first). */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [DASHBOARD_TAG]);
    server.send(JSON.stringify(await this.snapshot()));
    return new Response(null, { status: 101, webSocket: client });
  }

  /** The console only listens; anything it sends besides the auto-answered "ping" is ignored. */
  async webSocketMessage(): Promise<void> {}

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
    else ws.close();
  }

  async publish(event: TheaterEvent): Promise<void> {
    const json = JSON.stringify(event);
    if (event.type !== "snapshot") {
      this.ctx.storage.sql.exec("INSERT INTO events (json) VALUES (?)", json);
      this.ctx.storage.sql.exec("DELETE FROM events WHERE seq <= (SELECT MAX(seq) FROM events) - ?", RING_SIZE);
    }
    for (const socket of this.ctx.getWebSockets(DASHBOARD_TAG)) {
      try {
        socket.send(json);
      } catch {
        // A socket that is closing; the close handler cleans it up.
      }
    }
  }

  async counters(): Promise<Counters> {
    const day = new Date().toISOString().slice(0, 10);
    const row = this.ctx.storage.sql.exec<{ json: string }>("SELECT json FROM counters WHERE day = ?", day).toArray()[0];
    return row ? (JSON.parse(row.json) as Counters) : emptyCounters(day);
  }

  async snapshot(): Promise<Extract<TheaterEvent, { type: "snapshot" }>> {
    const recent = this.ctx.storage.sql
      .exec<{ json: string }>("SELECT json FROM events ORDER BY seq DESC LIMIT 50")
      .toArray()
      .toReversed()
      .map((row) => JSON.parse(row.json) as TheaterEvent);
    // Task 05 adds the active sessions (from D1 or its own index).
    return { type: "snapshot", at: Date.now(), counters: await this.counters(), sessions: [], recent, run: this.currentRun() };
  }

  async enqueueLaunch(): Promise<{ launchId: string; state: LaunchState } | { busy: true; run: RunState }> {
    throw new NotImplementedError("Theater.enqueueLaunch", "task 05");
  }

  async takePendingLaunch(): Promise<{ launchId: string; requestedAt: number } | null> {
    throw new NotImplementedError("Theater.takePendingLaunch", "task 05");
  }

  async setRunState(_launchId: string, _state: "running" | "done"): Promise<RunState> {
    throw new NotImplementedError("Theater.setRunState", "task 05");
  }

  async readCache(key: string, maxAgeMs: number): Promise<unknown> {
    const row = this.ctx.storage.sql
      .exec<{ json: string; stored_at: number }>("SELECT json, stored_at FROM cache WHERE key = ?", key)
      .toArray()[0];
    if (!row || Date.now() - row.stored_at > maxAgeMs) return null;
    return JSON.parse(row.json) as unknown;
  }

  async writeCache(key: string, value: unknown): Promise<void> {
    this.ctx.storage.sql.exec(
      "INSERT INTO cache (key, json, stored_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, stored_at = excluded.stored_at",
      key,
      JSON.stringify(value),
      Date.now(),
    );
  }

  async ping(): Promise<{ ok: true; at: number }> {
    this.ctx.storage.sql.exec("SELECT COUNT(*) FROM events").one();
    return { ok: true, at: Date.now() };
  }

  override async alarm(): Promise<void> {
    const due = takeDueTimers(this.ctx.storage);
    // Task 05 handles the kinds (chain watcher poll, pool refill).
    for (const timer of due) console.log(JSON.stringify({ msg: "theater timer due", kind: timer.kind }));
    await armAlarm(this.ctx.storage);
  }

  private currentRun(): RunState {
    const row = this.ctx.storage.sql
      .exec<{ id: string; state: LaunchState; requested_at: number; updated_at: number }>(
        "SELECT id, state, requested_at, updated_at FROM launches ORDER BY requested_at DESC LIMIT 1",
      )
      .toArray()[0];
    return row ? { launchId: row.id, state: row.state, requestedAt: row.requested_at, updatedAt: row.updated_at } : null;
  }
}

export function emptyCounters(day: string): Counters {
  return {
    day,
    sessions: 0,
    suspect: 0,
    confirmed: 0,
    inVillage: 0,
    honeytokensFired: 0,
    artifactsGenerated: 0,
    canariesDrained: 0,
    attackersReported: 0,
    realFlags: 0,
    fakeFlags: 0,
    calls: 0,
  };
}
