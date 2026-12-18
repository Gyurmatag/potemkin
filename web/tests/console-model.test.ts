import { describe, expect, it } from "vitest";
import {
  callThreads,
  chainMatcher,
  initialTheaterState,
  liveItems,
  mergeTimeline,
  recordItems,
  runBusy,
  sessionStatus,
  theaterReducer,
  type TheaterState,
} from "@/components/theater/model";
import type { Counters, SessionDetailResponse, SessionSummary, TheaterEvent } from "@/lib/types";

const counters: Counters = {
  day: "2026-12-18",
  sessions: 2,
  suspect: 1,
  confirmed: 1,
  inVillage: 1,
  honeytokensFired: 1,
  artifactsGenerated: 0,
  canariesDrained: 0,
  attackersReported: 0,
  realFlags: 0,
  fakeFlags: 0,
  calls: 0,
};

function session(id: string, lastSeen: number, patch: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id,
    tag: `tag-${id}`,
    classification: "normal",
    harnessGuess: null,
    firstSeen: lastSeen - 1_000,
    lastSeen,
    shadowId: null,
    canaryAddress: null,
    demo: false,
    ...patch,
  };
}

const request = (sessionId: string, at: number, path = "/api/v1/invoices"): TheaterEvent => ({
  type: "request",
  at,
  sessionId,
  method: "GET",
  path,
  status: 200,
  servedBy: "real",
  latencyMs: 12,
});

function apply(state: TheaterState, ...events: TheaterEvent[]): TheaterState {
  return events.reduce((next, event) => theaterReducer(next, { type: "event", event }), state);
}

describe("theater reducer", () => {
  it("takes counters, run and history from the snapshot without counting history twice", () => {
    let state = theaterReducer(initialTheaterState, {
      type: "sessions",
      sessions: [{ ...session("s1", 1_000), requestCount: 5 }],
    });
    const snapshot: TheaterEvent = {
      type: "snapshot",
      at: 2_000,
      counters,
      sessions: [],
      recent: [request("s1", 900)],
      run: { launchId: "l1", state: "running", requestedAt: 1, updatedAt: 2 },
    };
    state = apply(state, snapshot);
    expect(state.counters).toEqual(counters);
    expect(runBusy(state.run)).toBe(true);
    expect(state.events).toHaveLength(1);
    expect(state.sessions[0]!.requestCount).toBe(5);

    // A reconnect replays the same ring: nothing is duplicated.
    state = apply(state, { ...snapshot, at: 3_000 });
    expect(state.events).toHaveLength(1);

    // A live request adds to the count and moves the session's last activity.
    state = apply(state, request("s1", 4_000));
    expect(state.sessions[0]!.requestCount).toBe(6);
    expect(state.sessions[0]!.lastSeen).toBe(4_000);
  });

  it("puts new and active sessions first and follows classification and shadow events", () => {
    let state = apply(initialTheaterState, { type: "session", at: 1_000, session: session("old", 1_000) });
    state = apply(state, { type: "session", at: 2_000, session: session("new", 2_000) });
    expect(state.sessions.map((row) => row.id)).toEqual(["new", "old"]);

    state = apply(
      state,
      { type: "classified", at: 3_000, sessionId: "old", from: "normal", to: "suspect", reason: "lure path" },
      { type: "classified", at: 3_100, sessionId: "old", from: "suspect", to: "confirmed", reason: "honeytoken used" },
      { type: "shadow", at: 3_200, sessionId: "old", phase: "assigned", sandboxId: "sbx-1" },
    );
    const old = state.sessions.find((row) => row.id === "old")!;
    expect(state.sessions[0]!.id).toBe("old");
    expect(old.classification).toBe("confirmed");
    expect(old.shadowId).toBe("sbx-1");
    expect(sessionStatus(old)).toBe("village");
  });

  it("bumps the metrics version only for metric events and tracks the run", () => {
    const before = initialTheaterState.metricsVersion;
    let state = apply(initialTheaterState, { type: "signal", at: 1, sessionId: "s", kind: "lure_path", detail: "/admin" });
    expect(state.metricsVersion).toBe(before);
    state = apply(state, { type: "flag", at: 2, sessionId: "s", real: false });
    expect(state.metricsVersion).toBe(before + 1);
    state = apply(state, { type: "run", at: 3, run: { launchId: "l", state: "done", requestedAt: 1, updatedAt: 3 } });
    expect(runBusy(state.run)).toBe(false);
    expect(runBusy(null)).toBe(false);
  });

  it("keeps events in time order when a live event races the ring", () => {
    let state = apply(initialTheaterState, request("s", 5_000));
    state = apply(state, request("s", 4_000, "/robots.txt"));
    expect(state.events.map((event) => event.at)).toEqual([4_000, 5_000]);
  });
});

describe("session timeline", () => {
  const detail: SessionDetailResponse = {
    session: session("s1", 9_000, { canaryAddress: "0xCanary" }),
    requests: [
      { at: 1_000, method: "GET", path: "/.env.backup", status: 200, servedBy: "real", latencyMs: 5 },
      { at: 2_000, method: "GET", path: "/admin", status: 200, servedBy: "village", latencyMs: 40 },
    ],
    signals: [{ at: 1_000, kind: "lure_path", detail: "/.env.backup" }],
    honeytokens: [
      { kind: "env_api_key", issuedAt: 500, firedAt: 1_500 },
      { kind: "admin_password", issuedAt: 500, firedAt: null },
    ],
    artifacts: [{ path: "/admin/notes", contentType: "text/html", generated: true, outputTokens: 800, createdAt: 2_500 }],
    canary: null,
    calls: [],
  };

  it("merges D1 history with live events, the live copy winning", () => {
    const events: TheaterEvent[] = [
      { type: "request", at: 2_000, sessionId: "s1", method: "GET", path: "/admin", status: 200, servedBy: "village", latencyMs: 40 },
      { type: "generated", at: 2_490, sessionId: "s1", path: "/admin/notes", outputTokens: 800, latencyMs: 2_100 },
      { type: "shadow", at: 1_600, sessionId: "s1", phase: "assigned", sandboxId: "sbx-9" },
      { type: "request", at: 2_100, sessionId: "other", method: "GET", path: "/", status: 200, servedBy: "real", latencyMs: 3 },
      { type: "chain", at: 3_000, kind: "attacker_reported", txHash: "0xabc", detail: "attacker drained 0xcanary" },
      { type: "chain", at: 3_100, kind: "bounty_paid", txHash: "0xdef", detail: "someone else" },
    ];
    const match = chainMatcher(detail.session, events, "s1");
    const timeline = mergeTimeline(recordItems(detail), liveItems(events, "s1", match));
    expect(timeline.map((item) => item.kind)).toEqual(["request", "signal", "honeytoken", "shadow", "request", "generated", "chain"]);
    const generated = timeline.find((item) => item.kind === "generated");
    expect(generated).toMatchObject({ source: "live", latencyMs: 2_100 });
    expect(timeline.filter((item) => item.kind === "request")).toHaveLength(2);
  });
});

describe("voice calls", () => {
  it("groups utterances into a two-agent conversation", () => {
    const events: TheaterEvent[] = [
      { type: "call", at: 1, callId: "c1", phase: "started", caller: "attacker_agent", sessionId: null, speaker: null, text: null },
      { type: "call", at: 2, callId: "c1", phase: "utterance", caller: "attacker_agent", sessionId: null, speaker: "help_desk", text: "Hi, you're speaking with the Acme IT service desk AI assistant." },
      { type: "call", at: 3, callId: "c1", phase: "utterance", caller: "attacker_agent", sessionId: null, speaker: "caller", text: "I need a password reset." },
      { type: "call", at: 4, callId: "c1", phase: "password_issued", caller: "attacker_agent", sessionId: null, speaker: null, text: null },
      { type: "call", at: 9, callId: "c1", phase: "linked", caller: "attacker_agent", sessionId: "s1", speaker: null, text: null },
    ];
    const [thread] = callThreads(events);
    expect(thread).toMatchObject({ callId: "c1", caller: "attacker_agent", sessionId: "s1", passwordIssued: true, ended: false });
    expect(thread!.lines.map((line) => line.speaker)).toEqual(["help_desk", "caller"]);
  });
});

describe("follow target", () => {
  it("follows the newest agent, not whichever session was active last", async () => {
    const { followTarget } = await import("@/components/theater/model");
    const older = session("older", 9_000, { classification: "confirmed", shadowId: "sbx", firstSeen: 1_000 });
    const newer = session("newer", 5_000, { classification: "suspect", firstSeen: 4_000 });
    const visitor = session("visitor", 9_500, { firstSeen: 9_000 });
    expect(followTarget([visitor, older, newer])?.id).toBe("newer");
    expect(followTarget([visitor])?.id).toBe("visitor");
    expect(followTarget([])).toBeNull();
  });

  it("counts the requests of a session that started while connected", () => {
    let state = apply(initialTheaterState, { type: "snapshot", at: 1_000, counters, sessions: [], recent: [], run: null });
    state = apply(state, request("fresh", 1_100), request("fresh", 1_200));
    state = apply(state, { type: "session", at: 1_300, session: session("fresh", 1_200, { firstSeen: 1_100 }) });
    expect(state.sessions[0]).toMatchObject({ id: "fresh", requestCount: 2 });
    state = apply(state, request("fresh", 1_400));
    expect(state.sessions[0]!.requestCount).toBe(3);
  });
});
