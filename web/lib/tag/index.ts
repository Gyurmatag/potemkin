import { env, exports, waitUntil } from "cloudflare:workers";
import { requiredSecret } from "@/lib/env";
import { openFindingForSession } from "@/lib/findings";
import type { TheaterEvent } from "@/lib/types";
import { createTagStore, type TagStore, type Visitor } from "./store";

/**
 * The tag store bound to the Worker (DECISIONS S23): D1 (env.DB), the Theater DO, the finding opener and
 * the divert URL. Mirrors lib/findings/index.ts; cheap to create per call.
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

/** The hosted decoy a confirmed tag visitor is diverted to. Configurable; defaults to the live decoy. */
export function divertUrl(): string {
  const bindings = env as unknown as Record<string, string | undefined>;
  const configured = bindings.TAG_DIVERT_URL;
  if (configured && /^https?:\/\//.test(configured)) return configured;
  return bindings.TARGET_HOST ? `https://${bindings.TARGET_HOST}` : "https://potemkin-ctf.shiwa.io";
}

export function tagStore(): TagStore {
  return createTagStore({
    db: env.DB,
    publish: publishToTheater,
    openFinding: (sessionId) => {
      try {
        waitUntil(openFindingForSession(sessionId).then(() => undefined, () => undefined));
      } catch {
        // waitUntil only works inside a request context; openFinding is never on the hot path.
      }
    },
    honeytokenSecret: requiredSecret("HONEYTOKEN_SECRET"),
    saltSecret: requiredSecret("SESSION_SALT_SECRET"),
    divertUrl: divertUrl(),
  });
}

export async function mintBait(v: Visitor, apiOrigin: string) {
  return tagStore().mintBait(v, apiOrigin);
}
export async function recordIngest(v: Visitor) {
  return tagStore().recordIngest(v);
}
export async function confirmByToken(token: string) {
  return tagStore().confirmByToken(token);
}
export async function registerSite(idOrUrl: string, opts?: { origin?: string | null; ownerUserId?: string | null }) {
  return tagStore().registerSite(idOrUrl, opts);
}
export async function listSitesForOwner(ownerUserId: string, limit?: number) {
  return tagStore().listSitesForOwner(ownerUserId, limit);
}
export async function siteOwnedBy(siteId: string, ownerUserId: string) {
  return tagStore().siteOwnedBy(siteId, ownerUserId);
}
export async function voiceEvent(e: Parameters<TagStore["voiceEvent"]>[0]) {
  return tagStore().voiceEvent(e);
}
export async function runTagSelfTest(site: string) {
  return tagStore().runTagSelfTest(site);
}

export type { SiteRecord, Visitor } from "./store";
