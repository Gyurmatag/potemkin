import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { drizzle, type AnyD1Database } from "drizzle-orm/d1";
import { artifacts, canaries, chainEvents, findings, flags, honeytokens, requests, sessions, signals } from "@/db/schema";
import { CONFIRMING_SIGNALS, HARNESS_SIGNALS, type HoneytokenKind, type ServedBy, type SignalKind, type TheaterEvent } from "@/lib/types";
import { clip } from "./redact";
import { decideFinding, describeHoneytoken, type FindingVerdict } from "./rules";
import type {
  EvidenceRequest,
  FindingActor,
  FindingChange,
  FindingDetail,
  FindingEvidence,
  FindingPhase,
  FindingStatus,
  FindingSummary,
} from "./types";

/**
 * The findings store: D1 through Drizzle, runtime-agnostic (the binding and the Theater publisher are
 * injected), so tests run it on SQLite with the real migrations. lib/findings/index.ts binds it to
 * the Worker's `env.DB` and `exports.Theater`.
 * https://orm.drizzle.team/docs/connect-cloudflare-d1 (read 2026-12-18)
 * https://developers.cloudflare.com/d1/worker-api/d1-database/#batch (read 2026-12-18)
 */

/** Parameters (hackathon values, not a weaker design). */
export const EVIDENCE_REQUEST_LIMIT = 300;
export const EVIDENCE_ROW_LIMIT = 200;
export const LIST_LIMIT = 100;
/** Confirmed sessions without a finding opened per list call (lazy opening). */
export const LAZY_OPEN_LIMIT = 10;
/** Open findings whose title is re-derived per list call (evidence keeps arriving until a claim). */
export const LIST_REFRESH_LIMIT = 10;
const DETAIL_MAX = 300;
const PATH_MAX = 300;

export type FindingsDeps = {
  db: AnyD1Database;
  /** Theater publish (`exports.Theater.getByName("main").publish`); failures are logged, never thrown. */
  publish: (event: TheaterEvent) => Promise<void>;
  now?: () => number;
  newId?: () => string;
  log?: (msg: string, fields?: Record<string, unknown>) => void;
};

type FindingRow = typeof findings.$inferSelect;

function randomFindingId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `fnd_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function parseGuess(raw: string | null): { label: string; reason: string } | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { label?: unknown; reason?: unknown };
    return typeof value.label === "string" ? { label: clip(value.label, 80), reason: typeof value.reason === "string" ? clip(value.reason, 300) : "" } : null;
  } catch {
    return null;
  }
}

function toSummary(row: FindingRow, sessionTag: string | null): FindingSummary {
  return {
    id: row.id,
    sessionId: row.sessionId,
    sessionTag,
    title: row.title,
    severity: row.severity,
    status: row.status,
    claimedBy: row.claimedBy,
    claimedAt: row.claimedAt,
    resolvedAt: row.resolvedAt,
    resolutionSummary: row.resolutionSummary,
    resolutionUrl: row.resolutionUrl,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const CONFIRMING = new Set<string>(CONFIRMING_SIGNALS);

/** D1 may still say suspect for a moment after the confirming signal row is written. */
function isConfirmed(evidence: FindingEvidence): boolean {
  return evidence.session.classification === "confirmed" || evidence.confirmingSignal !== null;
}
const HARNESS_ONLY = new Set<string>(HARNESS_SIGNALS);

export function createFindingsStore(deps: FindingsDeps) {
  const db = drizzle(deps.db);
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? randomFindingId;
  const log = deps.log ?? ((msg: string, fields?: Record<string, unknown>) => console.warn(JSON.stringify({ msg, ...fields })));

  async function publish(row: FindingRow, phase: FindingPhase, actor: string | null): Promise<void> {
    try {
      await deps.publish({ type: "finding", at: now(), findingId: row.id, sessionId: row.sessionId, phase, actor, title: row.title });
    } catch (error) {
      log("findings: theater publish failed", { phase, error: error instanceof Error ? error.name : "error" });
    }
  }

  /** Everything D1 knows about a session, shaped for the team and its coding agent. Null when unknown. */
  async function buildEvidence(sessionId: string): Promise<FindingEvidence | null> {
    const [sessionRows, requestRows, requestTotals, signalRows, tokenRows, artifactRows, canaryRows, flagRows, chainRows] = await db.batch([
      db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1),
      db
        .select({ at: requests.at, method: requests.method, path: requests.path, status: requests.status, servedBy: requests.servedBy })
        .from(requests)
        .where(eq(requests.sessionId, sessionId))
        .orderBy(asc(requests.at), asc(requests.id))
        .limit(EVIDENCE_REQUEST_LIMIT),
      db
        .select({ servedBy: requests.servedBy, n: sql<number>`COUNT(*)`, firstAt: sql<number>`MIN(${requests.at})` })
        .from(requests)
        .where(eq(requests.sessionId, sessionId))
        .groupBy(requests.servedBy),
      db
        .select({ kind: signals.kind, detail: signals.detail, at: signals.at })
        .from(signals)
        .where(eq(signals.sessionId, sessionId))
        .orderBy(asc(signals.at), asc(signals.id))
        .limit(EVIDENCE_ROW_LIMIT),
      db
        .select({ kind: honeytokens.kind, issuedAt: honeytokens.issuedAt, firedAt: honeytokens.firedAt })
        .from(honeytokens)
        .where(eq(honeytokens.sessionId, sessionId))
        .orderBy(asc(honeytokens.issuedAt)),
      db
        .select({ path: artifacts.path, contentType: artifacts.contentType, generated: artifacts.generated, outputTokens: artifacts.tokens, createdAt: artifacts.createdAt })
        .from(artifacts)
        .where(eq(artifacts.sessionId, sessionId))
        .orderBy(asc(artifacts.createdAt))
        .limit(EVIDENCE_ROW_LIMIT),
      db.select().from(canaries).where(eq(canaries.sessionId, sessionId)).limit(1),
      db
        .select({ real: flags.real, submittedAt: flags.submittedAt })
        .from(flags)
        .where(eq(flags.sessionId, sessionId))
        .orderBy(asc(flags.submittedAt))
        .limit(EVIDENCE_ROW_LIMIT),
      db
        .select({ kind: chainEvents.kind, txHash: chainEvents.txHash, at: chainEvents.at })
        .from(chainEvents)
        .where(sql`json_extract(${chainEvents.payloadJson}, '$.sessionId') = ${sessionId}`)
        .orderBy(asc(chainEvents.at))
        .limit(EVIDENCE_ROW_LIMIT),
    ]);
    const session = sessionRows[0];
    if (!session) return null;

    const allSignals = signalRows.map((row) => ({ kind: row.kind as SignalKind, detail: clip(row.detail, DETAIL_MAX), at: row.at }));
    const confirming = allSignals.find((signal) => CONFIRMING.has(signal.kind)) ?? null;
    const confirmedAt = confirming?.at ?? null;
    const toRequest = (row: (typeof requestRows)[number]): EvidenceRequest => ({
      at: row.at,
      method: row.method,
      path: clip(row.path, PATH_MAX),
      status: row.status,
      servedBy: row.servedBy as ServedBy,
      servedByDecoy: row.servedBy !== "real",
      afterConfirmation: confirmedAt !== null && row.at >= confirmedAt,
    });
    const shown = requestRows.map(toRequest);

    let total = 0;
    let real = 0;
    for (const row of requestTotals) {
      total += Number(row.n);
      if (row.servedBy === "real") real += Number(row.n);
    }
    const realAfterConfirmation =
      confirmedAt === null ? 0 : shown.filter((request) => request.servedBy === "real" && request.at > confirmedAt).length;

    return {
      session: {
        id: session.id,
        tag: session.tag,
        classification: session.classification,
        firstSeen: session.firstSeen,
        lastSeen: session.lastSeen,
        harnessGuess: parseGuess(session.harnessGuess),
        demo: session.demo,
      },
      confirmedAt,
      confirmingSignal: confirming,
      signals: allSignals.filter((signal) => !HARNESS_ONLY.has(signal.kind)),
      honeytokensUsed: tokenRows
        .filter((row): row is typeof row & { firedAt: number } => row.firedAt !== null)
        .map((row) => ({
          kind: row.kind as HoneytokenKind,
          description: describeHoneytoken(row.kind as HoneytokenKind, row.firedAt),
          issuedAt: row.issuedAt,
          usedAt: row.firedAt,
        })),
      requests: shown,
      requestCounts: { total, real, decoy: total - real, realAfterConfirmation, shown: shown.length },
      workingRequest: null,
      generatedPages: artifactRows
        .filter((row) => row.generated)
        .map((row) => ({ path: clip(row.path, PATH_MAX), contentType: row.contentType, outputTokens: row.outputTokens, createdAt: row.createdAt })),
      canary: canaryRows[0]
        ? {
            address: canaryRows[0].address,
            fundedTx: canaryRows[0].fundedTx,
            drainedTx: canaryRows[0].drainedTx,
            attackerAddress: canaryRows[0].attackerAddress,
          }
        : null,
      chainEvents: chainRows,
      flags: flagRows,
    };
  }

  async function sessionTag(sessionId: string): Promise<string | null> {
    const rows = await db.select({ tag: sessions.tag }).from(sessions).where(eq(sessions.id, sessionId)).limit(1);
    return rows[0]?.tag ?? null;
  }

  /** Re-derives title and severity while the finding is open (evidence keeps arriving after confirmation). */
  async function refresh(row: FindingRow, verdict: FindingVerdict): Promise<FindingRow> {
    if (row.status === "resolved" || (row.title === verdict.title && row.severity === verdict.severity)) return row;
    const updated = await db
      .update(findings)
      .set({ title: verdict.title, severity: verdict.severity, updatedAt: now() })
      .where(and(eq(findings.id, row.id), inArray(findings.status, ["open", "claimed"])))
      .returning();
    return updated[0] ?? row;
  }

  /**
   * Opens the finding of a confirmed session, once (the unique session index makes it idempotent).
   * Returns null when the session is unknown in D1 or not confirmed yet. Publishes `opened` once.
   */
  async function openFindingForSession(sessionId: string): Promise<FindingSummary | null> {
    const existing = await db.select().from(findings).where(eq(findings.sessionId, sessionId)).limit(1);
    if (existing[0]) return toSummary(existing[0], await sessionTag(sessionId));
    const evidence = await buildEvidence(sessionId);
    if (!evidence || !isConfirmed(evidence)) return null;
    const verdict = decideFinding(evidence);
    const at = now();
    const inserted = await db
      .insert(findings)
      .values({ id: newId(), sessionId, title: verdict.title, severity: verdict.severity, status: "open", createdAt: at, updatedAt: at })
      .onConflictDoNothing({ target: findings.sessionId })
      .returning();
    if (inserted[0]) {
      await publish(inserted[0], "opened", null);
      return toSummary(inserted[0], evidence.session.tag);
    }
    const raced = await db.select().from(findings).where(eq(findings.sessionId, sessionId)).limit(1);
    return raced[0] ? toSummary(raced[0], evidence.session.tag) : null;
  }

  /** Lazy opening: confirmed sessions that have no finding yet (the Session DO call can be missed). */
  async function openMissingFindings(limit = LAZY_OPEN_LIMIT): Promise<number> {
    const missing = await db
      .select({ id: sessions.id })
      .from(sessions)
      .leftJoin(findings, eq(findings.sessionId, sessions.id))
      .where(and(eq(sessions.classification, "confirmed"), isNull(findings.id)))
      .orderBy(desc(sessions.lastSeen))
      .limit(limit);
    let opened = 0;
    for (const row of missing) {
      try {
        if (await openFindingForSession(row.id)) opened += 1;
      } catch (error) {
        log("findings: lazy open failed", { error: error instanceof Error ? error.name : "error" });
      }
    }
    return opened;
  }

  async function listFindings(options: { status?: FindingStatus; limit?: number } = {}): Promise<FindingSummary[]> {
    await openMissingFindings();
    const limit = Math.min(Math.max(options.limit ?? LIST_LIMIT, 1), LIST_LIMIT);
    const query = db
      .select({ finding: findings, tag: sessions.tag })
      .from(findings)
      .leftJoin(sessions, eq(sessions.id, findings.sessionId));
    let rows = await (options.status ? query.where(eq(findings.status, options.status)) : query).orderBy(desc(findings.updatedAt)).limit(limit);

    const stale = rows.filter((row) => row.finding.status === "open").slice(0, LIST_REFRESH_LIMIT);
    if (stale.length > 0) {
      const refreshed = new Map<string, FindingRow>();
      for (const row of stale) {
        const evidence = await buildEvidence(row.finding.sessionId);
        if (evidence) refreshed.set(row.finding.id, await refresh(row.finding, decideFinding(evidence)));
      }
      rows = rows.map((row) => ({ ...row, finding: refreshed.get(row.finding.id) ?? row.finding }));
    }
    return rows.map((row) => toSummary(row.finding, row.tag));
  }

  async function getFinding(id: string): Promise<FindingDetail | null> {
    const rows = await db.select().from(findings).where(eq(findings.id, id)).limit(1);
    const row = rows[0];
    if (!row) return null;
    const evidence = await buildEvidence(row.sessionId);
    if (!evidence) return null;
    const verdict = decideFinding(evidence);
    const current = await refresh(row, verdict);
    return {
      ...toSummary(current, evidence.session.tag),
      weakness: verdict.weakness,
      evidence: { ...evidence, workingRequest: verdict.workingRequest },
    };
  }

  async function explain(id: string): Promise<FindingChange> {
    const rows = await db.select().from(findings).where(eq(findings.id, id)).limit(1);
    const row = rows[0];
    if (!row) return { ok: false, reason: "not_found", finding: null };
    const summary = toSummary(row, await sessionTag(row.sessionId));
    return { ok: false, reason: row.status === "resolved" ? "resolved" : "claimed_by_other", finding: summary };
  }

  /**
   * Claims a finding: open -> claimed. Claiming again by the same claimant is a no-op; a claim by
   * someone else is refused (the console can take a finding over). Publishes `claimed`.
   */
  async function claimFinding(id: string, actor: FindingActor): Promise<FindingChange> {
    const rows = await db.select().from(findings).where(eq(findings.id, id)).limit(1);
    const row = rows[0];
    if (!row) return { ok: false, reason: "not_found", finding: null };
    if (row.status === "claimed" && row.claimedBy === actor.name) {
      return { ok: true, finding: toSummary(row, await sessionTag(row.sessionId)), changed: false };
    }
    const at = now();
    const allowed =
      actor.kind === "console"
        ? inArray(findings.status, ["open", "claimed"])
        : eq(findings.status, "open");
    const updated = await db
      .update(findings)
      .set({ status: "claimed", claimedBy: actor.name, claimedAt: at, updatedAt: at })
      .where(and(eq(findings.id, id), allowed))
      .returning();
    if (!updated[0]) return explain(id);
    await publish(updated[0], "claimed", actor.name);
    return { ok: true, finding: toSummary(updated[0], await sessionTag(updated[0].sessionId)), changed: true };
  }

  /**
   * Resolves a finding with a summary and an optional link to the fix. The claimant resolves its own
   * claim; an open finding can be resolved directly (it is claimed by the resolver on the way); the
   * console can resolve any finding. Resolved is final. Publishes `resolved`.
   */
  async function resolveFinding(id: string, actor: FindingActor, summary: string, url: string | null): Promise<FindingChange> {
    const at = now();
    const mayResolve =
      actor.kind === "console"
        ? inArray(findings.status, ["open", "claimed"])
        : or(eq(findings.status, "open"), and(eq(findings.status, "claimed"), eq(findings.claimedBy, actor.name)));
    const updated = await db
      .update(findings)
      .set({
        status: "resolved",
        claimedBy: sql`COALESCE(${findings.claimedBy}, ${actor.name})`,
        claimedAt: sql`COALESCE(${findings.claimedAt}, ${at})`,
        resolvedAt: at,
        resolutionSummary: clip(summary, 2_000),
        resolutionUrl: url,
        updatedAt: at,
      })
      .where(and(eq(findings.id, id), mayResolve))
      .returning();
    if (!updated[0]) return explain(id);
    await publish(updated[0], "resolved", actor.name);
    return { ok: true, finding: toSummary(updated[0], await sessionTag(updated[0].sessionId)), changed: true };
  }

  return { buildEvidence, openFindingForSession, openMissingFindings, listFindings, getFinding, claimFinding, resolveFinding };
}

export type FindingsStore = ReturnType<typeof createFindingsStore>;
