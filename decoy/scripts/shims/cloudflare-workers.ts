/**
 * Node stand-in for `cloudflare:workers`, used ONLY by decoy/scripts/measure.ts to run the Worker's
 * real village code (lib/village, lib/daytona) from the Mac against the real Daytona API.
 * The values are the Worker's vars (cloudflare.config.ts) with measurement parameters; the key comes
 * from the environment and is never printed.
 */
export const env: Record<string, unknown> = {
  DAYTONA_SNAPSHOT: "daytona-small",
  SANDBOX_AUTOSTOP_MIN: "15",
  POOL_SIZE: "1",
  MAX_SHADOWS: "2",
  TARGET_HOST: "potemkin-ctf.shiwa.io",
  CTF_OPEN: "false",
  DAYTONA_API_KEY: process.env.DAYTONA_API_KEY,
  LANGFUSE_BASE_URL: "https://cloud.langfuse.com",
};

export const tripwires: { kind: string; detail: string }[] = [];
const session = { tripwire: async (kind: string, detail: string) => void tripwires.push({ kind, detail }) };
export const exports = { Session: { getByName: () => session }, Theater: { getByName: () => ({}) } };

export const pending: Promise<unknown>[] = [];
export function waitUntil(promise: Promise<unknown>): void {
  pending.push(promise);
}
