import { DEAD_STATES, type Sandbox } from "@/lib/daytona/client";

/**
 * Pool bookkeeping without bindings (pure, unit-tested). Daytona labels are the system of record:
 * every shadow carries `app=potemkin, role=shadow`, plus `pool` = warming | free | assigned,
 * `bundle` = the decoy bundle's hash prefix, and `session` once assigned. Nothing is kept elsewhere.
 */
export const SHADOW_LABELS = { app: "potemkin", role: "shadow" } as const;
export type PoolPhase = "warming" | "free" | "assigned";

/** States that use quota or will soon (counted against MAX_SHADOWS). */
const LIVE_STATES = new Set(["creating", "restoring", "starting", "started", "pending_build", "pulling_snapshot", "resuming"]);

export function bundleTag(sha256: string): string {
  return sha256.slice(0, 12);
}

export function shadowLabels(phase: PoolPhase, bundle: string, sessionId?: string): Record<string, string> {
  return { ...SHADOW_LABELS, pool: phase, bundle, ...(sessionId ? { session: sessionId } : {}) };
}

export type PoolView = {
  live: Sandbox[];
  /** Started, unassigned, ready for `assign`. */
  free: Sandbox[];
  /** Being created by a refill (counted so two refills do not overshoot). */
  warming: Sandbox[];
  assigned: Sandbox[];
  /** Broken sandboxes to delete. */
  dead: Sandbox[];
};

export function poolView(sandboxes: Sandbox[]): PoolView {
  const view: PoolView = { live: [], free: [], warming: [], assigned: [], dead: [] };
  for (const sandbox of sandboxes) {
    if (sandbox.labels.app !== SHADOW_LABELS.app || sandbox.labels.role !== SHADOW_LABELS.role) continue;
    if (DEAD_STATES.has(sandbox.state)) {
      if (sandbox.state === "error" || sandbox.state === "build_failed") view.dead.push(sandbox);
      continue;
    }
    if (!LIVE_STATES.has(sandbox.state)) continue;
    view.live.push(sandbox);
    const phase = sandbox.labels.pool;
    if (phase === "assigned") view.assigned.push(sandbox);
    else if (phase === "free" && sandbox.state === "started") view.free.push(sandbox);
    else view.warming.push(sandbox);
  }
  return view;
}

/** How many to create: up to POOL_SIZE ready or warming, never above MAX_SHADOWS live in total. */
export function toCreate(view: PoolView, poolSize: number, maxShadows: number): number {
  const missing = poolSize - view.free.length - view.warming.length;
  const room = maxShadows - view.live.length;
  return Math.max(0, Math.min(missing, room));
}

/** Free items in random order, so concurrent assignments rarely race for the same sandbox. */
export function claimOrder(free: Sandbox[], random: () => number = Math.random): Sandbox[] {
  const items = [...free];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
