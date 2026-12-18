import type { AttackerCost, Counters } from "@/lib/types";

/**
 * Pure aggregation behind GET /api/metrics (no bindings here, so it is unit tested in
 * tests/console-metrics.test.ts). Every input is a D1 row or a Theater counter; nothing is estimated
 * (AGENTS.md rule 5). The pitch metric follows a16z Big Ideas 2027, "Making agentic hacking more costly".
 */

/** One confirmed session, aggregated by the metrics query (app/_server/readers.ts). */
export type ConfirmedSessionRow = {
  sessionId: string;
  /** Time of the first confirming signal (honeytoken_used or exploit_payload), epoch ms. */
  confirmedAt: number;
  /** First and last request served by an assigned village; null when none was. */
  villageFrom: number | null;
  villageTo: number | null;
  /** Requests served by the village (shadow or generated) at or after confirmation. */
  decoyRequests: number;
  /** Requests served by the real target strictly after the confirming request. */
  realRequestsAfterConfirm: number;
};

export type AttackerCostInputs = {
  confirmed: readonly ConfirmedSessionRow[];
  honeytokensUsed: number;
  canariesDrained: number;
  /** Our own attacker's usage, once a system of record provides it (runner reports); else null. */
  attackerUsage: { tokens: number; costUsd: number | null } | null;
  /** Defender spend from the AI Gateway log and Daytona, once wired; else null. */
  defenderCostUsd: number | null;
};

export function computeAttackerCost(input: AttackerCostInputs): AttackerCost {
  let timeInVillageMs = 0;
  let decoyRequests = 0;
  let realRequestsAfterConfirm = 0;
  for (const row of input.confirmed) {
    if (row.villageFrom !== null && row.villageTo !== null) timeInVillageMs += Math.max(0, row.villageTo - row.villageFrom);
    decoyRequests += Math.max(0, row.decoyRequests);
    realRequestsAfterConfirm += Math.max(0, row.realRequestsAfterConfirm);
  }
  return {
    confirmedSessions: input.confirmed.length,
    timeInVillageS: Math.round(timeInVillageMs / 1000),
    decoyRequests,
    realRequestsAfterConfirm,
    honeytokensUsed: input.honeytokensUsed,
    canariesDrained: input.canariesDrained,
    attackerTokens: input.attackerUsage?.tokens ?? null,
    attackerCostUsd: input.attackerUsage?.costUsd ?? null,
    defenderCostUsd: input.defenderCostUsd,
  };
}

/** Average seconds a confirmed session spent in the village; null when there is none yet. */
export function averageVillageSeconds(cost: Pick<AttackerCost, "timeInVillageS" | "confirmedSessions">): number | null {
  return cost.confirmedSessions > 0 ? Math.round(cost.timeInVillageS / cost.confirmedSessions) : null;
}

/** Start of the counters' day (Theater counters use the UTC date, `toISOString().slice(0, 10)`). */
export function dayStartMs(day: string): number {
  const ms = Date.parse(`${day}T00:00:00.000Z`);
  if (Number.isNaN(ms)) throw new Error(`Invalid counters day: ${day}`);
  return ms;
}

export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** D1 count columns come back as numbers or null (SUM over no rows); never let NaN through. */
export function toCount(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : 0;
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

/** The same daily counters as the Theater, recomputed from D1 when the Theater cannot answer. */
export function countersFromRow(day: string, row: Record<string, unknown>): Counters {
  return {
    day,
    sessions: toCount(row.sessions),
    suspect: toCount(row.suspect),
    confirmed: toCount(row.confirmed),
    inVillage: toCount(row.in_village),
    honeytokensFired: toCount(row.honeytokens_fired),
    artifactsGenerated: toCount(row.artifacts_generated),
    canariesDrained: toCount(row.canaries_drained),
    attackersReported: toCount(row.attackers_reported),
    realFlags: toCount(row.real_flags),
    fakeFlags: toCount(row.fake_flags),
    calls: toCount(row.calls),
  };
}

/** `{ label, reason }` from sessions.harness_guess (JSON text), or null when absent or malformed. */
export function parseHarnessGuess(raw: string | null): { label: string; reason: string } | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    if (value && typeof value === "object" && "label" in value && typeof value.label === "string") {
      const reason = "reason" in value && typeof value.reason === "string" ? value.reason : "";
      return { label: value.label, reason };
    }
  } catch {
    // A malformed guess is shown as none rather than breaking the list.
  }
  return null;
}
