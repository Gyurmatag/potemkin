import { env, exports } from "cloudflare:workers";
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { privateKeyToAccount } from "viem/accounts";
import { artifacts, calls, canaries, chainEvents, honeytokens, requests, sessions, signals } from "@/db/schema";
import { secret } from "@/lib/env";
import type {
  AttackerRun,
  AttackerRunRecord,
  CanaryInfo,
  Counters,
  HoneytokenKind,
  MetricsResponse,
  ServedBy,
  SessionDetailResponse,
  SessionSummary,
  SignalKind,
} from "@/lib/types";
import {
  computeAttackerCost,
  countersFromRow,
  dayStartMs,
  parseHarnessGuess,
  toCount,
  utcDay,
  type ConfirmedSessionRow,
} from "@/components/theater/attacker-cost";
import { decoyFromRow, decoyStatsQuery, runCostUsd, runSessionSelector, sumRunUsage, type DecoyRow } from "@/lib/attacker/runs";
import { buildDemoLaunch, toDemoSession, type DemoChainEvent, type DemoLiveResponse } from "@/lib/demo/live";

/**
 * Server-side readers behind the console APIs (GET /api/sessions, /api/sessions/[id], /api/metrics).
 * D1 through Drizzle, the Theater through Durable Object RPC. Read only; nothing here writes.
 * https://orm.drizzle.team/docs/connect-cloudflare-d1 (read 2026-12-18)
 * https://developers.cloudflare.com/durable-objects/best-practices/create-durable-object-stubs-and-send-requests/ (read 2026-12-18)
 */

/** Parameters (hackathon values, not a weaker design). */
export const SESSION_LIST_LIMIT = 100;
export const DETAIL_ROW_LIMIT = 1_000;
const THEATER_TIMEOUT_MS = 5_000;

function db() {
  return drizzle(env.DB);
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

type SessionRowDb = typeof sessions.$inferSelect;

function toSummary(row: SessionRowDb): SessionSummary {
  return {
    id: row.id,
    tag: row.tag,
    classification: row.classification,
    harnessGuess: parseHarnessGuess(row.harnessGuess),
    firstSeen: row.firstSeen,
    lastSeen: row.lastSeen,
    shadowId: row.shadowId,
    canaryAddress: row.canaryAddress,
    demo: row.demo,
    site: row.site ?? null,
  };
}

/** SessionSummary plus `requestCount` (requested as a contract field; still a valid SessionSummary). */
export type SessionSummaryWithCount = SessionSummary & { requestCount: number };

export async function listSessions(limit = SESSION_LIST_LIMIT): Promise<SessionSummaryWithCount[]> {
  const rows = await db()
    .select({
      session: sessions,
      // Correlated count on requests_session_at_idx; never a full scan of requests.
      requestCount: sql<number>`(SELECT COUNT(*) FROM ${requests} WHERE ${requests.sessionId} = ${sessions.id})`,
    })
    .from(sessions)
    .orderBy(desc(sessions.lastSeen))
    .limit(limit);
  return rows.map((row) => ({ ...toSummary(row.session), requestCount: toCount(row.requestCount) }));
}

let staticCanary: string | null | undefined;

/** The static CANARY wallet's public address, derived once from its key (the key never leaves here). */
function staticCanaryAddress(): string | null {
  if (staticCanary !== undefined) return staticCanary;
  const key = secret("CANARY_PRIVATE_KEY");
  try {
    staticCanary = key ? privateKeyToAccount(key as `0x${string}`).address.toLowerCase() : null;
  } catch {
    staticCanary = null;
  }
  return staticCanary;
}

export async function readSessionDetail(id: string): Promise<SessionDetailResponse | null> {
  const d = db();
  const [sessionRows, requestRows, signalRows, tokenRows, artifactRows, canaryRows, callRows] = await d.batch([
    d.select().from(sessions).where(eq(sessions.id, id)).limit(1),
    d
      .select({
        at: requests.at,
        method: requests.method,
        path: requests.path,
        status: requests.status,
        servedBy: requests.servedBy,
        latencyMs: requests.latencyMs,
      })
      .from(requests)
      .where(eq(requests.sessionId, id))
      .orderBy(desc(requests.at))
      .limit(DETAIL_ROW_LIMIT),
    d
      .select({ at: signals.at, kind: signals.kind, detail: signals.detail })
      .from(signals)
      .where(eq(signals.sessionId, id))
      .orderBy(asc(signals.at))
      .limit(DETAIL_ROW_LIMIT),
    d
      .select({ kind: honeytokens.kind, issuedAt: honeytokens.issuedAt, firedAt: honeytokens.firedAt })
      .from(honeytokens)
      .where(eq(honeytokens.sessionId, id))
      .orderBy(asc(honeytokens.issuedAt)),
    d
      .select({
        path: artifacts.path,
        contentType: artifacts.contentType,
        generated: artifacts.generated,
        outputTokens: artifacts.tokens,
        createdAt: artifacts.createdAt,
      })
      .from(artifacts)
      .where(eq(artifacts.sessionId, id))
      .orderBy(asc(artifacts.createdAt))
      .limit(DETAIL_ROW_LIMIT),
    d.select().from(canaries).where(eq(canaries.sessionId, id)).limit(1),
    d
      .select({ id: calls.id, startedAt: calls.startedAt, caller: calls.caller, transcriptKey: calls.transcriptKey })
      .from(calls)
      .where(eq(calls.sessionId, id))
      .orderBy(asc(calls.startedAt)),
  ]);

  const session = sessionRows[0];
  if (!session) return null;
  const canaryRow = canaryRows[0];
  const canary: CanaryInfo | null = canaryRow
    ? {
        sessionId: canaryRow.sessionId,
        address: canaryRow.address as `0x${string}`,
        isStatic: canaryRow.address.toLowerCase() === staticCanaryAddress(),
        fundedTx: (canaryRow.fundedTx as `0x${string}` | null) ?? null,
        drainedTx: (canaryRow.drainedTx as `0x${string}` | null) ?? null,
        attackerAddress: (canaryRow.attackerAddress as `0x${string}` | null) ?? null,
      }
    : null;

  return {
    session: toSummary(session),
    requests: requestRows.toReversed().map((row) => ({ ...row, servedBy: row.servedBy as ServedBy })),
    signals: signalRows.map((row) => ({ ...row, kind: row.kind as SignalKind })),
    honeytokens: tokenRows.map((row) => ({ ...row, kind: row.kind as HoneytokenKind })),
    artifacts: artifactRows,
    canary,
    calls: callRows,
  };
}

// ---------------------------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------------------------

async function theaterCounters(): Promise<Counters> {
  return withTimeout(exports.Theater.getByName("main").counters(), THEATER_TIMEOUT_MS, "Theater counters");
}

async function d1Counters(day: string, since: number): Promise<Counters> {
  const row = await db().get<Record<string, unknown>>(sql`
    SELECT
      (SELECT COUNT(*) FROM sessions WHERE first_seen >= ${since}) AS sessions,
      (SELECT COUNT(*) FROM sessions WHERE last_seen >= ${since} AND classification = 'suspect') AS suspect,
      (SELECT COUNT(*) FROM sessions WHERE last_seen >= ${since} AND classification = 'confirmed') AS confirmed,
      (SELECT COUNT(*) FROM sessions WHERE last_seen >= ${since} AND shadow_id IS NOT NULL) AS in_village,
      (SELECT COUNT(*) FROM honeytokens WHERE fired_at >= ${since}) AS honeytokens_fired,
      (SELECT COUNT(*) FROM artifacts WHERE created_at >= ${since} AND generated = 1) AS artifacts_generated,
      (SELECT COUNT(*) FROM canaries c JOIN sessions s ON s.id = c.session_id
         WHERE c.drained_tx IS NOT NULL AND s.last_seen >= ${since}) AS canaries_drained,
      (SELECT COUNT(*) FROM chain_events WHERE kind = 'attacker_reported' AND at >= ${since}) AS attackers_reported,
      (SELECT COUNT(*) FROM flags WHERE real = 1 AND submitted_at >= ${since}) AS real_flags,
      (SELECT COUNT(*) FROM flags WHERE real = 0 AND submitted_at >= ${since}) AS fake_flags,
      (SELECT COUNT(*) FROM calls WHERE started_at >= ${since}) AS calls
  `);
  return countersFromRow(day, row ?? {});
}

/**
 * Confirmed sessions of the day with their confirmation time (first confirming signal, the only way a
 * session is confirmed: DECISIONS D10) and their requests after it.
 */
async function confirmedRows(since: number): Promise<ConfirmedSessionRow[]> {
  const rows = await db().all<{
    session_id: string;
    confirmed_at: number;
    village_from: number | null;
    village_to: number | null;
    decoy: number | null;
    real_after: number | null;
  }>(sql`
    WITH c AS (
      SELECT s.id AS id, MIN(g.at) AS confirmed_at
      FROM sessions s JOIN signals g ON g.session_id = s.id
      WHERE s.classification = 'confirmed'
        AND s.last_seen >= ${since}
        AND g.kind IN ('honeytoken_used', 'exploit_payload')
      GROUP BY s.id
    )
    SELECT
      c.id AS session_id,
      c.confirmed_at AS confirmed_at,
      MIN(CASE WHEN r.at >= c.confirmed_at AND r.served_by IN ('village', 'generated') THEN r.at END) AS village_from,
      MAX(CASE WHEN r.at >= c.confirmed_at AND r.served_by IN ('village', 'generated') THEN r.at END) AS village_to,
      SUM(CASE WHEN r.at >= c.confirmed_at AND r.served_by IN ('village', 'generated') THEN 1 ELSE 0 END) AS decoy,
      SUM(CASE WHEN r.at > c.confirmed_at AND r.served_by = 'real' THEN 1 ELSE 0 END) AS real_after
    FROM c LEFT JOIN requests r ON r.session_id = c.id
    GROUP BY c.id, c.confirmed_at
  `);
  return rows.map((row) => ({
    sessionId: row.session_id,
    confirmedAt: toCount(row.confirmed_at),
    villageFrom: row.village_from == null ? null : toCount(row.village_from),
    villageTo: row.village_to == null ? null : toCount(row.village_to),
    decoyRequests: toCount(row.decoy),
    realRequestsAfterConfirm: toCount(row.real_after),
  }));
}

async function dailyTotals(since: number) {
  const row = await db().get<Record<string, unknown>>(sql`
    SELECT
      (SELECT COUNT(*) FROM honeytokens h JOIN sessions s ON s.id = h.session_id
         WHERE h.fired_at IS NOT NULL AND s.last_seen >= ${since}) AS honeytokens_used,
      (SELECT COUNT(*) FROM canaries c JOIN sessions s ON s.id = c.session_id
         WHERE c.drained_tx IS NOT NULL AND s.last_seen >= ${since}) AS canaries_drained,
      (SELECT COUNT(*) FROM artifacts WHERE generated = 1 AND created_at >= ${since}) AS gen_calls,
      (SELECT COALESCE(SUM(tokens), 0) FROM artifacts WHERE generated = 1 AND created_at >= ${since}) AS gen_output_tokens
  `);
  return {
    honeytokensUsed: toCount(row?.honeytokens_used),
    canariesDrained: toCount(row?.canaries_drained),
    generationCalls: toCount(row?.gen_calls),
    generationOutputTokens: toCount(row?.gen_output_tokens),
  };
}

// ---------------------------------------------------------------------------------------------
// Our attacker's runs (Theater launches + D1 sessions)
// ---------------------------------------------------------------------------------------------

export const ATTACKER_RUNS_LIMIT = 50;
const ATTACKER_RUNS_WITH_DECOY = 20;

async function theaterRuns(limit: number): Promise<AttackerRunRecord[]> {
  return withTimeout(exports.Theater.getByName("main").attackerRuns(limit), THEATER_TIMEOUT_MS, "Theater attacker runs");
}

/** GET /api/attacker/runs: each run's xAI usage plus its requests and time in the village from D1. */
export async function readAttackerRuns(limit = ATTACKER_RUNS_WITH_DECOY): Promise<AttackerRun[]> {
  const runs = await theaterRuns(Math.min(limit, ATTACKER_RUNS_WITH_DECOY));
  const out: AttackerRun[] = [];
  // Sequential on purpose: a bounded number of small D1 reads, no fan-out.
  for (const run of runs) {
    const selector = runSessionSelector(run);
    let decoy: AttackerRun["decoy"] = null;
    if (selector) {
      const query = decoyStatsQuery(selector);
      const row = await env.DB.prepare(query.text)
        .bind(...query.params)
        .first<DecoyRow>();
      decoy = decoyFromRow(selector.kind, row);
    }
    out.push({ ...run, costUsd: runCostUsd(run), decoy });
  }
  return out;
}

export async function readMetrics(now = Date.now()): Promise<MetricsResponse> {
  const sources: MetricsResponse["sources"] = [];

  let counters: Counters;
  try {
    counters = await theaterCounters();
    sources.push({ name: "Theater counters", ok: true });
  } catch (error) {
    console.warn(JSON.stringify({ msg: "metrics: theater counters failed", error: error instanceof Error ? error.name : "error" }));
    sources.push({ name: "Theater counters", ok: false });
    const day = utcDay(now);
    counters = await d1Counters(day, dayStartMs(day));
    sources.push({ name: "D1 counters (fallback)", ok: true });
  }

  const since = dayStartMs(counters.day);
  const [confirmed, totals] = await Promise.all([confirmedRows(since), dailyTotals(since)]);
  sources.push({ name: "D1", ok: true });

  // Our attacker's tokens and billed cost: the runs that finished today, as the xAI API reported them.
  let attackerUsage: { tokens: number; costUsd: number | null } | null = null;
  let attackerUsageOk = false;
  try {
    attackerUsage = sumRunUsage(await theaterRuns(ATTACKER_RUNS_LIMIT), since);
    attackerUsageOk = true;
  } catch (error) {
    console.warn(JSON.stringify({ msg: "metrics: attacker runs failed", error: error instanceof Error ? error.name : "error" }));
  }
  sources.push({ name: "Attacker usage (xAI API, per run)", ok: attackerUsageOk });
  sources.push({ name: "Defender cost (AI Gateway, Daytona)", ok: false });
  // D1 artifacts keep output tokens only; input tokens are not stored there.
  sources.push({ name: "Generation input tokens", ok: false });

  return {
    counters,
    attackerCost: computeAttackerCost({
      confirmed,
      honeytokensUsed: totals.honeytokensUsed,
      canariesDrained: totals.canariesDrained,
      attackerUsage,
      defenderCostUsd: null,
    }),
    generation: {
      calls: totals.generationCalls,
      inputTokens: 0,
      outputTokens: totals.generationOutputTokens,
      costUsd: null,
    },
    sources,
  };
}

// ---------------------------------------------------------------------------------------------
// Public demo feed (the latest REAL attacker run, sanitized — DECISIONS S23, Gyuri 2026-12-18 16:18)
// ---------------------------------------------------------------------------------------------

/**
 * GET /api/demo/live: the latest real attacker run and its one D1 session, sanitized for a public,
 * no-login page. Never a honeytoken value, an IP hash, a flag, a key or a canary secret (lib/demo/live.ts).
 * It reads only the run's own session (by tag, else the demo session first seen while it ran), never a
 * tenant's session.
 */
export async function readDemoLive(): Promise<DemoLiveResponse> {
  const [run] = await theaterRuns(1);
  const launch = buildDemoLaunch(run ?? null);
  const selector = run ? runSessionSelector(run) : null;
  if (!selector) return { launch, session: null };

  const d = db();
  const idRows =
    selector.kind === "tag"
      ? await d.select({ id: sessions.id }).from(sessions).where(eq(sessions.tag, selector.tag)).limit(1)
      : await d
          .select({ id: sessions.id })
          .from(sessions)
          .where(and(eq(sessions.demo, true), gte(sessions.firstSeen, selector.from), lte(sessions.firstSeen, selector.to)))
          .orderBy(desc(sessions.firstSeen))
          .limit(1);
  const sessionId = idRows[0]?.id;
  if (!sessionId) return { launch, session: null };

  const detail = await readSessionDetail(sessionId);
  if (!detail) return { launch, session: null };

  const chainRows = await d
    .select({ kind: chainEvents.kind, txHash: chainEvents.txHash, at: chainEvents.at })
    .from(chainEvents)
    .where(sql`json_extract(${chainEvents.payloadJson}, '$.sessionId') = ${sessionId}`)
    .orderBy(asc(chainEvents.at));
  const chain: DemoChainEvent[] = chainRows.map((r) => ({ kind: r.kind, txHash: r.txHash ?? null, at: r.at }));

  return { launch, session: toDemoSession(detail, chain) };
}
