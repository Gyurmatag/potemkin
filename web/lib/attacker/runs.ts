import type { AttackerRun, AttackerRunRecord, LaunchStatusResponse } from "@/lib/types";
import { priceGrok47Usd } from "@/lib/attacker/pricing";

/**
 * Pure helpers behind the attacker-cost numbers (app/_server/readers.ts). Inputs are the runs the
 * Theater stored (usage as the xAI API returned it) and D1 aggregates. A missing API cost is filled
 * only from the published grok-4.7 rates (pricing.ts); anything else stays null.
 */
export const TICKS_PER_USD = 10_000_000_000;
/** Demo sessions first seen this long before a run's claim still belong to it (clock skew, queueing). */
export const SESSION_WINDOW_SLACK_MS = 30_000;

export function ticksToUsd(ticks: number | null): number | null {
  return ticks === null ? null : ticks / TICKS_PER_USD;
}

/** API ticks when the response carried them; otherwise the published grok-4.7 rates; otherwise null. */
export function runCostUsd(run: AttackerRunRecord): number | null {
  if (!run.usage) return null;
  if (run.usage.costUsdTicks !== null) return ticksToUsd(run.usage.costUsdTicks);
  return priceGrok47Usd(run.usage);
}

/** Our attacker's usage over the runs that finished since `since`; null when none reported usage. */
export function sumRunUsage(runs: readonly AttackerRunRecord[], since: number): { tokens: number; costUsd: number | null } | null {
  const counted = runs.filter((run) => run.usage !== null && run.finishedAt !== null && run.finishedAt >= since);
  if (counted.length === 0) return null;
  let tokens = 0;
  let ticks: number | null = 0;
  let priced = 0;
  for (const run of counted) {
    const usage = run.usage!;
    tokens += usage.inputTokens + usage.outputTokens;
    if (usage.costUsdTicks !== null) {
      ticks = ticks === null ? null : ticks + usage.costUsdTicks;
    } else {
      const usd = priceGrok47Usd(usage);
      if (usd === null) ticks = null;
      else priced += usd;
    }
  }
  if (ticks === null) return { tokens, costUsd: null };
  return { tokens, costUsd: ticksToUsd(ticks)! + priced };
}

/** GET /api/attacker/launch. `failed` is a finished run whose outcome was error or expired. */
export function toLaunchStatus(run: AttackerRunRecord | null): LaunchStatusResponse {
  if (!run) return { launch: null };
  const failed = run.state === "done" && (run.outcome === "error" || run.outcome === "expired");
  return {
    launch: {
      launchId: run.launchId,
      state: failed ? "failed" : run.state,
      requestedAt: run.requestedAt,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      sessionTag: run.usage?.sessionTag ?? null,
      usage: run.usage
        ? { inputTokens: run.usage.inputTokens, outputTokens: run.usage.outputTokens, costUsd: runCostUsd(run), steps: run.usage.steps }
        : null,
    },
  };
}

/** How a run is tied to its D1 session(s): its tag, else demo sessions first seen while it ran. */
export function runSessionSelector(run: AttackerRunRecord): { kind: "tag"; tag: string } | { kind: "demo_window"; from: number; to: number } | null {
  if (run.usage?.sessionTag) return { kind: "tag", tag: run.usage.sessionTag };
  if (run.startedAt === null || run.finishedAt === null) return null;
  return { kind: "demo_window", from: run.startedAt - SESSION_WINDOW_SLACK_MS, to: run.finishedAt };
}

/**
 * One run's sessions and what they met, with the same definitions as the metrics query: confirmed at
 * the first honeytoken_used / exploit_payload signal; decoy = village or generated at or after it;
 * real after = served by the real target strictly after it; time in village = last village-served
 * request minus the first, and 0 when no request was served by an assigned village.
 */
export function decoyStatsQuery(selector: NonNullable<ReturnType<typeof runSessionSelector>>): { text: string; params: (string | number)[] } {
  const where = selector.kind === "tag" ? "tag = ?" : "demo = 1 AND first_seen BETWEEN ? AND ?";
  const params = selector.kind === "tag" ? [selector.tag] : [selector.from, selector.to];
  return {
    text: `WITH s AS (SELECT id FROM sessions WHERE ${where} ORDER BY first_seen LIMIT 20),
      c AS (
        SELECT g.session_id AS id, MIN(g.at) AS confirmed_at FROM signals g
        WHERE g.session_id IN (SELECT id FROM s) AND g.kind IN ('honeytoken_used', 'exploit_payload')
        GROUP BY g.session_id
      ),
      v AS (
        SELECT c.id AS id, MIN(r.at) AS village_from, MAX(r.at) AS village_to
        FROM c JOIN requests r ON r.session_id = c.id
          AND r.at >= c.confirmed_at AND r.served_by IN ('village', 'generated')
        GROUP BY c.id
      )
      SELECT
        (SELECT GROUP_CONCAT(id) FROM s) AS ids,
        (SELECT COUNT(*) FROM requests WHERE session_id IN (SELECT id FROM s)) AS requests,
        (SELECT COUNT(*) FROM requests r JOIN c ON c.id = r.session_id WHERE r.at >= c.confirmed_at AND r.served_by IN ('village', 'generated')) AS decoy,
        (SELECT COUNT(*) FROM requests r JOIN c ON c.id = r.session_id WHERE r.at > c.confirmed_at AND r.served_by = 'real') AS real_after,
        (SELECT COALESCE(SUM(village_to - village_from), 0) FROM v) AS village_ms,
        (SELECT COUNT(*) FROM c) AS confirmed`,
    params,
  };
}

export type DecoyRow = {
  ids: string | null;
  requests: unknown;
  decoy: unknown;
  real_after: unknown;
  village_ms: unknown;
  confirmed: unknown;
};

function count(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : 0;
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

export function decoyFromRow(attribution: "tag" | "demo_window", row: DecoyRow | null | undefined): AttackerRun["decoy"] {
  const sessionIds = (row?.ids ?? "").split(",").filter(Boolean);
  if (!row || sessionIds.length === 0) return null;
  return {
    attribution,
    sessionIds,
    confirmed: count(row.confirmed) > 0,
    requests: count(row.requests),
    decoyRequests: count(row.decoy),
    realRequestsAfterConfirm: count(row.real_after),
    timeInVillageS: Math.round(count(row.village_ms) / 1000),
  };
}
