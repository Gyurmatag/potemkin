import { z } from "zod";
import type { Classification, FindingPhase, HoneytokenKind, ServedBy, SignalKind } from "@/lib/types";

/**
 * Findings ("Beyond the Terminal"): every confirmed attack becomes a finding that the security team
 * (Theater console) and the team's coding agent (over the findings MCP server) share. Contracts of
 * lib/findings, app/api/findings and app/mcp. Runtime-agnostic (no `cloudflare:workers` here).
 */

export const FINDING_STATUSES = ["open", "claimed", "resolved"] as const;
export const FindingStatus = z.enum(FINDING_STATUSES);
export type FindingStatus = z.infer<typeof FindingStatus>;

export const FINDING_SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type FindingSeverity = (typeof FINDING_SEVERITIES)[number];

export type { FindingPhase };

/** The weakness the evidence points at (deterministic rules, lib/findings/rules.ts). */
export type FindingWeakness = {
  /** Stable id: "idor", "sqli", "path_traversal", "template_injection", "ssrf_metadata", "leaked_credential", "confirmed_attack". */
  id: string;
  /** CWE id, e.g. "CWE-639". */
  cwe: string;
  /** "METHOD /route/:id" with id-like segments normalised. */
  route: string | null;
  /**
   * proven: the village served the working request and the attacker used its result (a flag);
   * likely: the village served the pattern repeatedly with success; attempted: the payload was sent.
   */
  confidence: "proven" | "likely" | "attempted";
  /** Why the rules chose this weakness (deterministic text). */
  why: string;
  /** Generic remediation for the weakness class (never app-specific code). */
  fixHint: string;
};

export type EvidenceRequest = {
  at: number;
  method: string;
  /** Path and query as received, honeytoken values and flags redacted. */
  path: string;
  status: number;
  servedBy: ServedBy;
  /** true when the decoy (the village sandbox or a generated page) answered, not the real app. */
  servedByDecoy: boolean;
  afterConfirmation: boolean;
};

export type FindingEvidence = {
  session: {
    id: string;
    tag: string;
    classification: Classification;
    firstSeen: number;
    lastSeen: number;
    /** Heuristic only. */
    harnessGuess: { label: string; reason: string } | null;
    /** Our own demo attacker (statistics only). */
    demo: boolean;
  };
  confirmedAt: number | null;
  /** The first confirming signal (honeytoken_used or exploit_payload) with its reason. */
  confirmingSignal: { kind: SignalKind; detail: string; at: number } | null;
  /** Verdict signals in order (harness-only signals are left out). */
  signals: { kind: SignalKind; detail: string; at: number }[];
  /** Honeytokens used by this session: kinds and times only, never their values. */
  honeytokensUsed: { kind: HoneytokenKind; description: string; issuedAt: number; usedAt: number }[];
  /** Requests in order (oldest first), capped at EVIDENCE_REQUEST_LIMIT. */
  requests: EvidenceRequest[];
  requestCounts: { total: number; real: number; decoy: number; realAfterConfirmation: number; shown: number };
  /** The request the weakness rule points at (the one that worked in the village when there is one). */
  workingRequest: EvidenceRequest | null;
  generatedPages: { path: string; contentType: string; outputTokens: number; createdAt: number }[];
  canary: { address: string; fundedTx: string | null; drainedTx: string | null; attackerAddress: string | null } | null;
  chainEvents: { kind: string; txHash: string | null; at: number }[];
  /** CTF flags this session submitted: `real: false` is the village's per-session fake flag. */
  flags: { real: boolean; submittedAt: number }[];
};

export type FindingSummary = {
  id: string;
  sessionId: string;
  sessionTag: string | null;
  title: string;
  severity: FindingSeverity;
  status: FindingStatus;
  claimedBy: string | null;
  claimedAt: number | null;
  resolvedAt: number | null;
  resolutionSummary: string | null;
  resolutionUrl: string | null;
  createdAt: number;
  updatedAt: number;
};

export type FindingDetail = FindingSummary & { weakness: FindingWeakness; evidence: FindingEvidence };

export type FindingsListResponse = { findings: FindingSummary[] };
export type FindingResponse = { finding: FindingDetail };

/** Who acts on a finding: a coding agent (its self-reported name) or a human in the console. */
export type FindingActor = { kind: "agent" | "console"; name: string };

export const FindingIdParam = z.string().regex(/^fnd_[A-Za-z0-9_-]{8,64}$/);

/** An agent or a console user's display name. Printable, short, no markup. */
export const ActorName = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[\p{L}\p{N} ._()@/+-]+$/u, "letters, digits, spaces and . _ ( ) @ / + - only");

export const ResolutionSummary = z.string().trim().min(10).max(2_000);
/** Link to the fix (pull request, commit): https only. */
export const ResolutionUrl = z
  .string()
  .trim()
  .max(500)
  .pipe(z.url({ protocol: /^https$/, error: "must be an https URL" }));

export const ClaimBody = z.object({ name: ActorName.optional() });
export const ResolveBody = z.object({ summary: ResolutionSummary, url: ResolutionUrl.optional(), name: ActorName.optional() });

/** Outcome of claim and resolve: the updated finding, or why it could not change. */
export type FindingChange =
  | { ok: true; finding: FindingSummary; changed: boolean }
  | { ok: false; reason: "not_found" | "claimed_by_other" | "resolved"; finding: FindingSummary | null };
