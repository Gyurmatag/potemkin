import type { RunStateUpdate } from "@/lib/types";

/** Theater cache key for the latest runner-reported harness usage (metrics tile). */
export const ATTACKER_USAGE_CACHE_KEY = "attacker_usage";

export type CachedAttackerUsage = NonNullable<RunStateUpdate["usage"]> & { recordedAt: number };