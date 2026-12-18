import type { SessionSummary, TheaterEvent } from "@/lib/types";

/**
 * How far the deception perimeter has taken a session, derived only from what the systems already
 * reported (the session row and the Theater stream); nothing is inferred. In order:
 * suspect (a deterministic rule raised suspicion), confirmed (honeytoken or exploit payload),
 * village (a Daytona shadow is assigned), canary (its canary wallet was drained), reported (the
 * drainer's address went to the ThreatLedger).
 */
export const CONTAINMENT_STAGES = ["suspect", "confirmed", "village", "canary", "reported"] as const;
export type ContainmentStage = (typeof CONTAINMENT_STAGES)[number];
export type Containment = Record<ContainmentStage, boolean>;

export const CONTAINMENT_LABELS: Record<ContainmentStage, string> = {
  suspect: "Suspect",
  confirmed: "Confirmed",
  village: "In the village",
  canary: "Canary drained",
  reported: "Reported on chain",
};

/** One pass over the stream: which sessions drained a canary, and which chain reports name whom. */
export type ContainmentIndex = {
  drained: ReadonlySet<string>;
  reportedIds: ReadonlySet<string>;
  /** Lower-cased details of attacker_reported chain events without a session id. */
  reportedDetails: readonly string[];
  /** Lower-cased canary and drainer addresses seen per session. */
  addresses: ReadonlyMap<string, readonly string[]>;
};

export function containmentIndex(events: readonly TheaterEvent[]): ContainmentIndex {
  const drained = new Set<string>();
  const reportedIds = new Set<string>();
  const reportedDetails: string[] = [];
  const addresses = new Map<string, string[]>();
  for (const event of events) {
    if (event.type === "canary") {
      if (event.phase === "drained") drained.add(event.sessionId);
      const list = addresses.get(event.sessionId) ?? [];
      list.push(event.address.toLowerCase());
      if (event.attacker) list.push(event.attacker.toLowerCase());
      addresses.set(event.sessionId, list);
    } else if (event.type === "chain" && event.kind === "attacker_reported") {
      if (event.sessionId) reportedIds.add(event.sessionId);
      else reportedDetails.push(event.detail.toLowerCase());
    }
  }
  return { drained, reportedIds, reportedDetails, addresses };
}

export function containmentOf(
  session: Pick<SessionSummary, "id" | "tag" | "classification" | "shadowId" | "canaryAddress">,
  index: ContainmentIndex,
  extra?: { drained?: boolean; reported?: boolean },
): Containment {
  const confirmed = session.classification === "confirmed";
  const needles = [session.tag.toLowerCase(), session.canaryAddress?.toLowerCase(), ...(index.addresses.get(session.id) ?? [])].filter(
    (needle): needle is string => Boolean(needle),
  );
  const reported =
    Boolean(extra?.reported) ||
    index.reportedIds.has(session.id) ||
    index.reportedDetails.some((detail) => needles.some((needle) => detail.includes(needle)));
  return {
    suspect: session.classification !== "normal",
    confirmed,
    village: confirmed && session.shadowId !== null,
    canary: Boolean(extra?.drained) || index.drained.has(session.id),
    reported,
  };
}

/** The furthest stage reached, or null for a session no rule has flagged. */
export function furthestStage(containment: Containment): ContainmentStage | null {
  for (let index = CONTAINMENT_STAGES.length - 1; index >= 0; index -= 1) {
    const stage = CONTAINMENT_STAGES[index]!;
    if (containment[stage]) return stage;
  }
  return null;
}
