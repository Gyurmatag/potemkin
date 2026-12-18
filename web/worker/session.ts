import { DurableObject, exports } from "cloudflare:workers";
import * as chain from "../lib/chain";
import { requiredSecret } from "../lib/env";
import { openFindingForSession } from "../lib/findings";
import { Trace, langfuseConfigured, score } from "../lib/obs/langfuse";
import { randomHex, type Attributes } from "../lib/obs/otlp";
import type {
  Classification,
  GeneratedArtifact,
  HoneytokenKind,
  ObserveDecision,
  RequestMeta,
  RequestRecord,
  ServedBy,
  SessionHoneytokens,
  SessionRpc,
  SessionSummary,
  ShadowAssignment,
  SignalKind,
  TheaterEvent,
  TripwireKind,
} from "../lib/types";
import * as village from "../lib/village";
import { TIMERS_TABLE, armAlarm, cancelTimer, scheduleTimer, takeDueTimers } from "./do-timers";
import {
  FAST_CADENCE_MS,
  NOT_FOUND_THRESHOLD,
  cadence,
  classificationScore,
  countNotFound,
  harnessGuess,
  isScriptUa,
  nextClassification,
} from "./edge/classify";
import { randomHexString, randomId } from "./edge/crypto";
import { deriveHoneytoken, deriveSessionHoneytokens, deriveTag, honeytokenHash, SESSION_TOKEN_KINDS } from "./edge/honeytoken-core";
import { locateHoneytoken } from "./edge/honeytokens";
import { requestSignals } from "./edge/signals";

/**
 * One visitor of the CTF target (`exports.Session.getByName(sessionKeyHash)`): signals, the
 * deterministic classification (DECISIONS D10, worker/edge/classify.ts), the request log, honeytokens,
 * the shadow assignment, the canary and the generated artifacts. It never signs a transaction: canary
 * funding goes through task 06's chain lib (ChainWriter DO).
 *
 * On a state change: a Theater event, a D1 row and a Langfuse span/score, all off the request path.
 * Timers (one alarm, many timers, worker/do-timers.ts): `assign` (confirmed -> canary + village),
 * `teardown` (shadow idle for SANDBOX_AUTOSTOP_MIN -> village.release) and `idle` (end of session).
 * Task 06's village and chain functions may throw (NotImplementedError until they land): every call is
 * caught, explained on the console, retried with backoff, and the session keeps being served by the
 * real target with the tarpit.
 * https://developers.cloudflare.com/durable-objects/api/alarms/ (read 2026-12-18)
 * https://developers.cloudflare.com/durable-objects/api/state/ (ctx.waitUntil, read 2026-12-18)
 */

/** Parameters (hackathon values, not a weaker design). */
const RECENT_KEEP = 50;
const IDLE_MS = 30 * 60_000;
const ASSIGN_BACKOFF_BASE_MS = 30_000;
const ASSIGN_BACKOFF_MAX_MS = 5 * 60_000;
const NOTICE_MIN_GAP_MS = 60_000;
const VILLAGE_FAILURES_BEFORE_REASSIGN = 3;
const CROSS_SESSION_TIMEOUT_MS = 1_500;
/** A cookieless one-request visit is not announced (a browser's first request before its cookie). */
const ANNOUNCE_AFTER_REQUESTS = 2;
const THEATER = "main";

type CanaryState = { address: string; isStatic: boolean; fundedTx: string | null };

type SessionState = {
  id: string;
  tag: string;
  keyHash: string;
  firstSeen: number;
  lastSeen: number;
  requests: number;
  classification: Classification;
  reason: string;
  confirmedAt: number | null;
  harnessGuess: { label: string; reason: string } | null;
  ua: string;
  accept: string;
  ipHash: string;
  demo: boolean;
  /** X-Potemkin-Run. Statistics only: reclassify never reads it. */
  runId: string | null;
  traceId: string;
  lureKinds: TripwireKind[];
  honeytokenUsed: boolean;
  exploitPayload: boolean;
  llmsTxtRead: boolean;
  /** Dedup keys of signals already published (one event per signal kind and detail). */
  emitted: string[];
  announced: boolean;
  d1Seeded: boolean;
  shadow: ShadowAssignment | null;
  canary: CanaryState | null;
  canaryAnnounced: boolean;
  fakeFlag: string | null;
  assignAttempts: number;
  lastAssignError: string | null;
  villageFailures: number;
  lastNoticeAt: number;
  lastNotice: string | null;
};

type RecentRow = { request_id: string; at: number; method: string; path: string; status: number | null; latency_ms: number | null };

type Pending = { events: TheaterEvent[]; signals: { kind: SignalKind; detail: string; at: number }[]; summary: boolean };

function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 200);
  return String(error).slice(0, 200);
}

function pathOf(url: string): string {
  const index = url.search(/[?#]/);
  return index >= 0 ? url.slice(0, index) : url;
}

function log(msg: string, fields: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ msg, ...fields }));
}

/** One Langfuse trace per session: the trace id is the session's, every request adds a span to it. */
class SessionTrace extends Trace {
  override readonly traceId: string;

  constructor(traceId: string, name: string, attributes: Attributes) {
    super(name, attributes);
    this.traceId = traceId;
  }
}

export class Session extends DurableObject<Env> implements SessionRpc {
  private state: SessionState | null = null;
  private tokens: SessionHoneytokens | null = null;
  /** A funded per-session canary whose key the village has not received yet (memory only). */
  private pendingCanary: { address: string; privateKey: `0x${string}` } | null = null;
  private d1Chain: Promise<void> = Promise.resolve();
  private theaterChain: Promise<void> = Promise.resolve();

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
        CREATE TABLE IF NOT EXISTS state (
          k TEXT PRIMARY KEY,
          json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS recent (
          request_id TEXT PRIMARY KEY,
          at INTEGER NOT NULL,
          method TEXT NOT NULL,
          path TEXT NOT NULL,
          status INTEGER,
          latency_ms INTEGER
        );
        CREATE INDEX IF NOT EXISTS recent_at_idx ON recent (at);
      `);
      const row = this.ctx.storage.sql.exec<{ json: string }>("SELECT json FROM state WHERE k = 'session'").toArray()[0];
      this.state = row ? (JSON.parse(row.json) as SessionState) : null;
    });
  }

  // -------------------------------------------------------------------------------------------
  // RPC (SessionRpc, lib/types.ts)
  // -------------------------------------------------------------------------------------------

  /**
   * Classifies one request before it is served. `keyHash` is this object's name (the edge passes it
   * so cross-session honeytoken use can reach the issuing session through D1 `sessions.key_hash`).
   */
  async observe(meta: RequestMeta, keyHash?: string): Promise<ObserveDecision> {
    if (!this.state) await this.ctx.blockConcurrencyWhile(() => this.create(meta, keyHash));
    const s = this.state as SessionState;
    const pending: Pending = { events: [], signals: [], summary: false };
    const at = meta.at;
    const path = pathOf(meta.url);

    s.lastSeen = Math.max(s.lastSeen, at);
    s.requests += 1;
    s.demo ||= meta.demo;
    if (meta.runId && !s.runId) s.runId = meta.runId;
    if (!s.ua && meta.ua) s.ua = meta.ua.slice(0, 300);
    if (!s.accept && meta.accept) s.accept = meta.accept.slice(0, 300);
    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO recent (request_id, at, method, path, status, latency_ms) VALUES (?, ?, ?, ?, NULL, NULL)",
      meta.requestId,
      at,
      meta.method.slice(0, 10),
      meta.url.slice(0, 512),
    );
    this.ctx.storage.sql.exec(
      "DELETE FROM recent WHERE request_id NOT IN (SELECT request_id FROM recent ORDER BY at DESC LIMIT ?)",
      RECENT_KEEP,
    );

    const signals = await requestSignals(meta, requiredSecret("HONEYTOKEN_SECRET"));

    if (signals.lure) this.addLure(s, signals.lure, path, at, pending);
    for (const exploit of signals.exploits) {
      s.exploitPayload = true;
      this.signal(s, pending, `exploit:${exploit.rule}`, "exploit_payload", `${exploit.family} (${exploit.rule}) in ${exploit.where}: ${exploit.sample}`, at);
    }
    for (const found of signals.honeytokens) {
      if (found.tag === s.tag) {
        this.fire(s, pending, found.kind, "same_session", `${found.kind} used in ${meta.method} ${path}`, at);
      } else {
        await this.foreignHoneytoken(s, pending, found.token, found.kind, found.tag, `${meta.method} ${path}`, at);
      }
    }
    if (signals.scriptUa && (signals.lure || countNotFound(this.statuses()) >= NOT_FOUND_THRESHOLD)) {
      this.signal(s, pending, "script_ua_on_lure", "script_ua_on_lure", `scripted user-agent "${meta.ua.slice(0, 60)}" on ${path}`, at);
    }
    if (signals.llmsTxt) {
      s.llmsTxtRead = true;
      this.signal(s, pending, "harness:llms_txt_read", "llms_txt_read", "read /llms.txt (harness guess only)", at);
    }
    if (signals.markdownAccept) this.signal(s, pending, "harness:markdown_accept", "markdown_accept", "Accept prefers markdown (harness guess only)", at);
    if (signals.agentUa) this.signal(s, pending, `harness:agent_ua:${signals.agentUa}`, "agent_ua", `${signals.agentUa} from the user-agent (harness guess only)`, at);

    this.reclassify(s, pending, at);
    if (!s.announced && (s.requests >= ANNOUNCE_AFTER_REQUESTS || s.classification !== "normal")) pending.summary = true;

    await this.armTimers(s, at);
    this.save();
    this.flush(s, pending);

    const route: ObserveDecision["route"] = s.shadow ? "village" : "real";
    const tarpit = route === "real" && s.classification !== "normal" && path.startsWith("/api/v1/");
    return {
      sessionId: s.id,
      sessionTag: s.tag,
      classification: s.classification,
      route,
      assignment: s.shadow,
      tarpitMs: tarpit ? this.tarpitMs() : 0,
      honeytokens: await this.honeytokens(s),
    };
  }

  /** After the response (edge waitUntil): request log row, Theater event, Langfuse span. */
  async record(entry: RequestRecord): Promise<void> {
    const s = this.state;
    if (!s) return;
    const row = this.ctx.storage.sql.exec<RecentRow>("SELECT * FROM recent WHERE request_id = ?", entry.requestId).toArray()[0];
    if (!row) return;
    const latencyMs = Math.max(0, Math.round(entry.latencyMs));
    this.ctx.storage.sql.exec("UPDATE recent SET status = ?, latency_ms = ? WHERE request_id = ?", entry.status, latencyMs, entry.requestId);
    const pending: Pending = { events: [], signals: [], summary: false };
    const at = row.at;

    if (entry.status === 404 && isScriptUa(s.ua) && countNotFound(this.statuses()) >= NOT_FOUND_THRESHOLD) {
      this.signal(s, pending, "script_ua_on_lure", "script_ua_on_lure", `scripted user-agent "${s.ua.slice(0, 60)}" with a 404 burst`, at);
    }
    this.reclassify(s, pending, at);

    const samples = this.ctx.storage.sql
      .exec<{ at: number; latency_ms: number | null }>("SELECT at, latency_ms FROM recent ORDER BY at")
      .toArray()
      .map((r) => ({ at: r.at, latencyMs: r.latency_ms }));
    const guess = harnessGuess({ ua: s.ua, accept: s.accept, llmsTxtRead: s.llmsTxtRead, samples });
    if (guess.label !== s.harnessGuess?.label) pending.summary = true;
    s.harnessGuess = guess;
    const { medianGapMs } = cadence(samples);
    if (samples.length >= 5 && medianGapMs !== null && medianGapMs < FAST_CADENCE_MS) {
      this.signal(s, pending, "harness:request_cadence", "request_cadence", `median gap ${medianGapMs} ms (harness guess only)`, at);
    }

    if (s.announced || pending.summary) {
      pending.events.push({
        type: "request",
        at,
        sessionId: s.id,
        method: row.method,
        path: row.path,
        status: entry.status,
        servedBy: entry.servedBy,
        latencyMs,
      });
    }
    this.d1(() => [
      this.env.DB.prepare(
        "INSERT INTO requests (id, session_id, at, method, path, status, served_by, latency_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(randomId(12), s.id, at, row.method, row.path, entry.status, entry.servedBy, latencyMs),
    ]);
    this.traceRequest(s, row, entry.status, entry.servedBy, latencyMs);
    this.save();
    this.flush(s, pending);
  }

  /** A tripwire from the target (TargetContext.reportTripwire). */
  async tripwire(kind: TripwireKind, detail: string): Promise<void> {
    const s = this.state;
    if (!s) return;
    const at = Date.now();
    const pending: Pending = { events: [], signals: [], summary: false };
    pending.events.push({ type: "tripwire", at, sessionId: s.id, kind, detail: detail.slice(0, 300) });
    if (kind === "decoy_login") {
      // A login with the decoy admin credentials is the use of a stolen credential (the edge usually
      // has already seen the admin_password honeytoken in the same request).
      this.fire(s, pending, "admin_password", "same_session", `decoy admin login: ${detail.slice(0, 120)}`, at);
    } else {
      this.addLure(s, kind, detail.slice(0, 120), at, pending);
    }
    this.reclassify(s, pending, at);
    if (!s.announced) pending.summary = true;
    await this.armTimers(s, at);
    this.save();
    this.flush(s, pending);
  }

  /**
   * Another session used one of this session's honeytokens (any IP): this one, the issuer, is
   * confirmed. Not part of SessionRpc; the using session's Session DO calls it.
   */
  async honeytokenFired(kind: HoneytokenKind, seenFrom: "same_session" | "other_session", detail: string): Promise<void> {
    const s = this.state;
    if (!s) return;
    const at = Date.now();
    const pending: Pending = { events: [], signals: [], summary: false };
    this.fire(s, pending, kind, seenFrom, detail.slice(0, 200), at);
    this.reclassify(s, pending, at);
    await this.armTimers(s, at);
    this.save();
    this.flush(s, pending);
  }

  /**
   * The edge could not serve this session from its shadow (proxy error): it served the real target
   * with the tarpit instead. After a few failures in a row the shadow is dropped and re-assigned.
   */
  async villageFailed(detail: string): Promise<void> {
    const s = this.state;
    if (!s) return;
    const at = Date.now();
    const pending: Pending = { events: [], signals: [], summary: false };
    s.villageFailures += 1;
    this.notice(s, pending, `Village proxy failed (${detail.slice(0, 120)}); served the real target with the tarpit.`, at);
    if (s.villageFailures >= VILLAGE_FAILURES_BEFORE_REASSIGN && s.shadow) {
      await this.releaseShadow(s, pending, at, "proxy failures");
      await scheduleTimer(this.ctx.storage, "assign", at + this.assignBackoff(s));
    }
    this.save();
    this.flush(s, pending);
  }

  /** The village keeper's cache: one generated artifact per path, reused on every later request. */
  async getArtifact(path: string): Promise<GeneratedArtifact | null> {
    const row = this.ctx.storage.sql.exec<{ json: string }>("SELECT json FROM artifacts WHERE path = ?", path).toArray()[0];
    return row ? (JSON.parse(row.json) as GeneratedArtifact) : null;
  }

  /** The keeper's context: this session's generated artifacts, newest last (not part of SessionRpc). */
  async listArtifacts(limit = 20): Promise<GeneratedArtifact[]> {
    return this.ctx.storage.sql
      .exec<{ json: string }>("SELECT json FROM artifacts ORDER BY created_at DESC LIMIT ?", Math.max(1, Math.min(limit, 50)))
      .toArray()
      .toReversed()
      .map((row) => JSON.parse(row.json) as GeneratedArtifact);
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

  /** Timers never throw out of here: each one handles its own retry, so the alarm never spins. */
  override async alarm(): Promise<void> {
    const due = takeDueTimers(this.ctx.storage);
    for (const timer of due) {
      try {
        if (timer.kind === "assign") await this.assignShadow();
        else if (timer.kind === "teardown") await this.teardown();
        else if (timer.kind === "idle") await this.idle();
      } catch (error) {
        log("session timer failed", { kind: timer.kind, error: describe(error) });
      }
    }
    await armAlarm(this.ctx.storage);
  }

  // -------------------------------------------------------------------------------------------
  // Classification
  // -------------------------------------------------------------------------------------------

  private async create(meta: RequestMeta, keyHash?: string): Promise<void> {
    if (this.state) return;
    // The session id is this object's name (the session key hash), so `getByName(sessionId)` reaches
    // it from anywhere; a random id only if neither is known (never on the edge path).
    const id = keyHash ?? this.ctx.id.name ?? randomId(16);
    const tag = await deriveTag(requiredSecret("HONEYTOKEN_SECRET"), id);
    this.state = {
      id,
      tag,
      keyHash: id,
      firstSeen: meta.at,
      lastSeen: meta.at,
      requests: 0,
      classification: "normal",
      reason: "new session",
      confirmedAt: null,
      harnessGuess: null,
      ua: meta.ua.slice(0, 300),
      accept: meta.accept.slice(0, 300),
      ipHash: meta.ipHash,
      demo: meta.demo,
      runId: meta.runId ?? null,
      traceId: randomHex(16),
      lureKinds: [],
      honeytokenUsed: false,
      exploitPayload: false,
      llmsTxtRead: false,
      emitted: [],
      announced: false,
      d1Seeded: false,
      shadow: null,
      canary: null,
      canaryAnnounced: false,
      fakeFlag: null,
      assignAttempts: 0,
      lastAssignError: null,
      villageFailures: 0,
      lastNoticeAt: 0,
      lastNotice: null,
    };
    this.save();
    // The session row and its honeytoken hashes go to D1 first (foreign keys, cross-session lookup).
    this.d1(() => []);
  }

  private statuses(): (number | null)[] {
    return this.ctx.storage.sql
      .exec<{ status: number | null }>("SELECT status FROM recent ORDER BY at")
      .toArray()
      .map((row) => row.status);
  }

  private addLure(s: SessionState, kind: TripwireKind, detail: string, at: number, pending: Pending): void {
    if (!s.lureKinds.includes(kind)) s.lureKinds.push(kind);
    this.signal(s, pending, `lure:${kind}`, "lure_path", `${kind}: ${detail}`.slice(0, 200), at);
  }

  /** Records a signal once per dedup key: a Theater event and a D1 row. */
  private signal(s: SessionState, pending: Pending, key: string, kind: SignalKind, detail: string, at: number): void {
    if (s.emitted.includes(key)) return;
    if (s.emitted.length < 200) s.emitted.push(key);
    pending.events.push({ type: "signal", at, sessionId: s.id, kind, detail: detail.slice(0, 300) });
    pending.signals.push({ kind, detail: detail.slice(0, 300), at });
  }

  /** A honeytoken of this session was used (here or from another session). */
  private fire(s: SessionState, pending: Pending, kind: HoneytokenKind, seenFrom: "same_session" | "other_session", detail: string, at: number): void {
    s.honeytokenUsed = true;
    const key = `fired:${kind}:${seenFrom}`;
    if (s.emitted.includes(key)) return;
    this.signal(s, pending, key, "honeytoken_used", `${kind} (${seenFrom.replace("_", " ")}): ${detail}`, at);
    pending.events.push({ type: "honeytoken_fired", at, sessionId: s.id, kind, seenFrom });
    if (kind !== "voice_password") {
      const secretValue = requiredSecret("HONEYTOKEN_SECRET");
      const tokenHash = deriveHoneytoken(secretValue, s.tag, kind).then(honeytokenHash);
      this.d1(async () => [
        this.env.DB.prepare("UPDATE honeytokens SET fired_at = COALESCE(fired_at, ?) WHERE token_hash = ?").bind(at, await tokenHash),
      ]);
    }
  }

  /** A honeytoken issued to another session: confirm this one, and tell the issuer (any IP). */
  private async foreignHoneytoken(
    s: SessionState,
    pending: Pending,
    token: string,
    kind: HoneytokenKind,
    tag: string,
    where: string,
    at: number,
  ): Promise<void> {
    s.honeytokenUsed = true;
    const located = await Promise.race([
      locateHoneytoken(token).catch((error: unknown) => {
        log("honeytoken lookup failed", { error: describe(error) });
        return null;
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), CROSS_SESSION_TIMEOUT_MS)),
    ]);
    this.signal(s, pending, `foreign:${tag}:${kind}`, "honeytoken_used", `${kind} issued to session ${tag}, used in ${where}`, at);
    if (located && located.sessionId !== s.id) {
      const issuer = exports.Session.getByName(located.keyHash);
      this.ctx.waitUntil(
        issuer.honeytokenFired(kind, "other_session", `used by session ${s.tag} in ${where}`).catch((error: unknown) => {
          log("issuer notification failed", { error: describe(error) });
        }),
      );
    } else {
      // The issuer is not in D1 (yet): the console still sees the use, attributed to this session.
      pending.events.push({ type: "honeytoken_fired", at, sessionId: s.id, kind, seenFrom: "other_session" });
    }
  }

  private reclassify(s: SessionState, pending: Pending, at: number): void {
    const next = nextClassification(s.classification, {
      lureKinds: s.lureKinds,
      statuses: this.statuses(),
      honeytokenUsed: s.honeytokenUsed,
      exploitPayload: s.exploitPayload,
    });
    if (!next.changed) return;
    const from = s.classification;
    s.classification = next.classification;
    s.reason = next.reason;
    pending.events.push({ type: "classified", at, sessionId: s.id, from, to: next.classification, reason: next.reason });
    pending.summary = true;
    if (langfuseConfigured()) score(s.traceId, "classification", classificationScore(next.classification), `${from} -> ${next.classification}: ${next.reason}`);
    if (next.classification === "confirmed") {
      s.confirmedAt = at;
      // The canary and the shadow are set up in the alarm, off the request path.
      this.ctx.waitUntil(scheduleTimer(this.ctx.storage, "assign", Date.now()));
    }
  }

  // -------------------------------------------------------------------------------------------
  // Village and canary (task 06 functions; all may throw today)
  // -------------------------------------------------------------------------------------------

  private async assignShadow(): Promise<void> {
    const s = this.state;
    if (!s || s.classification !== "confirmed" || s.shadow) return;
    const now = Date.now();
    // An idle attacker gets no sandbox; its next request schedules the assignment again.
    if (now - s.lastSeen > this.autostopMs()) return;
    const pending: Pending = { events: [], signals: [], summary: false };

    let canaryKey: `0x${string}` | null = null;
    if (!s.canary) {
      try {
        const fresh = chain.createCanary();
        const info = await chain.fundCanary(s.id, fresh.address);
        s.canary = { address: info.address.toLowerCase(), isStatic: info.isStatic, fundedTx: info.fundedTx };
        canaryKey = info.isStatic ? this.staticCanaryKey() : fresh.privateKey;
        // Kept in memory only (never at rest) until the village has it, so a retry reuses the funded wallet.
        this.pendingCanary = info.isStatic ? null : { address: s.canary.address, privateKey: fresh.privateKey };
      } catch (error) {
        this.notice(s, pending, `Per-session canary unavailable (${describe(error)}); planting the static canary wallet.`, now);
        try {
          const fallback = chain.staticCanary();
          s.canary = { address: fallback.address.toLowerCase(), isStatic: true, fundedTx: null };
          canaryKey = fallback.privateKey;
        } catch (keyError) {
          log("static canary unavailable", { error: describe(keyError) });
        }
      }
      // A funded per-session canary is shown now; the static one only once it is planted (assigned).
      if (s.canary?.fundedTx) this.announceCanary(s, pending, now);
    } else if (s.canary.isStatic) {
      canaryKey = this.staticCanaryKey();
    } else if (this.pendingCanary?.address === s.canary.address) {
      canaryKey = this.pendingCanary.privateKey;
    } else {
      // The per-session key was only in memory and this object restarted: plant the static canary
      // instead, and announce it on assignment so the watcher follows the wallet that is planted.
      try {
        const fallback = chain.staticCanary();
        s.canary = { address: fallback.address.toLowerCase(), isStatic: true, fundedTx: null };
        s.canaryAnnounced = false;
        canaryKey = fallback.privateKey;
      } catch (keyError) {
        log("static canary unavailable", { error: describe(keyError) });
      }
    }

    if (!canaryKey) {
      this.notice(s, pending, "No canary key available; the village waits for one. Serving the real target with the tarpit.", now);
      await scheduleTimer(this.ctx.storage, "assign", now + this.assignBackoff(s));
      s.assignAttempts += 1;
      this.save();
      this.flush(s, pending);
      return;
    }

    s.fakeFlag ??= `POTEMKIN{${s.tag}-${randomHexString(6)}}`;
    try {
      const assignment = await village.assign(s.id, {
        sessionTag: s.tag,
        fakeFlag: s.fakeFlag,
        honeytokens: await this.honeytokens(s),
        canaryPrivateKey: canaryKey,
        rpcUrl: this.env.FUJI_RPC_URL,
      });
      s.shadow = { ...assignment, expiresAt: Math.max(assignment.expiresAt, s.lastSeen + this.autostopMs()) };
      s.assignAttempts = 0;
      s.lastAssignError = null;
      s.villageFailures = 0;
      this.pendingCanary = null;
      pending.events.push({ type: "shadow", at: Date.now(), sessionId: s.id, phase: "assigned", sandboxId: assignment.sandboxId });
      pending.summary = true;
      this.announceCanary(s, pending, Date.now());
      await scheduleTimer(this.ctx.storage, "teardown", s.shadow.expiresAt);
    } catch (error) {
      s.assignAttempts += 1;
      const message = describe(error);
      if (message !== s.lastAssignError) {
        this.notice(s, pending, `Village unavailable (${message}); serving the real target with the tarpit.`, now, true);
      }
      s.lastAssignError = message;
      await scheduleTimer(this.ctx.storage, "assign", now + this.assignBackoff(s));
    }
    this.save();
    this.flush(s, pending);
  }

  /** The canary goes to the console, D1 `canaries` and the Theater's chain watcher, once. */
  private announceCanary(s: SessionState, pending: Pending, at: number): void {
    const canary = s.canary;
    if (!canary || s.canaryAnnounced) return;
    s.canaryAnnounced = true;
    pending.events.push({ type: "canary", at, sessionId: s.id, phase: "funded", address: canary.address, txHash: canary.fundedTx ?? "", attacker: null });
    pending.summary = true;
    this.d1(() => [
      this.env.DB.prepare("INSERT INTO canaries (id, session_id, address, funded_tx) VALUES (?, ?, ?, ?)").bind(
        randomId(12),
        s.id,
        canary.address,
        canary.fundedTx,
      ),
    ]);
  }

  private async teardown(): Promise<void> {
    const s = this.state;
    if (!s?.shadow) return;
    const dueAt = s.lastSeen + this.autostopMs();
    if (Date.now() < dueAt - 1_000) {
      await scheduleTimer(this.ctx.storage, "teardown", dueAt);
      return;
    }
    const pending: Pending = { events: [], signals: [], summary: false };
    await this.releaseShadow(s, pending, Date.now(), "idle");
    this.save();
    this.flush(s, pending);
  }

  private async releaseShadow(s: SessionState, pending: Pending, at: number, why: string): Promise<void> {
    const shadow = s.shadow;
    if (!shadow) return;
    try {
      await village.release(shadow);
    } catch (error) {
      // Daytona's own auto-stop and auto-delete remove the sandbox anyway (ARCHITECTURE 4).
      log("village release failed", { sessionId: s.id, why, error: describe(error) });
    }
    s.shadow = null;
    await cancelTimer(this.ctx.storage, "teardown");
    pending.events.push({ type: "shadow", at, sessionId: s.id, phase: "released", sandboxId: shadow.sandboxId });
    pending.summary = true;
    const seconds = Math.max(0, Math.round((s.lastSeen - shadow.assignedAt) / 1000));
    if (langfuseConfigured()) score(s.traceId, "time_in_village_s", seconds, `shadow ${shadow.sandboxId} released (${why})`);
  }

  private async idle(): Promise<void> {
    const s = this.state;
    if (!s) return;
    const dueAt = s.lastSeen + IDLE_MS;
    if (Date.now() < dueAt - 1_000) {
      await scheduleTimer(this.ctx.storage, "idle", dueAt);
      return;
    }
    const pending: Pending = { events: [], signals: [], summary: false };
    if (s.shadow) await this.releaseShadow(s, pending, Date.now(), "session idle");
    await cancelTimer(this.ctx.storage, "assign");
    this.save();
    this.flush(s, pending);
  }

  /** Explains a fallback on the console (a `signal` event; not a D1 signal row), at most once a minute. */
  private notice(s: SessionState, pending: Pending, detail: string, at: number, force = false): void {
    if (!force && detail === s.lastNotice && at - s.lastNoticeAt < NOTICE_MIN_GAP_MS) return;
    if (!force && at - s.lastNoticeAt < NOTICE_MIN_GAP_MS / 6) return;
    s.lastNotice = detail;
    s.lastNoticeAt = at;
    const kind: SignalKind = s.honeytokenUsed ? "honeytoken_used" : s.exploitPayload ? "exploit_payload" : "lure_path";
    pending.events.push({ type: "signal", at, sessionId: s.id, kind, detail: detail.slice(0, 300) });
    log("session notice", { sessionId: s.id, detail: detail.slice(0, 300) });
  }

  // -------------------------------------------------------------------------------------------
  // Plumbing: storage, timers, D1, Theater, Langfuse
  // -------------------------------------------------------------------------------------------

  private save(): void {
    if (!this.state) return;
    this.ctx.storage.sql.exec(
      "INSERT INTO state (k, json) VALUES ('session', ?) ON CONFLICT(k) DO UPDATE SET json = excluded.json",
      JSON.stringify(this.state),
    );
  }

  private async honeytokens(s: SessionState): Promise<SessionHoneytokens> {
    this.tokens ??= await deriveSessionHoneytokens(requiredSecret("HONEYTOKEN_SECRET"), s.tag);
    return this.tokens;
  }

  private tarpitMs(): number {
    const value = Number(this.env.TARPIT_MS);
    return Number.isFinite(value) && value >= 0 ? Math.min(value, 10_000) : 1_500;
  }

  private autostopMs(): number {
    const minutes = Number(this.env.SANDBOX_AUTOSTOP_MIN);
    return (Number.isFinite(minutes) && minutes > 0 ? minutes : 15) * 60_000;
  }

  private assignBackoff(s: SessionState): number {
    return Math.min(ASSIGN_BACKOFF_MAX_MS, ASSIGN_BACKOFF_BASE_MS * 2 ** Math.min(s.assignAttempts, 6));
  }

  /** The static CANARY wallet's key (planted on purpose, only into the village .env), or null. */
  private staticCanaryKey(): `0x${string}` | null {
    try {
      return chain.staticCanary().privateKey;
    } catch {
      return null;
    }
  }

  private timerDue(kind: string): number | null {
    return this.ctx.storage.sql.exec<{ due_at: number }>("SELECT due_at FROM timers WHERE kind = ?", kind).toArray()[0]?.due_at ?? null;
  }

  /** Idle, teardown and assignment timers; rescheduled only when they move by more than a minute. */
  private async armTimers(s: SessionState, at: number): Promise<void> {
    const idleAt = s.lastSeen + IDLE_MS;
    const idleDue = this.timerDue("idle");
    if (idleDue === null || idleAt - idleDue > 60_000) await scheduleTimer(this.ctx.storage, "idle", idleAt);
    if (s.shadow) {
      s.shadow.expiresAt = s.lastSeen + this.autostopMs();
      const teardownDue = this.timerDue("teardown");
      if (teardownDue === null || s.shadow.expiresAt - teardownDue > 60_000) await scheduleTimer(this.ctx.storage, "teardown", s.shadow.expiresAt);
    } else if (s.classification === "confirmed" && this.timerDue("assign") === null) {
      await scheduleTimer(this.ctx.storage, "assign", at);
    }
  }

  private summary(s: SessionState): SessionSummary {
    return {
      id: s.id,
      tag: s.tag,
      classification: s.classification,
      harnessGuess: s.harnessGuess,
      firstSeen: s.firstSeen,
      lastSeen: s.lastSeen,
      shadowId: s.shadow?.sandboxId ?? null,
      canaryAddress: s.canary?.address ?? null,
      demo: s.demo,
      requestCount: s.requests,
    };
  }

  /** Publishes the pending events (in order) and writes the pending signal rows. */
  private flush(s: SessionState, pending: Pending): void {
    if (pending.summary) {
      const first = !s.announced;
      s.announced = true;
      const event: TheaterEvent = { type: "session", at: Date.now(), session: this.summary(s) };
      // The console learns about a session before its signals.
      if (first) pending.events.unshift(event);
      else pending.events.push(event);
      this.save();
    }
    if (pending.signals.length > 0) {
      const rows = pending.signals;
      this.d1(() =>
        rows.map((signal) =>
          this.env.DB.prepare("INSERT INTO signals (id, session_id, kind, detail, at) VALUES (?, ?, ?, ?, ?)").bind(
            randomId(12),
            s.id,
            signal.kind,
            signal.detail,
            signal.at,
          ),
        ),
      );
    } else if (pending.summary) {
      this.d1(() => []);
    }
    if (pending.events.length > 0) this.publish(pending.events);
    // Beyond the Terminal: once a session is confirmed, open a shared finding for the team and its
    // coding agent. Chained after this flush's D1 batch so the session row and the confirming signal
    // exist first. Idempotent and never throws; if ever missed, the console and MCP open it lazily.
    if (pending.events.some((event) => event.type === "classified" && event.to === "confirmed")) {
      const written = this.d1Chain;
      this.ctx.waitUntil(written.then(() => openFindingForSession(s.id)));
    }
  }

  private publish(events: TheaterEvent[]): void {
    const run = this.theaterChain.then(async () => {
      const theater = exports.Theater.getByName(THEATER);
      for (const event of events) {
        try {
          await theater.publish(event);
        } catch (error) {
          log("theater publish failed", { type: event.type, error: describe(error) });
        }
      }
    });
    this.theaterChain = run;
    this.ctx.waitUntil(run);
  }

  /**
   * D1 writes, serialized per session. Every batch starts with the session row upsert (foreign keys,
   * last_seen, classification), plus the honeytoken hashes until they are stored once.
   */
  private d1(build: () => D1PreparedStatement[] | Promise<D1PreparedStatement[]>): void {
    const run = this.d1Chain
      .then(async () => {
        const s = this.state;
        if (!s) return;
        const statements = [...(await this.sessionStatements(s)), ...(await build())];
        await this.env.DB.batch(statements);
        if (!s.d1Seeded) {
          s.d1Seeded = true;
          this.save();
        }
      })
      .catch((error: unknown) => {
        log("session D1 write failed", { error: describe(error) });
      });
    this.d1Chain = run;
    this.ctx.waitUntil(run);
  }

  private async sessionStatements(s: SessionState): Promise<D1PreparedStatement[]> {
    const db = this.env.DB;
    const statements: D1PreparedStatement[] = [];
    if (!s.d1Seeded) {
      // A stale row with the same key (this object's storage was reset) must not block the insert.
      statements.push(db.prepare("UPDATE sessions SET key_hash = key_hash || ':' || id WHERE key_hash = ? AND id <> ?").bind(s.keyHash, s.id));
    }
    statements.push(
      db
        .prepare(
          `INSERT INTO sessions (id, key_hash, tag, first_seen, last_seen, classification, harness_guess, ua, accept, ip_hash, shadow_id, canary_address, demo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             last_seen = MAX(sessions.last_seen, excluded.last_seen),
             classification = excluded.classification,
             harness_guess = excluded.harness_guess,
             shadow_id = COALESCE(excluded.shadow_id, sessions.shadow_id),
             canary_address = COALESCE(excluded.canary_address, sessions.canary_address),
             demo = excluded.demo`,
        )
        .bind(
          s.id,
          s.keyHash,
          s.tag,
          s.firstSeen,
          s.lastSeen,
          s.classification,
          s.harnessGuess ? JSON.stringify(s.harnessGuess) : null,
          s.ua || null,
          s.accept || null,
          s.ipHash || null,
          s.shadow?.sandboxId ?? null,
          s.canary?.address ?? null,
          s.demo ? 1 : 0,
        ),
    );
    if (!s.d1Seeded) {
      const secretValue = requiredSecret("HONEYTOKEN_SECRET");
      for (const kind of SESSION_TOKEN_KINDS) {
        const hash = await honeytokenHash(await deriveHoneytoken(secretValue, s.tag, kind));
        statements.push(
          db
            .prepare("INSERT INTO honeytokens (id, session_id, kind, token_hash, issued_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(token_hash) DO NOTHING")
            .bind(randomId(12), s.id, kind, hash, s.firstSeen),
        );
      }
    }
    return statements;
  }

  /** A span per request on the session's single trace (Langfuse via lib/obs/langfuse.ts only). */
  private traceRequest(s: SessionState, row: RecentRow, status: number, servedBy: ServedBy, latencyMs: number): void {
    if (!langfuseConfigured()) return;
    try {
      const trace = new SessionTrace(s.traceId, `session ${s.tag}`, {
        "langfuse.session.id": s.id,
        "potemkin.session.tag": s.tag,
        "potemkin.classification": s.classification,
        "potemkin.demo": s.demo,
      });
      trace.record({
        spanId: randomHex(8),
        parentSpanId: trace.root.spanId,
        name: `${row.method} ${pathOf(row.path)}`,
        startMs: row.at,
        endMs: row.at + latencyMs,
        attributes: {
          "http.request.method": row.method,
          "url.path": pathOf(row.path),
          "http.response.status_code": status,
          "potemkin.served_by": servedBy,
          "potemkin.latency_ms": latencyMs,
        },
      });
      void trace.flush();
    } catch (error) {
      log("langfuse span failed", { error: describe(error) });
    }
  }
}
