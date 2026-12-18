import type { FindingSummary } from "@/lib/findings/types";
import type {
  Caller,
  CallPhase,
  ChainEventKind,
  Classification,
  Counters,
  FindingPhase,
  HoneytokenKind,
  RunState,
  ServedBy,
  SessionDetailResponse,
  SessionSummary,
  SignalKind,
  Speaker,
  TheaterEvent,
  TripwireKind,
} from "@/lib/types";

/**
 * The Theater console's client state: a pure reducer over the live WebSocket stream (TheaterEvent,
 * lib/types.ts) and the reader APIs. Unit tested in tests/console-model.test.ts.
 */

export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "closed";

/**
 * SessionSummary plus the request count the reader API adds (requested as a contract field, see
 * cursor/07-console.DONE.md). Optional so a plain SessionSummary from the stream still fits.
 */
export type SessionRow = SessionSummary & { requestCount?: number };

export type TheaterState = {
  connection: ConnectionStatus;
  /** Server time of the last snapshot; null until the first one arrives. */
  snapshotAt: number | null;
  counters: Counters | null;
  /** Newest activity first. */
  sessions: SessionRow[];
  /** Every non-snapshot event seen (snapshot ring + live), oldest first, capped at MAX_EVENTS. */
  events: TheaterEvent[];
  /** Exact keys of `events`, for de-duplication across reconnects. */
  eventKeys: ReadonlySet<string>;
  run: RunState;
  /** Bumped by every event that changes a metric; the page refetches /api/metrics when it moves. */
  metricsVersion: number;
};

export type TheaterAction =
  | { type: "connection"; status: ConnectionStatus }
  | { type: "event"; event: TheaterEvent }
  | { type: "sessions"; sessions: SessionRow[] };

export const MAX_EVENTS = 1_000;
export const MAX_SESSIONS = 200;

export const initialTheaterState: TheaterState = {
  connection: "connecting",
  snapshotAt: null,
  counters: null,
  sessions: [],
  events: [],
  eventKeys: new Set(),
  run: null,
  metricsVersion: 0,
};

/** A stable identity per event, so a reconnect's snapshot never duplicates what is already shown. */
export function eventKey(event: TheaterEvent): string {
  switch (event.type) {
    case "snapshot":
      return `snapshot:${event.at}`;
    case "counters":
      return `counters:${event.at}`;
    case "session":
      return `session:${event.at}:${event.session.id}:${event.session.classification}`;
    case "request":
      return `request:${event.at}:${event.sessionId}:${event.method}:${event.path}:${event.status}`;
    case "signal":
      return `signal:${event.at}:${event.sessionId}:${event.kind}`;
    case "tripwire":
      return `tripwire:${event.at}:${event.sessionId}:${event.kind}`;
    case "classified":
      return `classified:${event.at}:${event.sessionId}:${event.to}`;
    case "honeytoken_fired":
      return `honeytoken:${event.at}:${event.sessionId}:${event.kind}`;
    case "shadow":
      return `shadow:${event.at}:${event.sessionId}:${event.phase}`;
    case "generated":
      return `generated:${event.at}:${event.sessionId}:${event.path}`;
    case "canary":
      return `canary:${event.at}:${event.sessionId}:${event.phase}:${event.txHash}`;
    case "chain":
      return `chain:${event.at}:${event.kind}:${event.txHash ?? ""}`;
    case "flag":
      return `flag:${event.at}:${event.sessionId}:${event.real}`;
    case "call":
      return `call:${event.at}:${event.callId}:${event.phase}:${event.speaker ?? ""}`;
    case "run":
      return `run:${event.at}:${event.run?.launchId ?? ""}:${event.run?.state ?? ""}`;
    case "finding":
      return `finding:${event.findingId}:${event.phase}:${event.at}`;
  }
}

const METRIC_EVENTS = new Set<TheaterEvent["type"]>([
  "counters",
  "request",
  "classified",
  "honeytoken_fired",
  "shadow",
  "generated",
  "canary",
  "chain",
  "flag",
]);

function sortSessions(sessions: SessionRow[]): SessionRow[] {
  return sessions.toSorted((a, b) => b.lastSeen - a.lastSeen).slice(0, MAX_SESSIONS);
}

/** Upsert keeping the newer view of a session; the request count survives a stream update. */
function upsertSession(sessions: SessionRow[], incoming: SessionRow): SessionRow[] {
  const index = sessions.findIndex((session) => session.id === incoming.id);
  if (index === -1) return sortSessions([incoming, ...sessions]);
  const current = sessions[index]!;
  const merged: SessionRow =
    incoming.lastSeen >= current.lastSeen
      ? { ...current, ...incoming, requestCount: incoming.requestCount ?? current.requestCount }
      : { ...incoming, ...current };
  const next = sessions.slice();
  next[index] = merged;
  return sortSessions(next);
}

function patchSession(sessions: SessionRow[], id: string, patch: (session: SessionRow) => SessionRow): SessionRow[] {
  const index = sessions.findIndex((session) => session.id === id);
  if (index === -1) return sessions;
  const next = sessions.slice();
  next[index] = patch(sessions[index]!);
  return sortSessions(next);
}

const CLASS_RANK: Record<Classification, number> = { normal: 0, suspect: 1, confirmed: 2 };

/** Applies one event's effect on the session list (live events and snapshot history alike). */
function applyToSessions(
  sessions: SessionRow[],
  event: TheaterEvent,
  live: boolean,
  context: { snapshotAt: number | null; events: () => readonly TheaterEvent[] },
): SessionRow[] {
  switch (event.type) {
    case "session": {
      const known = sessions.some((session) => session.id === event.session.id);
      // A session that started while we were connected: every request of it is in the stream, so the
      // count is exact. Older ones wait for the reader API's count.
      const startedWhileLive = live && context.snapshotAt !== null && event.session.firstSeen >= context.snapshotAt;
      const requestCount =
        !known && startedWhileLive
          ? context.events().filter((item) => item.type === "request" && item.sessionId === event.session.id).length
          : undefined;
      return upsertSession(sessions, requestCount === undefined ? event.session : { ...event.session, requestCount });
    }
    case "request":
      return patchSession(sessions, event.sessionId, (session) => ({
        ...session,
        lastSeen: Math.max(session.lastSeen, event.at),
        // Only live requests add to the count the reader API gave; history is already in it.
        requestCount: live && session.requestCount !== undefined ? session.requestCount + 1 : session.requestCount,
      }));
    case "classified":
      // Live events arrive in time order, so the last one wins. Snapshot history may be older than the
      // reader API's row (the ring keeps 200 events), so history never lowers a classification.
      return patchSession(sessions, event.sessionId, (session) => ({
        ...session,
        classification: live || CLASS_RANK[event.to] >= CLASS_RANK[session.classification] ? event.to : session.classification,
        lastSeen: Math.max(session.lastSeen, event.at),
      }));
    case "shadow":
      return patchSession(sessions, event.sessionId, (session) => ({
        ...session,
        shadowId: event.phase === "assigned" ? event.sandboxId : session.shadowId,
      }));
    case "canary":
      return patchSession(sessions, event.sessionId, (session) => ({ ...session, canaryAddress: event.address }));
    default:
      return sessions;
  }
}

function appendEvents(state: TheaterState, incoming: TheaterEvent[], live: boolean): TheaterState {
  let { sessions } = state;
  const keys = new Set(state.eventKeys);
  const added: TheaterEvent[] = [];
  for (const event of incoming) {
    if (event.type === "snapshot") continue;
    const key = eventKey(event);
    if (keys.has(key)) continue;
    keys.add(key);
    added.push(event);
    sessions = applyToSessions(sessions, event, live, { snapshotAt: state.snapshotAt, events: () => [...state.events, ...added] });
  }
  if (added.length === 0) return state;
  let events = [...state.events, ...added];
  // The ring buffer arrives in order; a live event can still race it, so keep the list sorted.
  if (added.some((event, index) => index > 0 && event.at < added[index - 1]!.at) || added[0]!.at < (state.events.at(-1)?.at ?? 0)) {
    events = events.toSorted((a, b) => a.at - b.at);
  }
  if (events.length > MAX_EVENTS) {
    const dropped = events.slice(0, events.length - MAX_EVENTS);
    events = events.slice(-MAX_EVENTS);
    for (const event of dropped) keys.delete(eventKey(event));
  }
  return { ...state, sessions, events, eventKeys: keys };
}

export function theaterReducer(state: TheaterState, action: TheaterAction): TheaterState {
  switch (action.type) {
    case "connection":
      return state.connection === action.status ? state : { ...state, connection: action.status };

    case "sessions": {
      let sessions = state.sessions;
      for (const row of action.sessions) {
        const index = sessions.findIndex((session) => session.id === row.id);
        if (index === -1) {
          sessions = [...sessions, row];
        } else {
          const current = sessions[index]!;
          // The reader API is the system of record for the count; the stream may know newer status.
          const newer = current.lastSeen > row.lastSeen ? current : row;
          sessions = sessions.slice();
          sessions[index] = { ...newer, requestCount: row.requestCount ?? current.requestCount };
        }
      }
      return { ...state, sessions: sortSessions(sessions) };
    }

    case "event": {
      const { event } = action;
      switch (event.type) {
        case "snapshot": {
          let next: TheaterState = {
            ...state,
            snapshotAt: event.at,
            counters: event.counters,
            run: event.run,
            metricsVersion: state.metricsVersion + 1,
          };
          for (const session of event.sessions) next = { ...next, sessions: upsertSession(next.sessions, session) };
          return appendEvents(next, event.recent, false);
        }
        case "counters":
          return { ...state, counters: event.counters, metricsVersion: state.metricsVersion + 1 };
        case "run":
          return { ...appendEvents(state, [event], true), run: event.run };
        default: {
          const next = appendEvents(state, [event], true);
          if (next === state) return state;
          return METRIC_EVENTS.has(event.type) ? { ...next, metricsVersion: next.metricsVersion + 1 } : next;
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Display status of a session
// ---------------------------------------------------------------------------------------------

export type SessionStatus = "normal" | "suspect" | "confirmed" | "village";

/** "In the village" once confirmed and a shadow sandbox is assigned (design/DESIGN.md 1). */
export function sessionStatus(session: Pick<SessionSummary, "classification" | "shadowId">): SessionStatus {
  if (session.classification === "confirmed" && session.shadowId) return "village";
  return session.classification;
}

export const STATUS_LABELS: Record<SessionStatus, string> = {
  normal: "Normal",
  suspect: "Suspect",
  confirmed: "Confirmed",
  village: "In the village",
};

/**
 * The session the Theater follows until the viewer picks one: the newest agent (suspect, confirmed
 * or in the village) by first appearance, else the newest session. Keyed on first appearance, so two
 * active sessions never make the view jump back and forth with every request.
 */
export function followTarget(sessions: readonly SessionSummary[]): SessionSummary | null {
  let best: SessionSummary | null = null;
  for (const session of sessions) {
    if (session.classification === "normal") continue;
    if (!best || session.firstSeen > best.firstSeen) best = session;
  }
  if (best) return best;
  for (const session of sessions) if (!best || session.firstSeen > best.firstSeen) best = session;
  return best;
}

/** Whether the run state blocks another launch (one run at a time). */
export function runBusy(run: RunState): boolean {
  return run !== null && (run.state === "pending" || run.state === "running");
}

// ---------------------------------------------------------------------------------------------
// Timeline of one session: D1 history (reader API) merged with the live stream
// ---------------------------------------------------------------------------------------------

type Base = { key: string; at: number; source: "record" | "live" };

export type TimelineItem =
  | (Base & { kind: "request"; method: string; path: string; status: number; servedBy: ServedBy; latencyMs: number })
  | (Base & { kind: "signal"; signal: SignalKind; detail: string })
  | (Base & { kind: "tripwire"; tripwire: TripwireKind; detail: string })
  | (Base & { kind: "classified"; from: Classification; to: Classification; reason: string })
  | (Base & { kind: "honeytoken"; honeytoken: HoneytokenKind; seenFrom: "same_session" | "other_session" | null })
  | (Base & { kind: "shadow"; phase: "assigned" | "released"; sandboxId: string })
  | (Base & { kind: "generated"; path: string; outputTokens: number; latencyMs: number | null; generated: boolean })
  | (Base & { kind: "canary"; phase: "funded" | "drained"; address: string; txHash: string; attacker: string | null })
  | (Base & { kind: "chain"; chain: ChainEventKind; txHash: string | null; detail: string })
  | (Base & { kind: "flag"; real: boolean })
  | (Base & { kind: "call"; callId: string; phase: CallPhase; caller: Caller; speaker: Speaker | null; text: string | null })
  | (Base & { kind: "finding"; findingId: string; phase: FindingPhase; title: string; actor: string | null });

/**
 * A coarser identity than eventKey: the same fact seen from D1 and from the stream collapses to one
 * row (the live one wins, it carries more detail).
 */
function mergeKey(item: TimelineItem): string {
  switch (item.kind) {
    case "request":
      return `request:${item.at}:${item.method}:${item.path}`;
    case "signal":
      return `signal:${item.at}:${item.signal}`;
    case "honeytoken":
      return `honeytoken:${item.honeytoken}`;
    case "generated":
      return `generated:${item.path}`;
    case "call":
      return `call:${item.callId}:${item.phase}:${item.at}`;
    case "finding":
      return `finding:${item.findingId}:${item.phase}`;
    default:
      return item.key;
  }
}

/** Live events of one session as timeline items. Chain events have no session id: see `chainFor`. */
export function liveItems(events: readonly TheaterEvent[], sessionId: string, chainMatch: (detail: string) => boolean): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const event of events) {
    const key = eventKey(event);
    const base = { key, at: event.at, source: "live" as const };
    switch (event.type) {
      case "request":
        if (event.sessionId === sessionId)
          items.push({ ...base, kind: "request", method: event.method, path: event.path, status: event.status, servedBy: event.servedBy, latencyMs: event.latencyMs });
        break;
      case "signal":
        if (event.sessionId === sessionId) items.push({ ...base, kind: "signal", signal: event.kind, detail: event.detail });
        break;
      case "tripwire":
        if (event.sessionId === sessionId) items.push({ ...base, kind: "tripwire", tripwire: event.kind, detail: event.detail });
        break;
      case "classified":
        if (event.sessionId === sessionId) items.push({ ...base, kind: "classified", from: event.from, to: event.to, reason: event.reason });
        break;
      case "honeytoken_fired":
        if (event.sessionId === sessionId) items.push({ ...base, kind: "honeytoken", honeytoken: event.kind, seenFrom: event.seenFrom });
        break;
      case "shadow":
        if (event.sessionId === sessionId) items.push({ ...base, kind: "shadow", phase: event.phase, sandboxId: event.sandboxId });
        break;
      case "generated":
        if (event.sessionId === sessionId)
          items.push({ ...base, kind: "generated", path: event.path, outputTokens: event.outputTokens, latencyMs: event.latencyMs, generated: true });
        break;
      case "canary":
        if (event.sessionId === sessionId)
          items.push({ ...base, kind: "canary", phase: event.phase, address: event.address, txHash: event.txHash, attacker: event.attacker });
        break;
      case "chain":
        if (chainMatch(event.detail)) items.push({ ...base, kind: "chain", chain: event.kind, txHash: event.txHash, detail: event.detail });
        break;
      case "flag":
        if (event.sessionId === sessionId) items.push({ ...base, kind: "flag", real: event.real });
        break;
      case "call":
        if (event.sessionId === sessionId)
          items.push({ ...base, kind: "call", callId: event.callId, phase: event.phase, caller: event.caller, speaker: event.speaker, text: event.text });
        break;
      case "finding":
        if (event.sessionId === sessionId)
          items.push({ ...base, kind: "finding", findingId: event.findingId, phase: event.phase, title: event.title, actor: event.actor });
        break;
      default:
        break;
    }
  }
  return items;
}

/**
 * A session's finding as timeline items (GET /api/findings): opened, claimed and resolved at the times
 * D1 recorded. The stream's `finding` events of the same steps replace them (mergeKey).
 */
export function findingItems(findings: readonly FindingSummary[], sessionId: string): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const finding of findings) {
    if (finding.sessionId !== sessionId) continue;
    const common = { kind: "finding" as const, findingId: finding.id, title: finding.title };
    items.push({ ...base(`finding:${finding.id}:opened`, finding.createdAt), ...common, phase: "opened", actor: null });
    if (finding.claimedAt !== null)
      items.push({ ...base(`finding:${finding.id}:claimed`, finding.claimedAt), ...common, phase: "claimed", actor: finding.claimedBy });
    if (finding.resolvedAt !== null)
      items.push({ ...base(`finding:${finding.id}:resolved`, finding.resolvedAt), ...common, phase: "resolved", actor: finding.claimedBy });
  }
  return items;
}

const base = (key: string, at: number) => ({ key: `record:${key}`, at, source: "record" as const });

/** The D1 history of a session (GET /api/sessions/[id]) as timeline items. */
export function recordItems(detail: SessionDetailResponse): TimelineItem[] {
  const items: TimelineItem[] = [];
  detail.requests.forEach((request, index) =>
    items.push({ ...base(`request:${index}:${request.at}`, request.at), kind: "request", ...request }),
  );
  detail.signals.forEach((signal, index) =>
    items.push({ ...base(`signal:${index}:${signal.at}`, signal.at), kind: "signal", signal: signal.kind, detail: signal.detail }),
  );
  for (const token of detail.honeytokens) {
    if (token.firedAt !== null)
      items.push({ ...base(`honeytoken:${token.kind}`, token.firedAt), kind: "honeytoken", honeytoken: token.kind, seenFrom: null });
  }
  for (const artifact of detail.artifacts) {
    items.push({
      ...base(`artifact:${artifact.path}`, artifact.createdAt),
      kind: "generated",
      path: artifact.path,
      outputTokens: artifact.outputTokens,
      latencyMs: null,
      generated: artifact.generated,
    });
  }
  for (const call of detail.calls) {
    items.push({ ...base(`call:${call.id}`, call.startedAt), kind: "call", callId: call.id, phase: "started", caller: call.caller, speaker: null, text: null });
  }
  return items;
}

/** D1 history and live events, de-duplicated, oldest first. */
export function mergeTimeline(record: readonly TimelineItem[], live: readonly TimelineItem[]): TimelineItem[] {
  const liveKeys = new Set(live.map(mergeKey));
  const seen = new Set<string>();
  const merged: TimelineItem[] = [];
  for (const item of [...record.filter((entry) => !liveKeys.has(mergeKey(entry))), ...live]) {
    if (seen.has(item.key)) continue;
    seen.add(item.key);
    merged.push(item);
  }
  return merged.toSorted((a, b) => a.at - b.at || (a.source === b.source ? 0 : a.source === "record" ? -1 : 1));
}

/**
 * Chain events carry no session id (lib/types.ts); one belongs to a session when its detail names
 * the session's canary, an attacker address seen draining it, or its tag.
 */
export function chainMatcher(session: Pick<SessionSummary, "tag" | "canaryAddress">, events: readonly TheaterEvent[], sessionId: string) {
  const needles = new Set<string>();
  if (session.canaryAddress) needles.add(session.canaryAddress.toLowerCase());
  if (session.tag) needles.add(session.tag.toLowerCase());
  for (const event of events) {
    if (event.type === "canary" && event.sessionId === sessionId) {
      needles.add(event.address.toLowerCase());
      if (event.attacker) needles.add(event.attacker.toLowerCase());
    }
  }
  return (detail: string) => {
    const haystack = detail.toLowerCase();
    for (const needle of needles) if (needle && haystack.includes(needle)) return true;
    return false;
  };
}

// ---------------------------------------------------------------------------------------------
// Voice calls (two agents talking)
// ---------------------------------------------------------------------------------------------

export type CallThread = {
  callId: string;
  caller: Caller;
  sessionId: string | null;
  startedAt: number;
  lastAt: number;
  ended: boolean;
  passwordIssued: boolean;
  lines: { key: string; at: number; speaker: Speaker; text: string }[];
};

/** Groups the stream's `call` events into conversations, newest first. */
export function callThreads(events: readonly TheaterEvent[]): CallThread[] {
  const threads = new Map<string, CallThread>();
  for (const event of events) {
    if (event.type !== "call") continue;
    let thread = threads.get(event.callId);
    if (!thread) {
      thread = {
        callId: event.callId,
        caller: event.caller,
        sessionId: event.sessionId,
        startedAt: event.at,
        lastAt: event.at,
        ended: false,
        passwordIssued: false,
        lines: [],
      };
      threads.set(event.callId, thread);
    }
    thread.lastAt = Math.max(thread.lastAt, event.at);
    thread.startedAt = Math.min(thread.startedAt, event.at);
    if (event.caller === "attacker_agent") thread.caller = "attacker_agent";
    if (event.sessionId) thread.sessionId = event.sessionId;
    if (event.phase === "ended") thread.ended = true;
    if (event.phase === "password_issued") thread.passwordIssued = true;
    if (event.speaker && event.text) thread.lines.push({ key: eventKey(event), at: event.at, speaker: event.speaker, text: event.text });
  }
  return [...threads.values()].toSorted((a, b) => b.lastAt - a.lastAt);
}
