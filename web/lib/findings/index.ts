import { env, exports } from "cloudflare:workers";
import type { TheaterEvent } from "@/lib/types";
import { createFindingsStore, type FindingsStore } from "./store";

/**
 * The findings store bound to the Worker: D1 (`env.DB`) and the Theater DO (`finding` events).
 * Call from route handlers and Durable Objects alike; the store is cheap to create per call.
 *
 * Who opens findings:
 * - the Session DO, on the transition to confirmed, once its D1 rows are written:
 *   `this.ctx.waitUntil(openFindingForSession(sessionId))` (see cursor/findings.DONE.md);
 * - lazily, `listFindings()` (console list and the MCP `list_findings` tool) opens findings for
 *   confirmed sessions that have none, so a missed call never loses a finding.
 */

const THEATER = "main";
const PUBLISH_TIMEOUT_MS = 5_000;

async function publishToTheater(event: TheaterEvent): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      exports.Theater.getByName(THEATER).publish(event),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Theater publish timed out after ${PUBLISH_TIMEOUT_MS} ms`)), PUBLISH_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function findingsStore(): FindingsStore {
  return createFindingsStore({ db: env.DB, publish: publishToTheater });
}

/**
 * Opens the finding of a confirmed session (idempotent; null when D1 does not show it confirmed yet).
 * Never throws: a failure is logged and the lazy opening in `listFindings` catches up.
 */
export async function openFindingForSession(sessionId: string) {
  try {
    return await findingsStore().openFindingForSession(sessionId);
  } catch (error) {
    console.warn(JSON.stringify({ msg: "findings: open failed", error: error instanceof Error ? error.name : "error" }));
    return null;
  }
}

export type { FindingsStore } from "./store";
export * from "./types";
