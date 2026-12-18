/**
 * The small wire protocol between the decoy server inside the sandbox (decoy/src/server.ts) and the
 * Worker proxy (lib/village/proxy-core.ts). Pure constants: both sides import this file, and the
 * decoy bundle inlines it. The proxy strips every header named here before a response leaves.
 */

/** Present on every response the decoy app produced. A response without it came from Daytona's proxy. */
export const VILLAGE_MARKER_HEADER = "x-potemkin-village";

/** Comma-separated, lower-case names of the headers the Acme app set, in order (the proxy copies exactly these). */
export const VILLAGE_HEADER_ORDER = "x-potemkin-headers";

/** URI-encoded JSON `[{ kind, detail }]` of the tripwires the app reported for this request. */
export const VILLAGE_TRIPWIRE_HEADER = "x-potemkin-tripwire";

/** Keys of the session `.env` the decoy reads at boot (uploaded at assignment, never a model's output). */
export const DOTENV_KEYS = [
  "SESSION_TAG",
  "FAKE_FLAG",
  "HONEYTOKENS",
  "CANARY_PRIVATE_KEY",
  "FUJI_RPC_URL",
  "PUBLIC_ORIGIN",
  "CTF_OPEN",
  "AUTH_SECRET",
] as const;
export type DotenvKey = (typeof DOTENV_KEYS)[number];

/** The port the decoy listens on (the preview URL is for this port). */
export const VILLAGE_PORT = 3000;
