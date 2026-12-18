import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MetricsRow } from "@/components/theater/metrics-row";
import type { TimelineItem } from "@/components/theater/model";
import { SessionList } from "@/components/theater/session-list";
import { TimelineRow } from "@/components/theater/timeline-row";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Counters, MetricsResponse } from "@/lib/types";

const counters: Counters = {
  day: "2026-12-18",
  sessions: 12,
  suspect: 3,
  confirmed: 2,
  inVillage: 2,
  honeytokensFired: 2,
  artifactsGenerated: 9,
  canariesDrained: 1,
  attackersReported: 1,
  realFlags: 0,
  fakeFlags: 4,
  calls: 0,
};

const metrics: MetricsResponse = {
  counters,
  attackerCost: {
    confirmedSessions: 2,
    timeInVillageS: 252,
    decoyRequests: 61,
    realRequestsAfterConfirm: 0,
    honeytokensUsed: 2,
    canariesDrained: 1,
    attackerTokens: null,
    attackerCostUsd: null,
    defenderCostUsd: null,
  },
  generation: { calls: 9, inputTokens: 0, outputTokens: 7_200, costUsd: null },
  sources: [],
};

describe("console components render", () => {
  it("shows the attacker cost first, unknown spend as Unknown, the real flag untouched", () => {
    const html = renderToStaticMarkup(createElement(MetricsRow, { counters, metrics, error: null }));
    expect(html.indexOf("Attacker cost today")).toBeLessThan(html.indexOf("Sessions today"));
    expect(html).toContain("4 min 12 s");
    expect(html).toContain("Unknown");
    expect(html).toContain("Untouched");
    expect(html).toContain("2 min 6 s");
    expect(html).not.toContain("NaN");
  });

  it("shows skeletons, not zeros, before the numbers arrive", () => {
    const html = renderToStaticMarkup(createElement(MetricsRow, { counters: null, metrics: null, error: null }));
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain("Untouched");
  });

  it("renders every timeline item kind", () => {
    const base = { at: Date.UTC(2026, 11, 18, 13, 0, 0), source: "live" as const };
    const items: TimelineItem[] = [
      { ...base, key: "1", kind: "request", method: "GET", path: "/.env.backup", status: 200, servedBy: "generated", latencyMs: 3 },
      { ...base, key: "2", kind: "signal", signal: "honeytoken_used", detail: "env_api_key" },
      { ...base, key: "3", kind: "tripwire", tripwire: "env_backup_read", detail: "read the backup" },
      { ...base, key: "4", kind: "classified", from: "suspect", to: "confirmed", reason: "honeytoken used" },
      { ...base, key: "5", kind: "honeytoken", honeytoken: "env_api_key", seenFrom: "other_session" },
      { ...base, key: "6", kind: "shadow", phase: "assigned", sandboxId: "sbx-123" },
      { ...base, key: "7", kind: "generated", path: "/admin/notes", outputTokens: 800, latencyMs: 2_000, generated: true },
      { ...base, key: "8", kind: "canary", phase: "drained", address: "0xabc", txHash: `0x${"1".repeat(64)}`, attacker: `0x${"2".repeat(40)}` },
      { ...base, key: "9", kind: "chain", chain: "claim_reverted", txHash: null, detail: "eth_call" },
      { ...base, key: "10", kind: "flag", real: false },
      { ...base, key: "11", kind: "call", callId: "c", phase: "utterance", caller: "attacker_agent", speaker: "caller", text: "Reset my password" },
    ];
    const html = renderToStaticMarkup(createElement("div", null, ...items.map((item) => createElement(TimelineRow, { key: item.key, item }))));
    for (const text of ["/.env.backup", "generated now", "Shadow created in Daytona", "sbx-123", "revert ReportedAttacker()", "Attacker agent", "testnet.snowtrace.io/tx/0x1111"]) {
      expect(html).toContain(text);
    }
  });

  it("explains the empty session list and marks the harness guess as heuristic", () => {
    const empty = renderToStaticMarkup(createElement(SessionList, { sessions: [], selectedId: null, onSelect: () => {}, loading: false }));
    expect(empty).toContain("No sessions yet");
    const list = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(SessionList, {
          sessions: [
            {
              id: "s1",
              tag: "k3x9",
              classification: "confirmed",
              harnessGuess: { label: "likely Claude Code", reason: "UA" },
              firstSeen: Date.now() - 60_000,
              lastSeen: Date.now(),
              shadowId: "sbx-1",
              canaryAddress: null,
              demo: true,
              requestCount: 42,
            },
          ],
          selectedId: "s1",
          onSelect: () => {},
          loading: false,
        }),
      ),
    );
    expect(list).toContain("In the village");
    expect(list).toContain("heuristic");
    expect(list).toContain("42 requests");
    expect(list).toContain('aria-pressed="true"');
  });
});
