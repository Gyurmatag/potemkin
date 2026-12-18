import { describe, expect, it } from "vitest";
import { containmentIndex, containmentOf, furthestStage } from "@/components/theater/containment";
import { findingItems, liveItems, mergeTimeline, type SessionRow } from "@/components/theater/model";
import { filterDemo, filterSessions } from "@/components/theater/session-list";
import type { FindingSummary } from "@/lib/findings/types";
import type { TheaterEvent } from "@/lib/types";

const session = (patch: Partial<SessionRow>): SessionRow => ({
  id: "s1",
  tag: "k3x9q2ab",
  classification: "normal",
  harnessGuess: null,
  firstSeen: 1,
  lastSeen: 2,
  shadowId: null,
  canaryAddress: null,
  demo: false,
  ...patch,
});

const finding = (patch: Partial<FindingSummary>): FindingSummary => ({
  id: "fnd_0123456789ab",
  sessionId: "s1",
  sessionTag: "k3x9q2ab",
  title: "SQL injection attempt on GET /api/v1/invoices",
  severity: "medium",
  status: "open",
  claimedBy: null,
  claimedAt: null,
  resolvedAt: null,
  resolutionSummary: null,
  resolutionUrl: null,
  createdAt: 1_000,
  updatedAt: 1_000,
  ...patch,
});

describe("containment stages", () => {
  it("follows the session row: suspect, confirmed, then the village only with a shadow", () => {
    const index = containmentIndex([]);
    expect(furthestStage(containmentOf(session({}), index))).toBeNull();
    expect(furthestStage(containmentOf(session({ classification: "suspect" }), index))).toBe("suspect");
    const confirmed = containmentOf(session({ classification: "confirmed" }), index);
    expect(confirmed).toMatchObject({ suspect: true, confirmed: true, village: false });
    expect(containmentOf(session({ classification: "confirmed", shadowId: "sbx-1" }), index).village).toBe(true);
  });

  it("takes canary and chain stages from the stream only, matching a report by the drainer's address", () => {
    const events: TheaterEvent[] = [
      { type: "canary", at: 5, sessionId: "s1", phase: "drained", address: "0xCANARY", txHash: "0xt1", attacker: "0xDRAINER" },
      { type: "chain", at: 6, kind: "attacker_reported", txHash: "0xt2", detail: "reported 0xdrainer to the ThreatLedger" },
    ];
    const row = session({ classification: "confirmed", shadowId: "sbx-1" });
    expect(containmentOf(row, containmentIndex(events))).toMatchObject({ canary: true, reported: true });
    expect(containmentOf(session({ id: "s2", tag: "other", classification: "confirmed" }), containmentIndex(events))).toMatchObject({
      canary: false,
      reported: false,
    });
  });
});

describe("finding events on the timeline", () => {
  it("turns a finding into opened, claimed and resolved items at the recorded times", () => {
    const items = findingItems([finding({ status: "resolved", claimedBy: "grok-build", claimedAt: 2_000, resolvedAt: 3_000 })], "s1");
    expect(items.map((item) => [item.kind === "finding" && item.phase, item.at])).toEqual([
      ["opened", 1_000],
      ["claimed", 2_000],
      ["resolved", 3_000],
    ]);
    expect(findingItems([finding({})], "s2")).toEqual([]);
  });

  it("keeps one row per step when the stream reports the same step", () => {
    const live: TheaterEvent[] = [
      { type: "finding", at: 2_050, findingId: "fnd_0123456789ab", sessionId: "s1", phase: "claimed", actor: "grok-build", title: "t" },
    ];
    const merged = mergeTimeline(
      findingItems([finding({ status: "claimed", claimedBy: "grok-build", claimedAt: 2_000 })], "s1"),
      liveItems(live, "s1", () => false),
    );
    expect(merged.filter((item) => item.kind === "finding").map((item) => `${item.kind === "finding" ? item.phase : ""}:${item.source}`)).toEqual([
      "opened:record",
      "claimed:live",
    ]);
  });
});

describe("session filters", () => {
  const rows = [session({ id: "a", demo: true, classification: "confirmed" }), session({ id: "b" }), session({ id: "c", classification: "suspect" })];

  it("shows, hides or isolates our attacker's sessions by the demo flag", () => {
    expect(filterDemo(rows, "all").map((row) => row.id)).toEqual(["a", "b", "c"]);
    expect(filterDemo(rows, "hide").map((row) => row.id)).toEqual(["b", "c"]);
    expect(filterDemo(rows, "only").map((row) => row.id)).toEqual(["a"]);
  });

  it("combines with the status filter", () => {
    expect(filterSessions(filterDemo(rows, "hide"), "flagged").map((row) => row.id)).toEqual(["c"]);
    expect(filterSessions(rows, "confirmed").map((row) => row.id)).toEqual(["a"]);
  });
});
