"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { RunState } from "@/lib/types";

/** Parameters. */
const POLL_MS = 2_000;
const TIMEOUT_MS = 8_000;

/**
 * GET /api/attacker/launch (the harness's route): the latest self-test run. Parsed here so a change on
 * the server side shows as "unavailable" instead of wrong numbers.
 */
export const AttackerLaunch = z.object({
  launchId: z.string(),
  state: z.enum(["pending", "running", "done", "failed"]),
  requestedAt: z.number(),
  startedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
  sessionTag: z.string().nullable(),
  usage: z
    .object({
      inputTokens: z.number(),
      outputTokens: z.number(),
      costUsd: z.number().nullable(),
      steps: z.number(),
    })
    .nullable(),
});
export type AttackerLaunch = z.infer<typeof AttackerLaunch>;
const LaunchStatus = z.object({ launch: AttackerLaunch.nullable() });

export type AttackerRun = {
  launch: AttackerLaunch | null;
  /** False while the GET route answers 404/405 or an unexpected shape: the stream's run state is all we have. */
  available: boolean;
  /** Ask for the state now (after a launch), then keep polling while it is pending or running. */
  refresh: () => void;
};

const active = (state: string | undefined) => state === "pending" || state === "running";

/**
 * The self-test run's state: read once, then every 2 s while a run is pending or running (per the
 * launch GET contract). The Theater stream's run state also starts the polling, so a run launched from
 * elsewhere shows up too. Stops on 404/405 and waits for the next launch or stream change.
 */
export function useAttackerRun(streamRun: RunState, enabled = true): AttackerRun {
  const [launch, setLaunch] = useState<AttackerLaunch | null>(null);
  const [available, setAvailable] = useState(true);
  const [tick, setTick] = useState(0);
  const inFlight = useRef<AbortController | null>(null);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) return;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    fetch("/api/attacker/launch", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404 || response.status === 405) {
          setAvailable(false);
          return;
        }
        if (!response.ok) return;
        const parsed = LaunchStatus.safeParse(await response.json().catch(() => null));
        if (!parsed.success) {
          setAvailable(false);
          return;
        }
        setAvailable(true);
        setLaunch(parsed.data.launch);
      })
      .catch(() => {
        // Offline or aborted: the next tick or stream change asks again.
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
    // `tick` and the stream's run state are the refetch triggers themselves (poll, launch, stream change).
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [tick, enabled, streamRun?.launchId, streamRun?.state]);

  const polling = enabled && available && (active(launch?.state) || active(streamRun?.state));
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => setTick((value) => value + 1), POLL_MS);
    return () => clearInterval(timer);
  }, [polling]);

  return { launch, available, refresh };
}
