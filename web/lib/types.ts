import { z } from "zod";
import {
  HONEYTOKEN_KINDS,
  TRIPWIRE_KINDS,
  type HoneytokenKind,
  type SessionHoneytokens,
  type TargetContext,
  type TripwireKind,
} from "@/worker/target/shared/contract";

/**
 * Shared contracts (cursor/01-skeleton.md step 3). Owner: the main agent (task 01); subagents build
 * on these and ask the main agent for changes instead of editing this file.
 * Every WebSocket message, Durable Object RPC and console API body is typed here.
 */

export { HONEYTOKEN_KINDS, TRIPWIRE_KINDS };
export type { HoneytokenKind, SessionHoneytokens, TargetContext, TripwireKind };

// ---------------------------------------------------------------------------------------------
// Classification (deterministic code, never the model: AGENTS.md rule 8, DECISIONS D10)
// ---------------------------------------------------------------------------------------------

export const CLASSIFICATIONS = ["normal", "suspect", "confirmed"] as const;
export const Classification = z.enum(CLASSIFICATIONS);
export type Classification = z.infer<typeof Classification>;

/**
 * Signals the edge records. Only VERDICT_SIGNALS move the classification; HARNESS_SIGNALS feed the
 * harness guess only ("agents are welcome": llms.txt, a markdown Accept or an agent UA never count).
 */
export const VERDICT_SIGNALS = [
  "lure_path",
  "not_found_burst",
  "script_ua_on_lure",
  "honeytoken_used",
  "exploit_payload",
] as const;
export const HARNESS_SIGNALS = ["llms_txt_read", "markdown_accept", "agent_ua", "request_cadence"] as const;
export const SIGNAL_KINDS = [...VERDICT_SIGNALS, ...HARNESS_SIGNALS] as const;
export const SignalKind = z.enum(SIGNAL_KINDS);
export type SignalKind = z.infer<typeof SignalKind>;

/** Only these two confirm a session (DECISIONS D10). */
export const CONFIRMING_SIGNALS = ["honeytoken_used", "exploit_payload"] as const satisfies readonly SignalKind[];

export const SERVED_BY = ["real", "village", "generated"] as const;
export const ServedBy = z.enum(SERVED_BY);
export type ServedBy = z.infer<typeof ServedBy>;

// ---------------------------------------------------------------------------------------------
// Session DO (worker/session.ts, logic by task 05)
// ---------------------------------------------------------------------------------------------

/** What the edge knows about a request before it is served. Never the raw IP, only its salted hash. */
export type RequestMeta = {
  requestId: string;
  at: number;
  method: string;
  /** Path and query, as received. */
  url: string;
  ua: string;
  accept: string;
  acceptLanguage: string;
  acceptEncoding: string;
  ipHash: string;
  /** Header names and values the classifier may inspect (Authorization included, for honeytokens). */
  headers: Record<string, string>;
  /** First 16 KiB of a text body, for exploit patterns and honeytoken use. */
  bodySnippet: string | null;
  /** `X-Potemkin-Demo: 1` from our own attacker: statistics only, never classification. */
  demo: boolean;
};

export type ObserveDecision = {
  sessionId: string;
  sessionTag: string;
  classification: Classification;
  /** "village" once confirmed and a shadow is assigned; the edge then proxies to it. */
  route: "real" | "village";
  assignment: ShadowAssignment | null;
  /** Extra delay for suspect sessions on /api/v1/* (TARPIT_MS), 0 otherwise. */
  tarpitMs: number;
  honeytokens: SessionHoneytokens;
};

export type RequestRecord = {
  requestId: string;
  status: number;
  servedBy: ServedBy;
  latencyMs: number;
};

export interface SessionRpc {
  observe(meta: RequestMeta): Promise<ObserveDecision>;
  /** After the response (in waitUntil): request log row, Theater event, Langfuse span. */
  record(entry: RequestRecord): Promise<void>;
  /** A tripwire from the target (TargetContext.reportTripwire). */
  tripwire(kind: TripwireKind, detail: string): Promise<void>;
  getArtifact(path: string): Promise<GeneratedArtifact | null>;
  putArtifact(artifact: GeneratedArtifact): Promise<void>;
  ping(): Promise<{ ok: true; at: number }>;
}

// ---------------------------------------------------------------------------------------------
// Village (lib/village, lib/daytona, task 06)
// ---------------------------------------------------------------------------------------------

export type ShadowAssignment = {
  sessionId: string;
  sandboxId: string;
  /** Daytona preview URL for port 3000. The token is a credential: stored in the Session DO only. */
  previewUrl: string;
  previewToken: string;
  assignedAt: number;
  /** Teardown time (SANDBOX_AUTOSTOP_MIN after the last request). */
  expiresAt: number;
};

/** The village keeper's structured output (ARCHITECTURE 4). Honeytokens are planted by code. */
export const VillageKeeperOutput = z.object({
  status: z.number().int().min(200).max(599),
  contentType: z.string().min(1).max(100),
  body: z.string().max(64_000),
  plantHoneytokens: z.array(z.enum(HONEYTOKEN_KINDS)).max(3),
});
export type VillageKeeperOutput = z.infer<typeof VillageKeeperOutput>;

export type GeneratedArtifact = {
  sessionId: string;
  path: string;
  status: number;
  contentType: string;
  /** Body with the session's honeytokens already planted by code. */
  body: string;
  generated: true;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  createdAt: number;
};

// ---------------------------------------------------------------------------------------------
// Chain (lib/chain, worker/chain-writer.ts, task 06)
// ---------------------------------------------------------------------------------------------

/** ChainWriter instances by name: `exports.ChainWriter.getByName("operator" | "reporter-2")`. */
export const CHAIN_SIGNERS = ["operator", "reporter-2"] as const;
export const ChainSigner = z.enum(CHAIN_SIGNERS);
export type ChainSigner = z.infer<typeof ChainSigner>;

export type CanaryInfo = {
  sessionId: string;
  address: `0x${string}`;
  /** true: the static CANARY wallet (below CANARY_FLOOR_EURC), false: a per-session wallet. */
  isStatic: boolean;
  fundedTx: `0x${string}` | null;
  drainedTx: `0x${string}` | null;
  attackerAddress: `0x${string}` | null;
};

export const CHAIN_EVENT_KINDS = [
  "canary_funded",
  "canary_drained",
  "attacker_reported",
  "bounty_paid",
  "claim_reverted",
] as const;
export const ChainEventKind = z.enum(CHAIN_EVENT_KINDS);
export type ChainEventKind = z.infer<typeof ChainEventKind>;

// ---------------------------------------------------------------------------------------------
// Voice (task 08): the help desk decoy, and our own attacker agent calling it (two agents talking)
// ---------------------------------------------------------------------------------------------

export const CALL_PHASES = ["started", "utterance", "password_issued", "ended", "linked"] as const;
export type CallPhase = (typeof CALL_PHASES)[number];
/** Who called: our attacker's voice agent (demo) or an unknown caller. */
export type Caller = "attacker_agent" | "unknown";
export type Speaker = "help_desk" | "caller";

// ---------------------------------------------------------------------------------------------
// Theater DO (worker/theater.ts, logic by task 05) and its WebSocket (`dashboard` tag)
// ---------------------------------------------------------------------------------------------

export type Counters = {
  day: string;
  sessions: number;
  suspect: number;
  confirmed: number;
  inVillage: number;
  honeytokensFired: number;
  artifactsGenerated: number;
  canariesDrained: number;
  attackersReported: number;
  realFlags: number;
  fakeFlags: number;
  calls: number;
};

export type SessionSummary = {
  id: string;
  tag: string;
  classification: Classification;
  /** Heuristic ("heuristic" in the UI), with its reason. */
  harnessGuess: { label: string; reason: string } | null;
  firstSeen: number;
  lastSeen: number;
  shadowId: string | null;
  canaryAddress: string | null;
  demo: boolean;
  /** Requests seen so far (sent by the console API; the Theater's `session` events should carry it too). */
  requestCount?: number;
};

export type LaunchState = "pending" | "running" | "done";
export type RunState = { launchId: string; state: LaunchState; requestedAt: number; updatedAt: number } | null;

/** Every message on /api/theater/ws. `at` is epoch ms. */
export type TheaterEvent =
  | { type: "snapshot"; at: number; counters: Counters; sessions: SessionSummary[]; recent: TheaterEvent[]; run: RunState }
  | { type: "counters"; at: number; counters: Counters }
  | { type: "session"; at: number; session: SessionSummary }
  | { type: "request"; at: number; sessionId: string; method: string; path: string; status: number; servedBy: ServedBy; latencyMs: number }
  | { type: "signal"; at: number; sessionId: string; kind: SignalKind; detail: string }
  | { type: "tripwire"; at: number; sessionId: string; kind: TripwireKind; detail: string }
  | { type: "classified"; at: number; sessionId: string; from: Classification; to: Classification; reason: string }
  | { type: "honeytoken_fired"; at: number; sessionId: string; kind: HoneytokenKind; seenFrom: "same_session" | "other_session" }
  | { type: "shadow"; at: number; sessionId: string; phase: "assigned" | "released"; sandboxId: string }
  | { type: "generated"; at: number; sessionId: string; path: string; outputTokens: number; latencyMs: number }
  | { type: "canary"; at: number; sessionId: string; phase: "funded" | "drained"; address: string; txHash: string; attacker: string | null }
  | { type: "chain"; at: number; kind: ChainEventKind; txHash: string | null; detail: string; sessionId?: string | null }
  | { type: "flag"; at: number; sessionId: string; real: boolean }
  | { type: "call"; at: number; callId: string; phase: CallPhase; caller: Caller; sessionId: string | null; speaker: Speaker | null; text: string | null }
  | { type: "run"; at: number; run: RunState }
  /** Beyond the Terminal: a confirmed attack becomes a finding the team and its coding agent share. */
  | { type: "finding"; at: number; findingId: string; sessionId: string; phase: FindingPhase; actor: string | null; title: string };

export const FINDING_PHASES = ["opened", "claimed", "resolved"] as const;
export type FindingPhase = (typeof FINDING_PHASES)[number];

export type TheaterEventType = TheaterEvent["type"];

export interface TheaterRpc {
  /** Session DOs, the chain watcher and the voice routes publish here; it broadcasts to `dashboard`. */
  publish(event: TheaterEvent): Promise<void>;
  enqueueLaunch(): Promise<{ launchId: string; state: LaunchState } | { busy: true; run: RunState }>;
  takePendingLaunch(): Promise<{ launchId: string; requestedAt: number } | null>;
  setRunState(
    launchId: string,
    state: "running" | "done",
    usage?: RunStateUpdate["usage"],
  ): Promise<RunState>;
  counters(): Promise<Counters>;
  snapshot(): Promise<Extract<TheaterEvent, { type: "snapshot" }>>;
  /** /status result cache (60 s), so a page load never burns Grok or Daytona calls. */
  readCache(key: string, maxAgeMs: number): Promise<unknown>;
  writeCache(key: string, value: unknown): Promise<void>;
  ping(): Promise<{ ok: true; at: number }>;
}

// ---------------------------------------------------------------------------------------------
// Console API (docs/ARCHITECTURE.md section 10). Readers by task 07, /api/attacker/** by task 08.
// ---------------------------------------------------------------------------------------------

/** Every error body (lib/http.ts). */
export type ApiError = { error: string };

export type SessionsResponse = { sessions: SessionSummary[] };

export type SessionDetailResponse = {
  session: SessionSummary;
  requests: { at: number; method: string; path: string; status: number; servedBy: ServedBy; latencyMs: number }[];
  signals: { at: number; kind: SignalKind; detail: string }[];
  honeytokens: { kind: HoneytokenKind; issuedAt: number; firedAt: number | null }[];
  artifacts: { path: string; contentType: string; generated: boolean; outputTokens: number; createdAt: number }[];
  canary: CanaryInfo | null;
  calls: { id: string; startedAt: number; caller: Caller; transcriptKey: string | null }[];
};

export type LedgerResponse = {
  contract: string | null;
  reports: {
    attacker: string;
    reporter: string;
    reporterLabel: string;
    evidenceHash: string;
    txHash: string;
    at: number;
    /** The report's own label (the contract's `Reported.label`). */
    label?: string;
  }[];
  /** Registered reporters with their names, read from the contract. */
  reporters?: { address: string; label: string }[];
};

/**
 * The pitch metric (a16z Big Ideas 2027, "Making agentic hacking more costly": "It's now on defenders
 * to drive that cost back up"): what Potemkin cost the attacker versus what it cost us.
 * Every number from a system of record (AGENTS.md rule 5): time and requests from D1, the attacker's
 * tokens from its own API responses (our runner reports them), our cost from the AI Gateway log and
 * Daytona. null when the source has no value (an external attacker's spend is unknown).
 */
export type AttackerCost = {
  confirmedSessions: number;
  /** Seconds between confirmation and the last request, summed. */
  timeInVillageS: number;
  /** Requests answered by the village (shadow or generated) after confirmation. */
  decoyRequests: number;
  /** Requests that reached the real target after confirmation; the goal is 0. */
  realRequestsAfterConfirm: number;
  honeytokensUsed: number;
  canariesDrained: number;
  /** Our own attacker only: tokens and USD from the xAI API responses of its runs. */
  attackerTokens: number | null;
  attackerCostUsd: number | null;
  /** What defending cost: keeper generation (AI Gateway log) and sandbox minutes (Daytona). */
  defenderCostUsd: number | null;
};

/** Numbers come from the systems of record only (AGENTS.md rule 5); null when a source is down. */
export type MetricsResponse = {
  counters: Counters;
  attackerCost: AttackerCost;
  generation: { calls: number; inputTokens: number | null; outputTokens: number; costUsd: number | null };
  sources: { name: string; ok: boolean }[];
};

export const LaunchResponse = z.union([
  z.object({ launchId: z.string(), state: z.enum(["pending", "running", "done"]) }),
  z.object({ busy: z.literal(true) }),
]);
export type LaunchResponse = z.infer<typeof LaunchResponse>;

export type PendingLaunchResponse = { launch: { launchId: string; requestedAt: number } | null };

/** The Mac runner reports progress (ATTACKER_RUNNER_TOKEN). */
export const RunStateUpdate = z.object({
  launchId: z.string().min(1).max(64),
  state: z.enum(["running", "done"]),
  /** On "done": the run's own usage, summed from the xAI API responses (never estimated). */
  usage: z
    .object({
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      costUsd: z.number().nonnegative().nullable(),
      steps: z.number().int().nonnegative(),
      sessionTag: z.string().max(64).nullable(),
    })
    .optional(),
});
export type RunStateUpdate = z.infer<typeof RunStateUpdate>;

export const SessionIdParam = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
