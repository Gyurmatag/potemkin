import { toLaunchStatus } from "@/lib/attacker/runs";
import type { AttackerRunRecord, Classification, LaunchStatus, ServedBy, SessionDetailResponse } from "@/lib/types";

/**
 * The public, no-login demo feed (Gyuri, 2026-12-18 16:18: the demo must show a REAL agent red-teaming,
 * nothing mocked). It reads the LATEST real attacker run and its one D1 session, SANITIZED — never a
 * honeytoken value, an IP hash, a flag, a key or a canary secret. The real run itself is launched
 * operator-only from the console (AGENTS.md rule 9). These are pure mappers; the Worker/D1 read is
 * readDemoLive() in app/_server/readers.ts.
 */

export type DemoStep = { at: number; kind: string; reason: string };
export type DemoRequest = { at: number; method: string; path: string; status: number; servedBy: ServedBy };
export type DemoSession = {
  tag: string;
  classification: Classification;
  inVillage: boolean;
  canaryDrained: boolean;
  reported: boolean;
  chainTx: string | null;
  steps: DemoStep[];
  requests: DemoRequest[];
};
export type DemoLaunch = LaunchStatus & { model: string | null };
export type DemoLiveResponse = { launch: DemoLaunch | null; session: DemoSession | null };

export type DemoChainEvent = { kind: string; txHash: string | null; at: number };

/** The most recent requests shown on the demo feed. */
export const DEMO_REQUEST_LIMIT = 40;

/**
 * Redacts anything secret from a string we might echo (a signal detail or a request path): the planted
 * honeytoken shapes (honeytoken-core.ts), the token in a /t/h/<token> path, secret query parameters,
 * and a flag literal. We only ever echo our OWN text, but a real edge session's detail can quote the
 * token the attacker used, so this is defence in depth.
 */
export function redactSecrets(text: string): string {
  return (text ?? "")
    .replace(/acme_live_[a-z2-7]{8}_[0-9a-f]{32}/g, "acme_live_***")
    .replace(/pg-[a-z2-7]{8}-[0-9a-f]{20}/g, "pg-***")
    .replace(/Acme-[a-z2-7]{8}-[0-9a-f]{12}/g, "Acme-***")
    .replace(/call-[a-z2-7]{8}-[0-9a-f]{6}/g, "call-***")
    .replace(/(\/t\/h\/)[^/?#\s"']+/g, "$1***")
    .replace(/([?&](?:api_key|apikey|token|key|password|pass|secret|flag)=)[^&\s"']+/gi, "$1***")
    .replace(/potemkin\{[^}]*\}/gi, "potemkin{***}");
}

function shortTx(tx: string | null): string | null {
  if (!tx) return null;
  return tx.length > 14 ? `${tx.slice(0, 10)}\u2026${tx.slice(-4)}` : tx;
}

/** Latest run → the demo launch card (adds the model that actually ran). */
export function buildDemoLaunch(run: AttackerRunRecord | null): DemoLaunch | null {
  const { launch } = toLaunchStatus(run);
  if (!launch) return null;
  return { ...launch, model: run?.usage?.model ?? null };
}

/**
 * One session's detail (console reader) + its chain events → the sanitized demo session: an ordered
 * timeline of the rules that fired, the move to the village, generated pages, the canary drain and the
 * on-chain report; plus the most recent requests. Secrets are stripped from every reason and path.
 */
export function toDemoSession(detail: SessionDetailResponse, chain: DemoChainEvent[]): DemoSession {
  const steps: DemoStep[] = [];

  for (const signal of detail.signals) {
    steps.push({ at: signal.at, kind: signal.kind, reason: redactSecrets(signal.detail) });
  }

  if (detail.session.shadowId) {
    const firstVillage = detail.requests.find((r) => r.servedBy === "village" || r.servedBy === "generated");
    steps.push({
      at: firstVillage?.at ?? detail.session.lastSeen,
      kind: "moved_to_village",
      reason: "moved into an isolated decoy village",
    });
  }

  for (const artifact of detail.artifacts) {
    if (artifact.generated) {
      steps.push({ at: artifact.createdAt, kind: "page_generated", reason: `generated a decoy page for ${redactSecrets(artifact.path)}` });
    }
  }

  let reported = false;
  let reportTx: string | null = null;
  let drainTx: string | null = detail.canary?.drainedTx ?? null;
  for (const event of chain) {
    if (event.kind === "attacker_reported") {
      reported = true;
      reportTx = event.txHash;
      steps.push({ at: event.at, kind: "attacker_reported", reason: `recorded the attacker on the Fuji ThreatLedger (tx ${shortTx(event.txHash) ?? "pending"})` });
    } else if (event.kind === "canary_drained") {
      drainTx = event.txHash ?? drainTx;
      steps.push({ at: event.at, kind: "canary_drained", reason: `the attacker drained the planted canary wallet (tx ${shortTx(event.txHash) ?? "pending"})` });
    }
  }

  steps.sort((a, b) => a.at - b.at);

  const requests: DemoRequest[] = detail.requests
    .slice(-DEMO_REQUEST_LIMIT)
    .map((r) => ({ at: r.at, method: r.method, path: redactSecrets(r.path), status: r.status, servedBy: r.servedBy }));

  return {
    tag: detail.session.tag,
    classification: detail.session.classification,
    inVillage: Boolean(detail.session.shadowId),
    canaryDrained: Boolean(detail.canary?.drainedTx),
    reported,
    chainTx: reportTx ?? drainTx,
    steps,
    requests,
  };
}
