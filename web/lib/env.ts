import { env } from "cloudflare:workers";

/**
 * Secrets the app knows about. Optional ones are declared in production only when they have a
 * value (cloudflare.config.ts), so the generated Env type cannot be trusted to list them all:
 * read every secret through `secret()`, which returns `undefined` when it is not set.
 * Keep both lists in sync with REQUIRED_SECRETS / OPTIONAL_SECRETS in cloudflare.config.ts.
 */
export const REQUIRED_SECRET_NAMES = [
  "CONSOLE_PASSCODE",
  "SESSION_SECRET",
  "SESSION_SALT_SECRET",
  "HONEYTOKEN_SECRET",
  "REAL_FLAG",
  "ATTACKER_RUNNER_TOKEN",
  "OPERATOR_PRIVATE_KEY",
  "CANARY_PRIVATE_KEY",
  "REPORTER_2_PRIVATE_KEY",
] as const;

export const OPTIONAL_SECRET_NAMES = [
  "XAI_API_KEY",
  "DAYTONA_API_KEY",
  "LANGFUSE_PUBLIC_KEY",
  "LANGFUSE_SECRET_KEY",
  "LANGFUSE_PROJECT_ID",
  "MAZED_API_KEY",
  "MAZED_SHARED_SECRET",
  "FINDINGS_MCP_TOKEN",
  // "Agents are welcome" check (DECISIONS S28): Olostep scrape API and the Apify API.
  "OLOSTEP_API_KEY",
  "APIFY_TOKEN",
] as const;

export const SECRET_NAMES = [...REQUIRED_SECRET_NAMES, ...OPTIONAL_SECRET_NAMES] as const;

export type SecretName = (typeof SECRET_NAMES)[number];
export type RequiredSecretName = (typeof REQUIRED_SECRET_NAMES)[number];

export function secret(name: SecretName): string | undefined {
  const value = (env as unknown as Record<string, unknown>)[name];
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/** Like `secret()`, but a missing value is a configuration error (required secrets only). */
export function requiredSecret(name: RequiredSecretName): string {
  const value = secret(name);
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

export function isRequiredSecret(name: string): boolean {
  return (REQUIRED_SECRET_NAMES as readonly string[]).includes(name);
}

/** Which secrets are set. Names and booleans only; a value never leaves this module. */
export function secretPresence(): Record<SecretName, boolean> {
  return Object.fromEntries(SECRET_NAMES.map((name) => [name, secret(name) !== undefined])) as Record<
    SecretName,
    boolean
  >;
}
