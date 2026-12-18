import { DurableObject } from "cloudflare:workers";
import type { Address, Hash } from "viem";
import * as chain from "../lib/chain";
import type { Counters, LaunchState, RunState, RunStateUpdate, SessionSummary, TheaterEvent, TheaterRpc } from "../lib/types";
import { ATTACKER_USAGE_CACHE_KEY } from "../lib/attacker/usage-cache";
import * as village from "../lib/village";
import { TIMERS_TABLE, armAlarm, scheduleTimer, takeDueTimers } from "./do-timers";
import { randomId, sha256HexOf } from "./edge/crypto";

/** Events kept for the snapshot a console gets on connect. */
const RING_SIZE = 200;
const DASHBOARD_TAG = "dashboard";

/** Parameters (hackathon values, not a weaker design). */
const ACTIVE_WINDOW_MS = 60 * 60_000;
const SNAPSHOT_SESSIONS = 50;
/** A canary is watched this long after it was planted. */
const CANARY_WATCH_MS = 6 * 60 * 60_000;
const CHAIN_BACKOFF_MAX_MS = 5 * 60_000;
const REPORT_ATTEMPTS_MAX = 5;
const POOL_REFILL_EVERY_MS = 5 * 60_000;
const POOL_BACKOFF_MIN_MS = 60_000;
const POOL_BACKOFF_MAX_MS = 30 * 60_000;
/** Pool refills stop when nothing happened on the target for this long. */
const POOL_ACTIVITY_WINDOW_MS = 60 * 60_000;
/** One attacker run at a time; a run that never reports back stops blocking after these. */
const PENDING_TTL_MS = 10 * 60_000;
const RUNNING_TTL_MS = 30 * 60_000;
/** takePendingLaunch hands a launch out once per lease, so two polls never start two runs. */
const TAKE_LEASE_MS = 60_000;
const LEDGER_LABEL = "ctf-participant";

type LaunchRow = { id: string; state: LaunchState; requested_at: number; updated_at: number; taken_at: number | null };

function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 200);
  return String(error).slice(0, 200);
}

function log(msg: string, fields: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ msg, ...fields }));
}

function utcDay(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/**
 * The single live view (`exports.Theater.getByName("main")`): daily counters, an event ring buffer,
 * the WebSocket broadcast to the console (Hibernation API, `dashboard` tag), the active sessions, the
 * attacker launch queue, the /status cache, and two timers (one alarm, many timers):
 * - `chain_poll`: every CHAIN_POLL_MS while a canary is watched, `pollCanaries`; on a drain a `canary`
 *   event, `reportAttacker`, then `simulateClaim` (the ReportedAttacker revert, no transaction).
 * - `pool_refill`: `village.refillPool()` while the target is in use.
 * Task 06's functions may throw (NotImplementedError until they land): caught, logged, backed off.
 * https://developers.cloudflare.com/durable-objects/best-practices/websockets/ (read 2026-12-18)
 * https://developers.cloudflare.com/durable-objects/api/alarms/ (read 2026-12-18)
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
        CREATE TABLE IF NOT EXISTS active_sessions (
          id TEXT PRIMARY KEY,
          json TEXT NOT NULL,
          last_seen INTEGER NOT NULL,
          counted_day TEXT
        );
        CREATE INDEX IF NOT EXISTS active_sessions_last_seen_idx ON active_sessions (last_seen);
        CREATE TABLE IF NOT EXISTS canaries (
          address TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          planted_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS drains (
          tx_hash TEXT PRIMARY KEY,
          address TEXT NOT NULL,
          session_id TEXT,
          attacker TEXT NOT NULL,
          block_number TEXT,
          reported INTEGER NOT NULL DEFAULT 0,
          attempts INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS kv (
          k TEXT PRIMARY KEY,
          v TEXT NOT NULL
        );
      `);
      const columns = this.ctx.storage.sql.exec<{ name: string }>("PRAGMA table_info(launches)").toArray();
      if (!columns.some((column) => column.name === "taken_at")) {
        this.ctx.storage.sql.exec("ALTER TABLE launches ADD COLUMN taken_at INTEGER");
      }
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
    if (event.type !== "snapshot" && event.type !== "counters") {
      this.ctx.storage.sql.exec("INSERT INTO events (json) VALUES (?)", json);
      this.ctx.storage.sql.exec("DELETE FROM events WHERE seq <= (SELECT MAX(seq) FROM events) - ?", RING_SIZE);
    }
    this.broadcast(json);
    try {
      const counters = await this.apply(event);
      if (counters) this.broadcast(JSON.stringify({ type: "counters", at: Date.now(), counters } satisfies TheaterEvent));
    } catch (error) {
      log("theater apply failed", { type: event.type, error: describe(error) });
    }
  }

  async counters(): Promise<Counters> {
    return this.countersFor(utcDay(Date.now()));
  }

  async snapshot(): Promise<Extract<TheaterEvent, { type: "snapshot" }>> {
    const recent = this.ctx.storage.sql
      .exec<{ json: string }>("SELECT json FROM events ORDER BY seq DESC LIMIT 50")
      .toArray()
      .toReversed()
      .map((row) => JSON.parse(row.json) as TheaterEvent);
    const sessions = this.ctx.storage.sql
      .exec<{ json: string }>(
        "SELECT json FROM active_sessions WHERE last_seen >= ? ORDER BY last_seen DESC LIMIT ?",
        Date.now() - ACTIVE_WINDOW_MS,
        SNAPSHOT_SESSIONS,
      )
      .toArray()
      .map((row) => JSON.parse(row.json) as SessionSummary);
    return { type: "snapshot", at: Date.now(), counters: await this.counters(), sessions, recent, run: this.currentRun() };
  }

  // -------------------------------------------------------------------------------------------
  // Attacker launch queue: one run at a time (task 08's routes call these)
  // -------------------------------------------------------------------------------------------

  async enqueueLaunch(): Promise<{ launchId: string; state: LaunchState } | { busy: true; run: RunState }> {
    const now = Date.now();
    this.expireStaleRun(now);
    const run = this.currentRun();
    if (run && run.state !== "done") return { busy: true, run };
    const launchId = randomId(12);
    this.ctx.storage.sql.exec(
      "INSERT INTO launches (id, state, requested_at, updated_at, taken_at) VALUES (?, 'pending', ?, ?, NULL)",
      launchId,
      now,
      now,
    );
    await this.publish({ type: "run", at: now, run: this.currentRun() });
    return { launchId, state: "pending" };
  }

  /** The pending launch, handed out once per lease (the runner then reports "running"). */
  async takePendingLaunch(): Promise<{ launchId: string; requestedAt: number } | null> {
    const now = Date.now();
    this.expireStaleRun(now);
    const row = this.latestLaunch();
    if (!row || row.state !== "pending") return null;
    if (row.taken_at !== null && now - row.taken_at < TAKE_LEASE_MS) return null;
    this.ctx.storage.sql.exec("UPDATE launches SET taken_at = ? WHERE id = ?", now, row.id);
    return { launchId: row.id, requestedAt: row.requested_at };
  }

  /** pending -> running -> done; "done" is final. Unknown launch ids return null. */
  async setRunState(
    launchId: string,
    state: "running" | "done",
    usage?: RunStateUpdate["usage"],
  ): Promise<RunState> {
    const row = this.ctx.storage.sql.exec<LaunchRow>("SELECT * FROM launches WHERE id = ?", launchId).toArray()[0];
    if (!row) return null;
    if (row.state !== "done" && row.state !== state) {
      const now = Date.now();
      this.ctx.storage.sql.exec("UPDATE launches SET state = ?, updated_at = ? WHERE id = ?", state, now, launchId);
      const run: RunState = { launchId, state, requestedAt: row.requested_at, updatedAt: now };
      await this.publish({ type: "run", at: now, run });
      if (state === "done" && usage) {
        await this.writeCache(ATTACKER_USAGE_CACHE_KEY, { ...usage, recordedAt: now });
      }
      return run;
    }
    if (state === "done" && usage) {
      await this.writeCache(ATTACKER_USAGE_CACHE_KEY, { ...usage, recordedAt: Date.now() });
    }
    return { launchId, state: row.state, requestedAt: row.requested_at, updatedAt: row.updated_at };
  }

  // -------------------------------------------------------------------------------------------
  // /status cache, ping
  // -------------------------------------------------------------------------------------------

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

  /** Timers never throw out of here: each one reschedules itself with its own backoff. */
  override async alarm(): Promise<void> {
    const due = takeDueTimers(this.ctx.storage);
    for (const timer of due) {
      try {
        if (timer.kind === "chain_poll") await this.pollChain();
        else if (timer.kind === "pool_refill") await this.refillPool();
      } catch (error) {
        log("theater timer failed", { kind: timer.kind, error: describe(error) });
      }
    }
    await armAlarm(this.ctx.storage);
  }

  // -------------------------------------------------------------------------------------------
  // Counters and active sessions, from the published events
  // -------------------------------------------------------------------------------------------

  /** Applies one event to the day's counters (and the session list, canaries, timers). */
  private async apply(event: TheaterEvent): Promise<Counters | null> {
    const now = Date.now();
    const day = utcDay(now);
    const counters = this.countersFor(day);
    let changed = true;
    if (event.type !== "run" && event.type !== "call") this.kvSet("last_event_at", String(now));
    switch (event.type) {
      case "session": {
        const existing = this.ctx.storage.sql
          .exec<{ counted_day: string | null }>("SELECT counted_day FROM active_sessions WHERE id = ?", event.session.id)
          .toArray()[0];
        this.ctx.storage.sql.exec(
          "INSERT INTO active_sessions (id, json, last_seen, counted_day) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, last_seen = excluded.last_seen, counted_day = excluded.counted_day",
          event.session.id,
          JSON.stringify(event.session),
          event.session.lastSeen,
          day,
        );
        this.ctx.storage.sql.exec("DELETE FROM active_sessions WHERE last_seen < ?", now - 24 * 60 * 60_000);
        if (existing?.counted_day === day) changed = false;
        else counters.sessions += 1;
        if (!existing) await this.ensurePoolRefill(now + 2_000);
        break;
      }
      case "request":
        this.ctx.storage.sql.exec("UPDATE active_sessions SET last_seen = MAX(last_seen, ?) WHERE id = ?", event.at, event.sessionId);
        changed = false;
        break;
      case "classified":
        if (event.to === "suspect") counters.suspect += 1;
        else if (event.to === "confirmed") counters.confirmed += 1;
        else changed = false;
        break;
      case "shadow":
        if (event.phase === "assigned") {
          counters.inVillage += 1;
          // The pool just gave one away: top it up now.
          await scheduleTimer(this.ctx.storage, "pool_refill", now + 1_000);
        } else changed = false;
        break;
      case "honeytoken_fired":
        counters.honeytokensFired += 1;
        break;
      case "generated":
        counters.artifactsGenerated += 1;
        break;
      case "canary":
        if (event.phase === "drained") counters.canariesDrained += 1;
        else {
          changed = false;
          if (/^0x[0-9a-fA-F]{40}$/.test(event.address)) {
            this.ctx.storage.sql.exec(
              "INSERT INTO canaries (address, session_id, planted_at) VALUES (?, ?, ?) ON CONFLICT(address) DO UPDATE SET session_id = excluded.session_id, planted_at = excluded.planted_at",
              event.address.toLowerCase(),
              event.sessionId,
              now,
            );
            if (this.timerDue("chain_poll") === null) await scheduleTimer(this.ctx.storage, "chain_poll", now + this.pollMs());
          }
        }
        break;
      case "chain":
        if (event.kind === "attacker_reported") counters.attackersReported += 1;
        else changed = false;
        break;
      case "flag":
        if (event.real) counters.realFlags += 1;
        else counters.fakeFlags += 1;
        break;
      case "call":
        if (event.phase === "started") counters.calls += 1;
        else changed = false;
        break;
      default:
        changed = false;
    }
    if (!changed) return null;
    this.ctx.storage.sql.exec(
      "INSERT INTO counters (day, json) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET json = excluded.json",
      day,
      JSON.stringify(counters),
    );
    return counters;
  }

  private countersFor(day: string): Counters {
    const row = this.ctx.storage.sql.exec<{ json: string }>("SELECT json FROM counters WHERE day = ?", day).toArray()[0];
    return row ? { ...emptyCounters(day), ...(JSON.parse(row.json) as Partial<Counters>), day } : emptyCounters(day);
  }

  private broadcast(json: string): void {
    for (const socket of this.ctx.getWebSockets(DASHBOARD_TAG)) {
      try {
        socket.send(json);
      } catch {
        // A socket that is closing; the close handler cleans it up.
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // Chain watcher (task 06's chain lib; this object never signs, ChainWriter does)
  // -------------------------------------------------------------------------------------------

  private async pollChain(): Promise<void> {
    const now = Date.now();
    const watched = this.ctx.storage.sql
      .exec<{ address: string; session_id: string }>("SELECT address, session_id FROM canaries WHERE planted_at >= ?", now - CANARY_WATCH_MS)
      .toArray();
    let failed = false;

    if (watched.length > 0) {
      try {
        const fromBlock = BigInt(this.kvGet("chain_from_block") ?? "0");
        const { drains, toBlock } = await chain.pollCanaries(
          watched.map((row) => row.address as Address),
          fromBlock,
        );
        this.kvSet("chain_from_block", (toBlock + BigInt(1)).toString());
        for (const drain of drains) {
          const owner = watched.find((row) => row.address === drain.canary.toLowerCase());
          const inserted = this.ctx.storage.sql.exec(
            "INSERT OR IGNORE INTO drains (tx_hash, address, session_id, attacker, block_number) VALUES (?, ?, ?, ?, ?)",
            drain.txHash,
            drain.canary.toLowerCase(),
            owner?.session_id ?? null,
            drain.attacker.toLowerCase(),
            drain.blockNumber,
          ).rowsWritten;
          if (inserted === 0) continue;
          await this.publish({
            type: "canary",
            at: Date.now(),
            sessionId: owner?.session_id ?? "",
            phase: "drained",
            address: drain.canary,
            txHash: drain.txHash,
            attacker: drain.attacker,
          });
          await this.d1([
            this.env.DB.prepare(
              "UPDATE canaries SET drained_tx = COALESCE(drained_tx, ?), attacker_address = COALESCE(attacker_address, ?) WHERE lower(address) = ?",
            ).bind(drain.txHash, drain.attacker, drain.canary.toLowerCase()),
            this.chainEventRow("canary_drained", drain.txHash, { ...drain, sessionId: owner?.session_id ?? null }),
          ]);
        }
      } catch (error) {
        failed = true;
        log("chain poll failed", { error: describe(error) });
      }
    }

    // Report every drained-but-unreported attacker once, then show the bounty revert (no transaction).
    const unreported = this.ctx.storage.sql
      .exec<{ tx_hash: string; address: string; session_id: string | null; attacker: string; block_number: string | null }>(
        "SELECT tx_hash, address, session_id, attacker, block_number FROM drains WHERE reported = 0 AND attempts < ?",
        REPORT_ATTEMPTS_MAX,
      )
      .toArray();
    for (const drain of unreported) {
      const already = this.ctx.storage.sql
        .exec<{ n: number }>("SELECT COUNT(*) AS n FROM drains WHERE attacker = ? AND reported = 1", drain.attacker)
        .one().n;
      if (already > 0) {
        this.ctx.storage.sql.exec("UPDATE drains SET reported = 1 WHERE tx_hash = ?", drain.tx_hash);
        continue;
      }
      try {
        const evidence = JSON.stringify({
          canary: drain.address,
          attacker: drain.attacker,
          drainTx: drain.tx_hash,
          block: drain.block_number,
          session: drain.session_id,
        });
        const evidenceHash = `0x${await sha256HexOf(evidence)}` as Hash;
        const txHash = await chain.reportAttacker(drain.attacker as Address, evidenceHash, LEDGER_LABEL);
        this.ctx.storage.sql.exec("UPDATE drains SET reported = 1 WHERE tx_hash = ?", drain.tx_hash);
        await this.publish({
          type: "chain",
          at: Date.now(),
          kind: "attacker_reported",
          txHash,
          detail: `ThreatLedger.report(${drain.attacker}) labelled ${LEDGER_LABEL}`,
          sessionId: drain.session_id,
        });
        await this.d1([
          this.chainEventRow("attacker_reported", txHash, {
            attacker: drain.attacker,
            evidenceHash,
            drainTx: drain.tx_hash,
            sessionId: drain.session_id,
          }),
        ]);
        await this.showClaimRevert(drain.attacker as Address, drain.session_id);
      } catch (error) {
        failed = true;
        this.ctx.storage.sql.exec("UPDATE drains SET attempts = attempts + 1 WHERE tx_hash = ?", drain.tx_hash);
        log("attacker report failed", { error: describe(error) });
      }
    }

    // Keep polling only while something is watched or waiting to be reported; back off on errors.
    const waiting = this.ctx.storage.sql
      .exec<{ n: number }>("SELECT COUNT(*) AS n FROM drains WHERE reported = 0 AND attempts < ?", REPORT_ATTEMPTS_MAX)
      .one().n;
    if (watched.length === 0 && waiting === 0) {
      this.kvDelete("chain_backoff_ms");
      return;
    }
    const previous = Number(this.kvGet("chain_backoff_ms") ?? "0");
    const delay = failed ? Math.min(CHAIN_BACKOFF_MAX_MS, Math.max(this.pollMs(), previous * 2)) : this.pollMs();
    if (failed) this.kvSet("chain_backoff_ms", String(delay));
    else this.kvDelete("chain_backoff_ms");
    await scheduleTimer(this.ctx.storage, "chain_poll", Date.now() + delay);
  }

  /** eth_call of BountyVault.claim for a reported address: it reverts with ReportedAttacker. */
  private async showClaimRevert(attacker: Address, sessionId: string | null): Promise<void> {
    try {
      const simulation = await chain.simulateClaim(attacker);
      if (!simulation.reverted) return;
      const detail = `BountyVault.claim to ${attacker} reverts with ${simulation.reason ?? "ReportedAttacker"} (simulated, no transaction)`;
      await this.publish({ type: "chain", at: Date.now(), kind: "claim_reverted", txHash: null, detail, sessionId });
      await this.d1([this.chainEventRow("claim_reverted", null, { attacker, reason: simulation.reason, sessionId })]);
    } catch (error) {
      log("claim simulation failed", { error: describe(error) });
    }
  }

  private chainEventRow(kind: "canary_drained" | "attacker_reported" | "claim_reverted", txHash: string | null, payload: Record<string, unknown>) {
    return this.env.DB.prepare("INSERT INTO chain_events (id, kind, tx_hash, payload_json, at) VALUES (?, ?, ?, ?, ?)").bind(
      randomId(12),
      kind,
      txHash,
      JSON.stringify(payload),
      Date.now(),
    );
  }

  private async d1(statements: D1PreparedStatement[]): Promise<void> {
    try {
      await this.env.DB.batch(statements);
    } catch (error) {
      log("theater D1 write failed", { error: describe(error) });
    }
  }

  private pollMs(): number {
    const value = Number(this.env.CHAIN_POLL_MS);
    return Number.isFinite(value) && value >= 1_000 ? value : 4_000;
  }

  // -------------------------------------------------------------------------------------------
  // Warm pool (task 06's village lib)
  // -------------------------------------------------------------------------------------------

  private async ensurePoolRefill(at: number): Promise<void> {
    if (this.timerDue("pool_refill") === null) await scheduleTimer(this.ctx.storage, "pool_refill", Math.max(at, this.poolNotBefore()));
  }

  private poolNotBefore(): number {
    return Number(this.kvGet("pool_not_before") ?? "0");
  }

  private async refillPool(): Promise<void> {
    const now = Date.now();
    const lastEvent = Number(this.kvGet("last_event_at") ?? "0");
    try {
      const result = await village.refillPool();
      this.kvDelete("pool_backoff_ms");
      this.kvDelete("pool_not_before");
      log("pool refilled", result);
      if (now - lastEvent < POOL_ACTIVITY_WINDOW_MS) await scheduleTimer(this.ctx.storage, "pool_refill", now + POOL_REFILL_EVERY_MS);
    } catch (error) {
      const previous = Number(this.kvGet("pool_backoff_ms") ?? "0");
      const delay = Math.min(POOL_BACKOFF_MAX_MS, Math.max(POOL_BACKOFF_MIN_MS, previous * 2));
      this.kvSet("pool_backoff_ms", String(delay));
      this.kvSet("pool_not_before", String(now + delay));
      log("pool refill failed", { error: describe(error), retryInMs: delay });
      if (now - lastEvent < POOL_ACTIVITY_WINDOW_MS) await scheduleTimer(this.ctx.storage, "pool_refill", now + delay);
    }
  }

  // -------------------------------------------------------------------------------------------
  // Small helpers
  // -------------------------------------------------------------------------------------------

  private timerDue(kind: string): number | null {
    return this.ctx.storage.sql.exec<{ due_at: number }>("SELECT due_at FROM timers WHERE kind = ?", kind).toArray()[0]?.due_at ?? null;
  }

  private kvGet(key: string): string | null {
    return this.ctx.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = ?", key).toArray()[0]?.v ?? null;
  }

  private kvSet(key: string, value: string): void {
    this.ctx.storage.sql.exec("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", key, value);
  }

  private kvDelete(key: string): void {
    this.ctx.storage.sql.exec("DELETE FROM kv WHERE k = ?", key);
  }

  private latestLaunch(): LaunchRow | null {
    return this.ctx.storage.sql.exec<LaunchRow>("SELECT * FROM launches ORDER BY requested_at DESC LIMIT 1").toArray()[0] ?? null;
  }

  /** A run that never reported back stops blocking the queue (state "done"). */
  private expireStaleRun(now: number): void {
    const row = this.latestLaunch();
    if (!row || row.state === "done") return;
    const stale = row.state === "pending" ? now - row.requested_at > PENDING_TTL_MS : now - row.updated_at > RUNNING_TTL_MS;
    if (!stale) return;
    this.ctx.storage.sql.exec("UPDATE launches SET state = 'done', updated_at = ? WHERE id = ?", now, row.id);
    const run: RunState = { launchId: row.id, state: "done", requestedAt: row.requested_at, updatedAt: now };
    this.ctx.waitUntil(this.publish({ type: "run", at: now, run }));
  }

  private currentRun(): RunState {
    const row = this.latestLaunch();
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
