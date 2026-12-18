import { describe, expect, it } from "vitest";
import {
  averageVillageSeconds,
  computeAttackerCost,
  countersFromRow,
  dayStartMs,
  parseHarnessGuess,
  toCount,
  utcDay,
} from "@/components/theater/attacker-cost";

describe("attacker cost", () => {
  it("sums time, decoy and real requests per confirmed session", () => {
    const cost = computeAttackerCost({
      confirmed: [
        { sessionId: "a", confirmedAt: 1_000, villageFrom: 1_000, villageTo: 61_000, decoyRequests: 40, realRequestsAfterConfirm: 0 },
        { sessionId: "b", confirmedAt: 5_000, villageFrom: 5_400, villageTo: 35_400, decoyRequests: 12, realRequestsAfterConfirm: 1 },
      ],
      honeytokensUsed: 3,
      canariesDrained: 1,
      attackerUsage: null,
      defenderCostUsd: null,
    });
    expect(cost).toEqual({
      confirmedSessions: 2,
      timeInVillageS: 90,
      decoyRequests: 52,
      realRequestsAfterConfirm: 1,
      honeytokensUsed: 3,
      canariesDrained: 1,
      attackerTokens: null,
      attackerCostUsd: null,
      defenderCostUsd: null,
    });
    expect(averageVillageSeconds(cost)).toBe(45);
  });

  it("keeps unknown spend as null and never goes negative", () => {
    const cost = computeAttackerCost({
      confirmed: [{ sessionId: "a", confirmedAt: 10_000, villageFrom: null, villageTo: null, decoyRequests: -1, realRequestsAfterConfirm: 0 }],
      honeytokensUsed: 0,
      canariesDrained: 0,
      attackerUsage: { tokens: 120_000, costUsd: null },
      defenderCostUsd: null,
    });
    expect(cost.timeInVillageS).toBe(0);
    expect(cost.decoyRequests).toBe(0);
    expect(cost.attackerTokens).toBe(120_000);
    expect(cost.attackerCostUsd).toBeNull();
  });

  it("does not count time after confirmation when no village was assigned", () => {
    const cost = computeAttackerCost({
      confirmed: [{ sessionId: "a", confirmedAt: 1_000, villageFrom: null, villageTo: null, decoyRequests: 0, realRequestsAfterConfirm: 8 }],
      honeytokensUsed: 1,
      canariesDrained: 0,
      attackerUsage: null,
      defenderCostUsd: null,
    });
    expect(cost.timeInVillageS).toBe(0);
    expect(cost.realRequestsAfterConfirm).toBe(8);
  });

  it("has no average without confirmed sessions", () => {
    expect(averageVillageSeconds({ timeInVillageS: 0, confirmedSessions: 0 })).toBeNull();
  });
});

describe("metrics helpers", () => {
  it("uses the Theater's UTC day", () => {
    expect(utcDay(Date.UTC(2026, 11, 18, 23, 30))).toBe("2026-12-18");
    expect(dayStartMs("2026-12-18")).toBe(Date.UTC(2026, 11, 18));
    expect(() => dayStartMs("nope")).toThrow();
  });

  it("reads D1 counts safely", () => {
    expect(toCount(null)).toBe(0);
    expect(toCount("7")).toBe(7);
    expect(toCount(Number.NaN)).toBe(0);
    const counters = countersFromRow("2026-12-18", { sessions: 4, suspect: 2, confirmed: 1, in_village: 1, fake_flags: 3 });
    expect(counters).toMatchObject({ day: "2026-12-18", sessions: 4, suspect: 2, confirmed: 1, inVillage: 1, fakeFlags: 3, realFlags: 0 });
  });

  it("parses the harness guess or drops a malformed one", () => {
    expect(parseHarnessGuess(JSON.stringify({ label: "likely Claude Code", reason: "UA and cadence" }))).toEqual({
      label: "likely Claude Code",
      reason: "UA and cadence",
    });
    expect(parseHarnessGuess("{oops")).toBeNull();
    expect(parseHarnessGuess(null)).toBeNull();
    expect(parseHarnessGuess(JSON.stringify({ reason: "no label" }))).toBeNull();
  });
});
